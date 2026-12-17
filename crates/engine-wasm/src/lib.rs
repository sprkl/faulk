//! Faulk engine as a WebAssembly module with a plain C ABI (MO-2): one module, two
//! instances on one shared memory.
//!
//! The shipped build targets `wasm32-wasip1-threads` (CT-3's choice: atomics and a shared,
//! imported memory on the pinned stable toolchain; link arguments in `.cargo/config.toml`).
//! No `wasm-bindgen`: its glue needs `TextDecoder` and `fetch`, which an
//! `AudioWorkletGlobalScope` does not provide.
//!
//! - The **prepare instance** runs in a dedicated Worker. It creates the channel
//!   ([`fk_channel_new`]: `engine::host::Prepare` and `engine::host::Host`), allocates the
//!   stack and the thread-local block of the render instance ([`fk_alloc`]), and feeds the
//!   `ControlMsg` byte stream ([`fk_inbox`], [`fk_push`]) and the regular [`fk_flush`].
//! - The **render instance** runs in the `AudioWorklet`, on the same memory, with its own
//!   stack (`__stack_pointer`) and thread-local block (`__wasm_init_tls`). Its `process`
//!   calls [`fk_render`] only and copies [`fk_left`] / [`fk_right`]; the page reads the
//!   report region of [`fk_feedback`] from the same memory. It never allocates nor frees:
//!   a counting allocator keyed by a per-instance role proves it ([`fk_allocs`]).
//!
//! Each half of a [`Channel`] has one owner thread and is reached through its own field,
//! never through a `&mut Channel`: the two instances never alias. The crate also builds
//! for `wasm32-unknown-unknown`, where one instance holds both halves (the parity tests
//! run that build in an interpreter).
//!
//! Every export taking a channel pointer accepts null (ignored, never dereferenced) or a
//! live pointer returned by [`fk_channel_new`].

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::atomic::{AtomicU32, Ordering};

use engine::host::{Host, Prepare, channel};
use engine::msg::{MsgError, limits};

/// Largest render quantum accepted (Web Audio allows render sizes up to 2048 frames).
pub const MAX_FRAMES: usize = limits::MAX_BLOCK_FRAMES;

// ---------------------------------------------------------------- allocation counters

thread_local! {
    /// 0: not set, 1: prepare instance, 2: render instance ([`fk_set_role`]).
    static ROLE: Cell<u32> = const { Cell::new(0) };
}

/// Allocations and frees, by role.
static ALLOCS: [AtomicU32; 3] = [AtomicU32::new(0), AtomicU32::new(0), AtomicU32::new(0)];
static FREES: [AtomicU32; 3] = [AtomicU32::new(0), AtomicU32::new(0), AtomicU32::new(0)];

fn role() -> usize {
    ROLE.try_with(|r| r.get()).unwrap_or(0).min(2) as usize
}

/// The global allocator of the module: the system's, counted per role.
pub struct Counting;

// SAFETY: forwards every call to the system allocator unchanged; the counters are atomics
// and the role a thread-local `Cell` read without allocating.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        ALLOCS[role()].fetch_add(1, Ordering::Relaxed);
        // SAFETY: same contract as the caller's.
        unsafe { System.alloc(layout) }
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        ALLOCS[role()].fetch_add(1, Ordering::Relaxed);
        // SAFETY: same contract as the caller's.
        unsafe { System.alloc_zeroed(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        FREES[role()].fetch_add(1, Ordering::Relaxed);
        // SAFETY: same contract as the caller's.
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        ALLOCS[role()].fetch_add(1, Ordering::Relaxed);
        FREES[role()].fetch_add(1, Ordering::Relaxed);
        // SAFETY: same contract as the caller's.
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

#[cfg(target_family = "wasm")]
#[global_allocator]
static ALLOCATOR: Counting = Counting;

/// Sets the role of this instance (1 prepare, 2 render) for the allocation counters;
/// first call of each instance, after its stack and thread-local block are set.
#[unsafe(no_mangle)]
pub extern "C" fn fk_set_role(role: u32) {
    ROLE.with(|r| r.set(role.min(2)));
}

/// The role of this instance (two instances keep their own thread-locals).
#[unsafe(no_mangle)]
pub extern "C" fn fk_role() -> u32 {
    ROLE.with(|r| r.get())
}

/// Allocations made by the instances of `role` so far (0 for an unknown role).
#[unsafe(no_mangle)]
pub extern "C" fn fk_allocs(role: u32) -> u32 {
    ALLOCS
        .get(role as usize)
        .map_or(0, |c| c.load(Ordering::Relaxed))
}

/// Frees made by the instances of `role` so far.
#[unsafe(no_mangle)]
pub extern "C" fn fk_frees(role: u32) -> u32 {
    FREES
        .get(role as usize)
        .map_or(0, |c| c.load(Ordering::Relaxed))
}

/// Leaks `bytes` of zeroed heap aligned to `align` (rounded up to a power of two, at
/// most 64 KiB): the stack and thread-local block of the render instance. Null when
/// refused.
#[unsafe(no_mangle)]
pub extern "C" fn fk_alloc(bytes: u32, align: u32) -> *mut u8 {
    let align = (align as usize).clamp(1, 1 << 16).next_power_of_two();
    let Ok(layout) = Layout::from_size_align(bytes.max(1) as usize, align) else {
        return core::ptr::null_mut();
    };
    // SAFETY: the layout has a non-zero size.
    unsafe { std::alloc::alloc_zeroed(layout) }
}

// ---------------------------------------------------------------- the channel

/// Both halves of the engine channel.
pub struct Channel {
    prepare: PrepareHalf,
    host: Host,
}

/// The prepare instance's half: the prepare side and its inbox, and the disk planner's job
/// table and read inbox (AU-3).
pub struct PrepareHalf {
    prepare: Prepare,
    inbox: Vec<u8>,
    jobs: Vec<u8>,
    disk_inbox: Vec<u8>,
}

/// The prepare half, or `None` when null.
///
/// # Safety
/// `ptr` must be null or a live pointer from [`fk_channel_new`], and only the prepare
/// instance's thread may call the exports that use this half.
unsafe fn prepare_half<'a>(ptr: *mut Channel) -> Option<&'a mut PrepareHalf> {
    if ptr.is_null() {
        return None;
    }
    // SAFETY: a live pointer by the contract; the reference covers the `prepare` field
    // only, through a place projection on the raw pointer (no `&mut Channel` is formed),
    // and that field has one owner thread.
    Some(unsafe { &mut (*ptr).prepare })
}

/// The render half, or `None` when null.
///
/// # Safety
/// As [`prepare_half`], for the render instance's thread.
unsafe fn host<'a>(ptr: *mut Channel) -> Option<&'a mut Host> {
    if ptr.is_null() {
        return None;
    }
    // SAFETY: as in `prepare_half`, for the `host` field.
    Some(unsafe { &mut (*ptr).host })
}

/// Creates the channel at `sample_rate` (prepare instance; allocates). Null when the
/// memory is refused. A new sample rate is a new channel.
#[unsafe(no_mangle)]
pub extern "C" fn fk_channel_new(sample_rate: f32) -> *mut Channel {
    let built = channel(sample_rate).and_then(|(prepare, host)| {
        engine::msg::try_box(Channel {
            prepare: PrepareHalf {
                prepare,
                inbox: Vec::new(),
                jobs: Vec::new(),
                disk_inbox: Vec::new(),
            },
            host,
        })
    });
    match built {
        Ok(ch) => Box::into_raw(ch),
        Err(_) => core::ptr::null_mut(),
    }
}

/// The address of an inbox of at least `len` bytes to write a stream into (prepare
/// instance; grows fallibly, so the address may change from one call to the next). Null
/// when the memory is refused or for a null channel.
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_inbox(ch: *mut Channel, len: u32) -> *mut u8 {
    // SAFETY: forwarded from this function's contract.
    let Some(p) = (unsafe { prepare_half(ch) }) else {
        return core::ptr::null_mut();
    };
    let len = len as usize;
    if len > p.inbox.len() {
        if p.inbox.try_reserve_exact(len - p.inbox.len()).is_err() {
            return core::ptr::null_mut();
        }
        p.inbox.resize(len, 0);
    }
    p.inbox.as_mut_ptr()
}

/// Submits the `len` bytes written at `ptr`, which must be the address [`fk_inbox`] last
/// returned (prepare instance). Returns 0, or the `MsgError::code` that stopped the stream
/// (-1 truncated, also for a `ptr`/`len` outside the inbox; -8 out of memory; -9 engine
/// busy); messages rejected one by one are counted ([`fk_prepare_counter`]), not returned.
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_push(ch: *mut Channel, ptr: *const u8, len: u32) -> i32 {
    // SAFETY: forwarded from this function's contract.
    let Some(p) = (unsafe { prepare_half(ch) }) else {
        return MsgError::NoSuchTarget.code();
    };
    let len = len as usize;
    if !core::ptr::eq(ptr, p.inbox.as_ptr()) || len > p.inbox.len() {
        return MsgError::Truncated {
            needed: len,
            available: p.inbox.len(),
        }
        .code();
    }
    match p.prepare.submit(&p.inbox[..len]) {
        Ok(()) => 0,
        Err(error) => error.code(),
    }
}

/// The byte offset of the message that stopped the last [`fk_push`], -1 when it went
/// through whole (prepare instance).
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_stopped_at(ch: *mut Channel) -> i32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { prepare_half(ch) }
        .and_then(|p| p.prepare.preparer().stopped_at())
        .map_or(-1, |at| at.min(i32::MAX as usize) as i32)
}

/// Pushes what waited on the rt ring and drops the garbage (prepare instance, called
/// regularly by the Worker).
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_flush(ch: *mut Channel) {
    // SAFETY: forwarded from this function's contract.
    if let Some(p) = unsafe { prepare_half(ch) } {
        p.prepare.flush();
    }
}

/// A counter of the prepare side: 0 rejected, 1 pending, 2 garbage collected (low 32
/// bits), 3 epoch; `u32::MAX` for a null channel or an unknown number.
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_prepare_counter(ch: *mut Channel, which: u32) -> u32 {
    // SAFETY: forwarded from this function's contract.
    let Some(p) = (unsafe { prepare_half(ch) }) else {
        return u32::MAX;
    };
    let p = p.prepare.preparer();
    match which {
        0 => p.rejected(),
        1 => p.pending() as u32,
        2 => p.collected() as u32,
        3 => u32::from(p.epoch()),
        _ => u32::MAX,
    }
}

// ---------------------------------------------------------------- the disk (AU-3)

/// The disk planner's poll at `now_ms` (prepare instance, the Worker's clock): sends its
/// messages and writes its new read jobs into the table of [`fk_disk_jobs`]
/// (`engine::audio_source::JOB_WIRE_BYTES` each). Returns how many; 0 when the table could
/// not grow (the jobs are then failed back to the planner, which tries them again later).
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_disk_poll(ch: *mut Channel, now_ms: f64) -> u32 {
    // SAFETY: forwarded from this function's contract.
    let Some(p) = (unsafe { prepare_half(ch) }) else {
        return 0;
    };
    let now = if now_ms.is_finite() && now_ms > 0.0 {
        now_ms as u64
    } else {
        0
    };
    let n = p.prepare.disk_poll(now).len();
    let bytes = n * engine::audio_source::JOB_WIRE_BYTES;
    if bytes > p.jobs.len() {
        if p.jobs.try_reserve_exact(bytes - p.jobs.len()).is_err() {
            // The jobs go back to the planner as failed (it reads them again later), never
            // left in flight. At most `MAX_JOBS_IN_FLIGHT` of them: a fixed array.
            let mut ids = [0u32; engine::audio_source::MAX_JOBS_IN_FLIGHT];
            let jobs = p.prepare.disk().jobs();
            let n = jobs.len().min(ids.len());
            for (id, job) in ids.iter_mut().zip(jobs) {
                *id = job.id;
            }
            for id in &ids[..n] {
                p.prepare
                    .disk_failed(*id, engine::audio_source::Failure::Unreadable);
            }
            return 0;
        }
        p.jobs.resize(bytes, 0);
    }
    p.prepare.disk().encode_jobs(&mut p.jobs[..bytes]) as u32
}

/// The job table the last [`fk_disk_poll`] wrote (prepare instance).
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_disk_jobs(ch: *mut Channel) -> *const u8 {
    // SAFETY: forwarded from this function's contract.
    unsafe { prepare_half(ch) }.map_or(core::ptr::null(), |p| p.jobs.as_ptr())
}

/// The address of an inbox of at least `len` bytes for a job's bytes (prepare instance; as
/// [`fk_inbox`]).
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_disk_inbox(ch: *mut Channel, len: u32) -> *mut u8 {
    // SAFETY: forwarded from this function's contract.
    let Some(p) = (unsafe { prepare_half(ch) }) else {
        return core::ptr::null_mut();
    };
    let len = len as usize;
    if len > p.disk_inbox.len() {
        if p.disk_inbox
            .try_reserve_exact(len - p.disk_inbox.len())
            .is_err()
        {
            return core::ptr::null_mut();
        }
        p.disk_inbox.resize(len, 0);
    }
    p.disk_inbox.as_mut_ptr()
}

/// Job `id` read the first `len` bytes of the disk inbox from a file of `file_len` bytes
/// (prepare instance). Returns 0, or -1 when `len` is beyond the inbox.
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_disk_done(ch: *mut Channel, id: u32, len: u32, file_len: f64) -> i32 {
    // SAFETY: forwarded from this function's contract.
    let Some(p) = (unsafe { prepare_half(ch) }) else {
        return -1;
    };
    let len = len as usize;
    if len > p.disk_inbox.len() || !(0.0..=MAX_SAFE_FRAME).contains(&file_len) {
        return -1;
    }
    p.prepare
        .disk_done(id, &p.disk_inbox[..len], file_len as u64);
    0
}

/// Job `id` failed: 1 not found, 2 unreadable, 3 the file changed (prepare instance).
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_disk_failed(ch: *mut Channel, id: u32, code: u32) {
    // SAFETY: forwarded from this function's contract.
    if let Some(p) = unsafe { prepare_half(ch) } {
        p.prepare
            .disk_failed(id, engine::audio_source::Failure::from_code(code));
    }
}

/// Sets the budget of PCM in memory, in bytes (prepare instance; at most 1 GiB).
///
/// # Safety
/// `ch` as in [`prepare_half`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_disk_set_budget(ch: *mut Channel, bytes: f64) {
    // SAFETY: forwarded from this function's contract.
    if let Some(p) = unsafe { prepare_half(ch) }
        && bytes.is_finite()
        && bytes >= 0.0
    {
        p.prepare.disk_mut().set_budget(bytes as u64);
    }
}

/// Applies what arrived on the rt ring and takes the live events (render instance; the
/// first half of [`fk_render`]). Returns the rt messages applied.
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_pump(ch: *mut Channel) -> u32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { host(ch) }.map_or(0, Host::pump)
}

/// Renders one block of `frames` (clamped to [`MAX_FRAMES`]) without applying anything
/// (render instance; the second half of [`fk_render`]). Returns the frames rendered.
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_render_block(ch: *mut Channel, frames: u32) -> u32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { host(ch) }.map_or(0, |h| h.render_block(frames as usize) as u32)
}

/// One block: [`fk_pump`] then [`fk_render_block`] (render instance, the worklet's only
/// call per quantum). Returns the frames rendered (0 for a null channel).
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_render(ch: *mut Channel, frames: u32) -> u32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { host(ch) }.map_or(0, |h| h.render(frames as usize) as u32)
}

/// One block like [`fk_render`], after telling the engine the host's frame of its first
/// sample (#499, `Engine::set_host_frame`): the worklet passes the audio context's
/// `currentFrame`, so the live notes the page stamped in that clock are recorded where they
/// were played. A `host_frame` that is negative, not finite or beyond `2^53` is ignored (a
/// JavaScript number, no `BigInt`: the worklet allocates nothing). Returns the frames rendered.
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_render_at(ch: *mut Channel, frames: u32, host_frame: f64) -> u32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { host(ch) }.map_or(0, |h| {
        if (0.0..=MAX_SAFE_FRAME).contains(&host_frame) {
            h.set_host_frame(host_frame as u64);
        }
        h.render(frames as usize) as u32
    })
}

/// The largest frame a JavaScript number holds exactly (`2^53`).
const MAX_SAFE_FRAME: f64 = 9_007_199_254_740_992.0;

/// One timed block (render instance, #486, `Host::add_render_time`): the worklet timed the
/// render of `frames` with its clock and it took `seconds`; the report's CPU load and peak
/// follow. A time that is not finite or not positive counts as 0 with its frames.
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_add_render_time(ch: *mut Channel, seconds: f64, frames: u32) {
    // SAFETY: forwarded from this function's contract.
    if let Some(h) = unsafe { host(ch) } {
        h.add_render_time(seconds as f32, frames);
    }
}

/// The step of the worklet's clock in seconds (render instance, #486,
/// `Host::set_clock_resolution`): `Date.now()` steps by 1 ms, which sets the length of the
/// peak windows. Not finite or negative: a fine clock.
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_set_clock_resolution(ch: *mut Channel, seconds: f64) {
    // SAFETY: forwarded from this function's contract.
    if let Some(h) = unsafe { host(ch) } {
        h.set_clock_resolution(seconds as f32);
    }
}

/// Warms the apply path (#355): runs every message of the engine once on a throwaway channel
/// of its own at `sample_rate`, so that V8, which compiles a WebAssembly function at its first
/// call, does it here and not in the first pump that applies messages. Call it once from the
/// render instance's message handler, after [`fk_set_role`] and before any audio. It touches
/// no channel of the caller, makes no sound, and allocates (setup, not the audio path): its
/// allocations are counted under role 0, so the render role's counters stay at zero. Returns 0,
/// the `MsgError::code` that stopped it, or -100 when a message was rejected or skipped.
#[unsafe(no_mangle)]
pub extern "C" fn fk_warm(sample_rate: f32) -> i32 {
    let previous = ROLE.with(|r| r.replace(0));
    let outcome = engine::warm::warm_up(sample_rate);
    ROLE.with(|r| r.set(previous));
    match outcome {
        Ok(report) if report.rejected == 0 && report.skipped == 0 => 0,
        Ok(_) => -100,
        Err(error) => error.code(),
    }
}

/// Address of the left output ([`MAX_FRAMES`] floats); null for a null channel.
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_left(ch: *mut Channel) -> *const f32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { host(ch) }.map_or(core::ptr::null(), |h| h.left().as_ptr())
}

/// Address of the right output ([`MAX_FRAMES`] floats); null for a null channel.
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_right(ch: *mut Channel) -> *const f32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { host(ch) }.map_or(core::ptr::null(), |h| h.right().as_ptr())
}

/// Address of the report region (the `engine::msg::Feedback` layout, written about 30
/// times per second under a seqlock); its address and size never change. Null for a null
/// channel. The page reads it through the shared memory, never through an export.
///
/// # Safety
/// `ch` as in [`host`]; the prepare instance may call it once, before audio starts.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_feedback(ch: *mut Channel) -> *const u8 {
    // SAFETY: forwarded from this function's contract.
    unsafe { host(ch) }.map_or(core::ptr::null(), |h| h.feedback().as_ptr().cast())
}

/// Bytes of the report region (0 for a null channel).
///
/// # Safety
/// As [`fk_feedback`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_feedback_len(ch: *mut Channel) -> u32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { host(ch) }.map_or(0, |h| (h.feedback().len() * 4) as u32)
}

/// A counter of the render side: 0 applied (low 32 bits), 1 skipped, 2 leaked, 3 track
/// table capacity, 4 tracks held; `u32::MAX` for a null channel or an unknown number.
///
/// # Safety
/// `ch` as in [`host`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_host_counter(ch: *mut Channel, which: u32) -> u32 {
    // SAFETY: forwarded from this function's contract.
    let Some(h) = (unsafe { host(ch) }) else {
        return u32::MAX;
    };
    let e = h.engine();
    match which {
        0 => e.applied() as u32,
        1 => e.skipped(),
        2 => e.leaked(),
        3 => e.state().tracks.capacity() as u32,
        4 => e.state().tracks.as_slice().iter().flatten().count() as u32,
        _ => u32::MAX,
    }
}

/// Renders the device contract's scenario (`engine::device::testing::scenario`) once and
/// returns the address of its output ([`fk_contract_len`] floats: left, then right), null
/// if it could not render. Only in the test build (`--features device-contract`), for the
/// native/WASM parity test of the device contract; never in the worklet's module.
#[cfg(feature = "device-contract")]
#[unsafe(no_mangle)]
pub extern "C" fn fk_contract_scenario() -> *const f32 {
    let mut out = vec![0.0f32; 2 * engine::device::testing::SCENARIO_FRAMES].into_boxed_slice();
    if engine::device::testing::scenario(&mut out) == 0 {
        return core::ptr::null();
    }
    Box::leak(out).as_ptr()
}

/// Floats [`fk_contract_scenario`] writes.
#[cfg(feature = "device-contract")]
#[unsafe(no_mangle)]
pub extern "C" fn fk_contract_len() -> u32 {
    (2 * engine::device::testing::SCENARIO_FRAMES) as u32
}

/// The prepare/apply cycle's test host (`engine::engine::cycle::Cycle`, MO-1): both sides
/// of the channel in this one instance. Only in the test build (`--features engine-cycle`),
/// for the native/WASM parity and memory growth tests; never in the worklet's module, whose
/// channel is MO-2's.
#[cfg(feature = "engine-cycle")]
pub mod cycle_exports {
    use engine::engine::cycle::Cycle;

    /// Converts an exported pointer back to the cycle, or `None` when null.
    ///
    /// # Safety
    /// `ptr` must be null or a pointer returned by [`fk_cycle_new`].
    unsafe fn cycle<'a>(ptr: *mut Cycle) -> Option<&'a mut Cycle> {
        // SAFETY: the caller guarantees `ptr` is null or a live pointer from
        // `fk_cycle_new`; the test calls the exports from one thread.
        unsafe { ptr.as_mut() }
    }

    /// A cycle at `sample_rate`; null when the memory is refused.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_cycle_new(sample_rate: f32) -> *mut Cycle {
        match Cycle::new(sample_rate).and_then(engine::msg::try_box) {
            Ok(cycle) => Box::into_raw(cycle),
            Err(_) => core::ptr::null_mut(),
        }
    }

    /// The address of an inbox of `len` bytes to write a stream into; null when the memory
    /// is refused (or for a null cycle). The address may change from one call to the next.
    ///
    /// # Safety
    /// `ptr` must be null or a live pointer returned by [`fk_cycle_new`].
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn fk_cycle_inbox(ptr: *mut Cycle, len: u32) -> *mut u8 {
        // SAFETY: forwarded from this function's contract.
        match unsafe { cycle(ptr) }.and_then(|c| c.inbox(len as usize)) {
            Some(inbox) => inbox.as_mut_ptr(),
            None => core::ptr::null_mut(),
        }
    }

    /// Submits the first `len` bytes of the inbox: 0, or the `MsgError::code` that stopped
    /// the stream (-8: out of memory).
    ///
    /// # Safety
    /// `ptr` must be null or a live pointer returned by [`fk_cycle_new`].
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn fk_cycle_submit(ptr: *mut Cycle, len: u32) -> i32 {
        // SAFETY: forwarded from this function's contract.
        match unsafe { cycle(ptr) }.map(|c| c.submit_inbox(len as usize)) {
            Some(Ok(())) => 0,
            Some(Err(error)) => error.code(),
            None => engine::msg::MsgError::NoSuchTarget.code(),
        }
    }

    /// Renders one block of `frames`; returns the frames rendered.
    ///
    /// # Safety
    /// `ptr` must be null or a live pointer returned by [`fk_cycle_new`].
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn fk_cycle_render(ptr: *mut Cycle, frames: u32) -> u32 {
        // SAFETY: forwarded from this function's contract.
        unsafe { cycle(ptr) }.map_or(0, |c| c.render(frames as usize) as u32)
    }

    /// Address of the left output of the last block.
    ///
    /// # Safety
    /// `ptr` must be null or a live pointer returned by [`fk_cycle_new`].
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn fk_cycle_left(ptr: *mut Cycle) -> *const f32 {
        // SAFETY: forwarded from this function's contract.
        unsafe { cycle(ptr) }.map_or(core::ptr::null(), |c| c.left().as_ptr())
    }

    /// Address of the right output of the last block.
    ///
    /// # Safety
    /// `ptr` must be null or a live pointer returned by [`fk_cycle_new`].
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn fk_cycle_right(ptr: *mut Cycle) -> *const f32 {
        // SAFETY: forwarded from this function's contract.
        unsafe { cycle(ptr) }.map_or(core::ptr::null(), |c| c.right().as_ptr())
    }

    /// A counter of the cycle, by number (`Cycle::counter`); `u32::MAX` for a null cycle
    /// or an unknown number.
    ///
    /// # Safety
    /// `ptr` must be null or a live pointer returned by [`fk_cycle_new`].
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn fk_cycle_counter(ptr: *mut Cycle, which: u32) -> u32 {
        // SAFETY: forwarded from this function's contract.
        let Some(c) = (unsafe { cycle(ptr) }) else {
            return u32::MAX;
        };
        c.counter(which)
    }
}

/// The transport clock's test scenario (`engine::transport::testing::scenario`), computed
/// once and kept: the address of its `i64` output ([`fk_transport_len`] values), null when
/// empty. Only in the test build (`--features transport-scenario`), for the native/WASM
/// parity test; never in the worklet's module.
#[cfg(feature = "transport-scenario")]
pub mod transport_exports {
    use std::sync::OnceLock;

    fn scenario() -> &'static [i64] {
        static OUT: OnceLock<Box<[i64]>> = OnceLock::new();
        OUT.get_or_init(|| engine::transport::testing::scenario().into_boxed_slice())
    }

    /// Address of the scenario's output, null when it is empty.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_transport_scenario() -> *const i64 {
        let out = scenario();
        if out.is_empty() {
            core::ptr::null()
        } else {
            out.as_ptr()
        }
    }

    /// Number of `i64` values [`fk_transport_scenario`] points to.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_transport_len() -> u32 {
        scenario().len() as u32
    }
}

/// The event stream of Trim's scenario (`engine::devices::trim::testing::scenario`, #693),
/// as [`transport_exports`]: only in the test build (`--features trim-scenario`).
#[cfg(feature = "trim-scenario")]
pub mod trim_exports {
    use std::sync::OnceLock;

    fn scenario() -> &'static [i64] {
        static OUT: OnceLock<Box<[i64]>> = OnceLock::new();
        OUT.get_or_init(|| engine::devices::trim::testing::scenario().into_boxed_slice())
    }

    /// Address of the scenario's output, null when it is empty.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_trim_scenario() -> *const i64 {
        let out = scenario();
        if out.is_empty() {
            core::ptr::null()
        } else {
            out.as_ptr()
        }
    }

    /// Number of `i64` values [`fk_trim_scenario`] points to.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_trim_len() -> u32 {
        scenario().len() as u32
    }
}

/// The timed events' test scenario (`engine::events::testing::scenario`, MO-4), rendered
/// once and kept: the address of its `f32` output ([`fk_events_len`] values), null when it
/// could not render. Only in the test build (`--features events-scenario`), for the
/// native/WASM parity test; never in the worklet's module.
#[cfg(feature = "events-scenario")]
pub mod events_exports {
    use std::sync::OnceLock;

    fn scenario() -> &'static [f32] {
        static OUT: OnceLock<Box<[f32]>> = OnceLock::new();
        OUT.get_or_init(|| {
            engine::events::testing::scenario()
                .unwrap_or_default()
                .into_boxed_slice()
        })
    }

    /// Address of the scenario's output, null when it is empty.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_events_scenario() -> *const f32 {
        let out = scenario();
        if out.is_empty() {
            core::ptr::null()
        } else {
            out.as_ptr()
        }
    }

    /// Number of `f32` values [`fk_events_scenario`] points to.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_events_len() -> u32 {
        scenario().len() as u32
    }
}

/// The disk streaming test scenario (`engine::audio_source::scenario`, AU-3), as
/// [`events_exports`]: only in the test build (`--features stream-scenario`).
#[cfg(feature = "stream-scenario")]
pub mod stream_exports {
    use std::sync::OnceLock;

    fn scenario() -> &'static [f32] {
        static OUT: OnceLock<Box<[f32]>> = OnceLock::new();
        OUT.get_or_init(|| engine::audio_source::scenario::scenario().into_boxed_slice())
    }

    /// Address of the scenario's output, null when it is empty.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_stream_scenario() -> *const f32 {
        let out = scenario();
        if out.is_empty() {
            core::ptr::null()
        } else {
            out.as_ptr()
        }
    }

    /// Number of `f32` values [`fk_stream_scenario`] points to.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_stream_len() -> u32 {
        scenario().len() as u32
    }

    /// The audio clip player's scenario (AU-4, `engine::audio_source::scenario::player_scenario`).
    fn player() -> &'static [f32] {
        static OUT: OnceLock<Box<[f32]>> = OnceLock::new();
        OUT.get_or_init(|| engine::audio_source::scenario::player_scenario().into_boxed_slice())
    }

    /// Address of the player scenario's output, null when it is empty.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_player_scenario() -> *const f32 {
        let out = player();
        if out.is_empty() {
            core::ptr::null()
        } else {
            out.as_ptr()
        }
    }

    /// Number of `f32` values [`fk_player_scenario`] points to.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_player_len() -> u32 {
        player().len() as u32
    }
}

/// The non-finite test scenario (`engine::host::testing::nonfinite_scenario`, #667), as
/// [`events_exports`]: only in the test build (`--features nonfinite-scenario`), never in the
/// worklet's module.
#[cfg(feature = "nonfinite-scenario")]
pub mod nonfinite_exports {
    use std::sync::OnceLock;

    fn scenario() -> &'static [u8] {
        static OUT: OnceLock<Box<[u8]>> = OnceLock::new();
        OUT.get_or_init(|| engine::host::testing::nonfinite_scenario().into_boxed_slice())
    }

    /// Address of the scenario's bytes, null when it is empty.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_nonfinite_scenario() -> *const u8 {
        let out = scenario();
        if out.is_empty() {
            core::ptr::null()
        } else {
            out.as_ptr()
        }
    }

    /// Number of bytes [`fk_nonfinite_scenario`] points to.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_nonfinite_len() -> u32 {
        scenario().len() as u32
    }
}

/// The spectrum test scenario (`engine::host::testing::spectrum_scenario`, #156), as
/// [`nonfinite_exports`]: only in the test build (`--features spectrum-scenario`), never in the
/// worklet's module.
#[cfg(feature = "spectrum-scenario")]
pub mod spectrum_exports {
    use std::sync::OnceLock;

    fn scenario() -> &'static [u8] {
        static OUT: OnceLock<Box<[u8]>> = OnceLock::new();
        OUT.get_or_init(|| engine::host::testing::spectrum_scenario().into_boxed_slice())
    }

    /// Address of the scenario's bytes, null when it is empty.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_spectrum_scenario() -> *const u8 {
        let out = scenario();
        if out.is_empty() {
            core::ptr::null()
        } else {
            out.as_ptr()
        }
    }

    /// Number of bytes [`fk_spectrum_scenario`] points to.
    #[unsafe(no_mangle)]
    pub extern "C" fn fk_spectrum_len() -> u32 {
        scenario().len() as u32
    }
}

// ---------------------------------------------------------------- the offline export

/// The offline render of a project to a WAV file (`engine::offline`, issue #297): its own
/// engine, in the instance of the Worker that runs it (never the worklet's). The Worker
/// writes the project's stream into the inbox ([`fk_export_inbox`]), submits it
/// ([`fk_export_submit`]), steps ([`fk_export_step`]) and reads the PCM of each step
/// ([`fk_export_pcm`]) and the header at the end ([`fk_export_header`]). Between steps it
/// serves the render's disk reads (#647): [`fk_export_disk_jobs`] and the table at
/// [`fk_export_disk_table`], each answered with [`fk_export_disk_done`] (bytes written at
/// [`fk_export_disk_inbox`]) or [`fk_export_disk_failed`]; at the end it reads the media that
/// could not be read ([`fk_export_missing`]).
pub struct Export {
    offline: engine::offline::Offline,
    header: Vec<u8>,
    /// The levels of the content as [`fk_export_levels`] lays them out.
    levels: Vec<f32>,
    /// The last jobs taken, as `engine::audio_source::JOB_WIRE_BYTES` each.
    jobs: Vec<u8>,
    disk_inbox: Vec<u8>,
    /// The missing media, 32 bytes each.
    missing: Vec<u8>,
}

/// An error of the offline render as the code the exports return.
fn export_code(error: &engine::offline::OfflineError) -> i32 {
    use engine::offline::OfflineError;
    match error {
        OfflineError::Stream(error) => error.code(),
        OfflineError::Messages { .. } => -100,
        OfflineError::Stuck => -101,
        OfflineError::Length => -102,
    }
}

/// The export, or `None` when null.
///
/// # Safety
/// `ptr` must be null or a live pointer from [`fk_export_new`], used by one thread.
unsafe fn export<'a>(ptr: *mut Export) -> Option<&'a mut Export> {
    // SAFETY: forwarded from the caller's contract.
    unsafe { ptr.as_mut() }
}

/// A new export at `sample_rate`, of `bits` (16, 24 or 32) per sample, whose content lasts
/// `body_lo | body_hi << 32` frames after a lead-in of `lead_lo | lead_hi << 32` frames,
/// rendered and dropped (#1218, `engine::offline` > Lead-in). Null when refused (a length of 0
/// or over 30 minutes, a lead-in over 30 minutes, another format, no memory).
#[unsafe(no_mangle)]
pub extern "C" fn fk_export_new(
    sample_rate: u32,
    bits: u32,
    body_lo: u32,
    body_hi: u32,
    lead_lo: u32,
    lead_hi: u32,
) -> *mut Export {
    let Some(format) = engine::offline::SampleFormat::from_bits(bits) else {
        return core::ptr::null_mut();
    };
    let plan = engine::offline::Plan {
        body_frames: u64::from(body_lo) | (u64::from(body_hi) << 32),
        lead_in_frames: u64::from(lead_lo) | (u64::from(lead_hi) << 32),
        format,
    };
    match engine::offline::Offline::new(sample_rate, plan) {
        Ok(offline) => Box::into_raw(Box::new(Export {
            offline,
            header: Vec::new(),
            levels: Vec::new(),
            jobs: Vec::new(),
            disk_inbox: Vec::new(),
            missing: Vec::new(),
        })),
        Err(_) => core::ptr::null_mut(),
    }
}

/// Frees an export.
///
/// # Safety
/// `ex` must be null or a pointer from [`fk_export_new`], freed at most once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_free(ex: *mut Export) {
    if !ex.is_null() {
        // SAFETY: a pointer from `fk_export_new`, freed once.
        drop(unsafe { Box::from_raw(ex) });
    }
}

/// The address of an inbox of at least `len` bytes to write a stream into (it may move
/// between calls); null when the memory is refused.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_inbox(ex: *mut Export, len: u32) -> *mut u8 {
    // SAFETY: forwarded from this function's contract.
    match unsafe { export(ex) }.and_then(|e| e.offline.inbox(len as usize)) {
        Some(inbox) => inbox.as_mut_ptr(),
        None => core::ptr::null_mut(),
    }
}

/// Submits the first `len` bytes of the inbox as the render's setup. 0, or the code of the
/// error (`MsgError::code`, -100 a message rejected or skipped, -101 the engine stuck).
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_submit(ex: *mut Export, len: u32) -> i32 {
    // SAFETY: forwarded from this function's contract.
    match unsafe { export(ex) }.map(|e| e.offline.submit_inbox(len as usize)) {
        Some(Ok(())) => 0,
        Some(Err(error)) => export_code(&error),
        None => MsgError::NoSuchTarget.code(),
    }
}

/// Takes the first `len` bytes of the inbox as the stream that stops the transport once the
/// content is rendered. 0, or -1 for a null export.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_set_stop(ex: *mut Export, len: u32) -> i32 {
    // SAFETY: forwarded from this function's contract.
    match unsafe { export(ex) } {
        Some(e) => {
            e.offline.set_stop_from_inbox(len as usize);
            0
        }
        None => -1,
    }
}

/// Takes the first `len` bytes of the inbox as the stream that starts the transport after the
/// pre-roll (`Offline::set_start`). 0, or -1 for a null export.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_set_start(ex: *mut Export, len: u32) -> i32 {
    // SAFETY: forwarded from this function's contract.
    match unsafe { export(ex) } {
        Some(e) => {
            e.offline.set_start_from_inbox(len as usize);
            0
        }
        None => -1,
    }
}

/// Renders up to `max_frames` and encodes what is to be written ([`fk_export_pcm`]).
/// Returns the phase after the step (0 content, 1 tail, 2 done) or the code of the error.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_step(ex: *mut Export, max_frames: u32) -> i32 {
    use engine::offline::Phase;
    // SAFETY: forwarded from this function's contract.
    match unsafe { export(ex) }.map(|e| e.offline.step(max_frames as usize)) {
        Some(Ok(Phase::Body)) => 0,
        Some(Ok(Phase::Tail)) => 1,
        Some(Ok(Phase::Done)) => 2,
        Some(Err(error)) => export_code(&error),
        None => MsgError::NoSuchTarget.code(),
    }
}

/// The address of the bytes the last step wrote; valid until the next step.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_pcm(ex: *mut Export) -> *const u8 {
    // SAFETY: forwarded from this function's contract.
    unsafe { export(ex) }.map_or(core::ptr::null(), |e| e.offline.pcm().as_ptr())
}

/// The length in bytes of the last step's output.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_pcm_len(ex: *mut Export) -> u32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { export(ex) }.map_or(0, |e| e.offline.pcm().len() as u32)
}

/// Builds the file's header for what was written so far and returns its address (valid
/// until the next call); its length is [`fk_export_header_len`].
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_header(ex: *mut Export) -> *const u8 {
    // SAFETY: forwarded from this function's contract.
    match unsafe { export(ex) } {
        Some(e) => {
            e.header = e.offline.header();
            e.header.as_ptr()
        }
        None => core::ptr::null(),
    }
}

/// The length in bytes of the header [`fk_export_header`] built.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_header_len(ex: *mut Export) -> u32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { export(ex) }.map_or(0, |e| e.header.len() as u32)
}

/// The levels the content measured, as `f32` values: four per strip (peak left, peak right,
/// RMS left, RMS right, linear), one strip per track slot up to the last occupied one, then
/// the output's. Returns the address (valid until the next call) and sets nothing else:
/// [`fk_export_levels_len`] is the number of strips. Null until the content is rendered.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_levels(ex: *mut Export) -> *const f32 {
    // SAFETY: forwarded from this function's contract.
    let Some(e) = (unsafe { export(ex) }) else {
        return core::ptr::null();
    };
    let Some(m) = e.offline.measure() else {
        return core::ptr::null();
    };
    e.levels.clear();
    for l in m.tracks.iter().chain([&m.master]) {
        e.levels
            .extend_from_slice(&[l.peak_l, l.peak_r, l.rms_l, l.rms_r]);
    }
    e.levels.as_ptr()
}

/// The number of strips [`fk_export_levels`] laid out (the tracks, then the output), 0 until
/// the content is rendered.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_levels_len(ex: *mut Export) -> u32 {
    // SAFETY: forwarded from this function's contract.
    unsafe { export(ex) }
        .and_then(|e| e.offline.measure())
        .map_or(0, |m| m.tracks.len() as u32 + 1)
}

/// A figure of the export, by number: 0 frames rendered, 1 frames written, 2 frames of
/// content, 3 the peak (linear), 4 samples clipped, 5 the tail was cut (0 or 1), 6 the
/// header's length, 7 the output protection's peak gain reduction (linear, 0 = never
/// engaged; #402), 8 the count of frames the protection silenced for a non-finite sample (0 on
/// a clean render; #402), 9 the render waits for disk reads (0 or 1; #647), 10 the blocks in
/// which an audio clip lacked frames (#647), 11 the steps that stopped to wait for the disk,
/// 12 the frames the content measured, 13 the frames silenced and 14 the peak gain reduction
/// over the content only (-1 until the content is rendered; #665).
/// -1 for a null export or an unknown number.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_stat(ex: *mut Export, which: u32) -> f64 {
    // SAFETY: forwarded from this function's contract.
    let Some(e) = (unsafe { export(ex) }) else {
        return -1.0;
    };
    let o = &e.offline;
    match which {
        0 => o.rendered() as f64,
        1 => o.written() as f64,
        2 => o.body_frames() as f64,
        3 => f64::from(o.peak()),
        4 => o.clipped() as f64,
        5 => f64::from(u8::from(o.tail_cut())),
        6 => o.header_len() as f64,
        7 => f64::from(o.reduction()),
        8 => o.silenced() as f64,
        9 => f64::from(u8::from(o.waiting())),
        10 => f64::from(o.underruns()),
        11 => o.disk_waits() as f64,
        // What the content measured ([`fk_export_levels`]), -1 until the content is rendered.
        12 => o.measure().map_or(-1.0, |m| m.frames as f64),
        13 => o.measure().map_or(-1.0, |m| m.silenced as f64),
        14 => o.measure().map_or(-1.0, |m| f64::from(m.reduction)),
        _ => -1.0,
    }
}

/// Takes the disk reads the render waits for (#647) into the table at
/// [`fk_export_disk_table`] and returns their count (0 when the memory is refused: the jobs
/// are then answered as unreadable, and read again later by the planner).
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_disk_jobs(ex: *mut Export) -> u32 {
    use engine::audio_source::{Failure, JOB_WIRE_BYTES, encode_jobs};
    // SAFETY: forwarded from this function's contract.
    let Some(e) = (unsafe { export(ex) }) else {
        return 0;
    };
    let jobs = e.offline.take_disk_jobs();
    let bytes = jobs.len() * JOB_WIRE_BYTES;
    if bytes > e.jobs.len() {
        if e.jobs.try_reserve_exact(bytes - e.jobs.len()).is_err() {
            for job in &jobs {
                e.offline.disk_failed(job.id, Failure::Unreadable);
            }
            return 0;
        }
        e.jobs.resize(bytes, 0);
    }
    encode_jobs(&jobs, &mut e.jobs) as u32
}

/// The table of the jobs [`fk_export_disk_jobs`] took (valid until its next call).
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_disk_table(ex: *mut Export) -> *const u8 {
    // SAFETY: forwarded from this function's contract.
    unsafe { export(ex) }.map_or(core::ptr::null(), |e| e.jobs.as_ptr())
}

/// The address of an inbox of at least `len` bytes for a read's bytes (it may move between
/// calls); null when the memory is refused.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_disk_inbox(ex: *mut Export, len: u32) -> *mut u8 {
    // SAFETY: forwarded from this function's contract.
    let Some(e) = (unsafe { export(ex) }) else {
        return core::ptr::null_mut();
    };
    let len = len as usize;
    if len > e.disk_inbox.len() {
        if e.disk_inbox
            .try_reserve_exact(len - e.disk_inbox.len())
            .is_err()
        {
            return core::ptr::null_mut();
        }
        e.disk_inbox.resize(len, 0);
    }
    e.disk_inbox.as_mut_ptr()
}

/// Job `id` read the first `len` bytes of the disk inbox from a file of `file_len` bytes.
/// Returns 0, or -1 when `len` is beyond the inbox (the job is then answered as unreadable).
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_disk_done(
    ex: *mut Export,
    id: u32,
    len: u32,
    file_len: f64,
) -> i32 {
    // SAFETY: forwarded from this function's contract.
    let Some(e) = (unsafe { export(ex) }) else {
        return -1;
    };
    let len = len as usize;
    if len > e.disk_inbox.len() || !(0.0..=MAX_SAFE_FRAME).contains(&file_len) {
        // Never left in flight: the render would wait for it forever.
        e.offline
            .disk_failed(id, engine::audio_source::Failure::Unreadable);
        return -1;
    }
    e.offline
        .disk_done(id, &e.disk_inbox[..len], file_len as u64);
    0
}

/// Job `id` failed: 1 not found, 2 unreadable, 3 the file changed.
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_disk_failed(ex: *mut Export, id: u32, code: u32) {
    // SAFETY: forwarded from this function's contract.
    if let Some(e) = unsafe { export(ex) } {
        e.offline
            .disk_failed(id, engine::audio_source::Failure::from_code(code));
    }
}

/// Puts the media found offline during the render (`Offline::missing`) at
/// [`fk_export_missing_table`], 32 bytes (the SHA-256 of the blob) each, and returns their
/// count (0 when the memory is refused).
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_missing(ex: *mut Export) -> u32 {
    // SAFETY: forwarded from this function's contract.
    let Some(e) = (unsafe { export(ex) }) else {
        return 0;
    };
    let missing = e.offline.missing();
    e.missing.clear();
    if e.missing.try_reserve_exact(missing.len() * 32).is_err() {
        return 0;
    }
    for media in missing {
        e.missing.extend_from_slice(media);
    }
    missing.len() as u32
}

/// The table [`fk_export_missing`] filled (valid until its next call).
///
/// # Safety
/// `ex` as in [`export`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn fk_export_missing_table(ex: *mut Export) -> *const u8 {
    // SAFETY: forwarded from this function's contract.
    unsafe { export(ex) }.map_or(core::ptr::null(), |e| e.missing.as_ptr())
}
