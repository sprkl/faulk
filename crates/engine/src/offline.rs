//! The offline render of a project to a WAV file (export, issue #297): the same engine as
//! the live one, fed with the same `ControlMsg` stream, driven block by block without an
//! audio device and faster than real time.
//!
//! [`Offline`] owns both sides of the engine channel ([`crate::host::channel`]) and a
//! small state machine that the host steps from its own loop (a Worker in the page, a
//! thread in the helper, a test):
//!
//! 0. **Pre-roll**: when the host gave a start stream ([`Offline::set_start`]: the `Play`),
//!    the engine first renders [`PREROLL_SECONDS`] with the transport stopped, written
//!    nowhere, so that the fade in of every new track and device (`graph::FADE_SECONDS`) is
//!    over before the first frame: the song starts as it does when the user presses play on a
//!    project already open. With a device that has a latency the pre-roll lasts until the
//!    chains' latencies have held still for [`PREROLL_SECONDS`] plus that latency (a device
//!    fading in holds its fade until it ran its latency, and the compensation moves to its
//!    delays, #749). Then the start stream goes in.
//! 1. **Lead-in** (#1218): a render of a range of bars starts its transport
//!    [`Plan::lead_in_frames`] before the range (the host's start stream plays from there,
//!    `commands::export`): those frames are rendered, neither written nor measured, so that what
//!    sounds into the range (a held note, an echo's repeats, a compressor's state) is there on
//!    its first frame, as in the song. 0 for the song.
//! 2. **Body**: [`Plan::body_frames`] frames, the content of the song (the host computes
//!    the length from the project). Every frame is written. The transport stops on the
//!    content's last frame: a block is cut short so that the stop lands there.
//! 3. **Tail**: once the body is rendered the transport is stopped ([`Offline::set_stop`],
//!    which cuts a loop region or what plays on past the end) and the render goes on while
//!    the effects ring out. A frame past the body is written only up to the last one
//!    louder than [`SILENCE_DB`]: the output ends where the sound ends. The render stops
//!    after [`SILENCE_SECS`] of quiet, or at [`MAX_TAIL_SECS`] whatever sounds
//!    ([`Offline::tail_cut`]).
//!
//! # Device latency: the file starts on the song's first frame (#755)
//!
//! The engine delays everything heard by the device latency it compensates, `T + M` frames
//! (`crate::graph` > Latency, [`Offline::lead`]): the song's first frame comes out `T + M`
//! frames after the transport starts. The render reads that latency once the pre-roll is over
//! and drops the first `T + M` frames it renders: the file starts on the song's first frame
//! and holds the whole body, the transport still stopping on the content's last frame
//! (transport time), so the tail starts `T + M` frames after it, where the content's last
//! frame comes out. The file is the same as the project's without the latent device, to the
//! sample, when that device leaves the signal as it is (a Ceiling below its ceiling). The
//! levels of the content ([`Offline::measure`]) are taken over the same stretch of the song:
//! each track's after the latency of its own chain (its meter is read before the
//! compensation), the output's after `T + M`; the render cuts its blocks and closes a report
//! at every edge of these windows. A latency that changes during the song (a look-ahead
//! automated) moves the sound as playback does; the file stays aligned on the start's.
//!
//! Samples are encoded here, in the engine, so that every host writes the same bytes: the
//! page, the helper and the tests read PCM from [`Offline::pcm`] and the header from
//! [`Offline::header`]. Nothing here runs on an audio thread; the engine's `process` path
//! it drives is the one the allocation detector watches.
//!
//! # Audio clips: the render waits for the disk (#647)
//!
//! The engine reads the audio clips' files through its disk planner
//! ([`crate::audio_source::Disk`]), whose read jobs the host serves (the page's export Worker
//! from the project's folder, with the executor the live engine uses; a test from memory).
//! Before each block, [`Offline::step`] applies what the planner sent, polls it with the
//! render's own clock (the frames rendered so far) and renders the block only once the
//! planner is idle: no read in flight or waiting, nothing left to send. While reads are under
//! way the step returns early ([`Offline::waiting`]): the host takes the jobs
//! ([`Offline::take_disk_jobs`]), answers each ([`Offline::disk_done`],
//! [`Offline::disk_failed`]) and steps again. So every segment is loaded before the first
//! block and every ring is filled to its look-ahead before the block after its voice asked
//! for it: a voice never underruns in an export, and the file is what playback gives when the
//! disk keeps up, sample for sample (same planner, same files, same clip player and
//! resampling).
//!
//! A file that cannot be read (a missing blob, a cache not made) does not stop the render:
//! the planner marks its source offline, its clips are silent as they are when playing, and
//! the render keeps the media's hash once one of its clips played ([`Offline::missing`]) for
//! the host to name it. A start that no preloaded segment covers (a placement at an offset into
//! a long source) waits for its ring one block, with the clip player's 2 ms gate, as it does
//! when playing.

use crate::audio_source::{Failure, Job};
use crate::host::{Host, Level, Prepare, channel};
use crate::msg::{MsgError, limits};

/// Frames per block: the AudioWorklet's render quantum, so that an export renders in the
/// blocks the live engine does.
pub const QUANTUM: usize = 128;
/// The level under which a frame counts as silence in the tail, in dBFS.
pub const SILENCE_DB: f32 = -90.0;
/// Seconds of silence after the body that end the render.
pub const SILENCE_SECS: f32 = 1.0;
/// The longest tail rendered after the body, in seconds (a self-oscillating effect never
/// falls silent).
pub const MAX_TAIL_SECS: f32 = 30.0;
/// What the engine renders, stopped and written nowhere, before the start stream: twice the
/// fade in of a new track or device ([`crate::graph::FADE_SECONDS`]).
pub const PREROLL_SECONDS: f64 = 2.0 * crate::graph::FADE_SECONDS;
/// The longest pre-roll past [`PREROLL_SECONDS`] while the chains' latencies keep moving
/// (module doc), in seconds: the render never waits for them forever.
const MAX_PREROLL_SETTLE_SECONDS: f64 = 1.0;
/// The longest body accepted, in seconds: thirty minutes, which is 518 MB of 24-bit
/// stereo at 48 kHz, well under the 4 GiB a WAV file can hold.
pub const MAX_BODY_SECS: f64 = 30.0 * 60.0;
/// The most frames one [`Offline::step`] renders.
pub const MAX_STEP_FRAMES: usize = 16_384;
/// Rounds of "apply what arrived, push what waited" a stream may take before the engine is
/// declared stuck.
const MAX_DRAIN_ROUNDS: usize = 1_000_000;
/// Polls of the disk planner before one block while it is busy without any read under way
/// (its messages waiting for room on the engine's queue). Past it the block is rendered
/// anyway: a voice may underrun, the render never hangs.
const MAX_SETTLE_ROUNDS: usize = 10_000;

/// How the samples are written.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SampleFormat {
    /// 16-bit integers.
    Pcm16,
    /// 24-bit integers.
    Pcm24,
    /// 32-bit floats. No format clips: the output protection (#402) holds every sample under
    /// [`crate::limiter::CEILING`] (−0.3 dBFS) before this encoding, floats included.
    Float32,
}

impl SampleFormat {
    /// The format of a code (`16`, `24` or `32`), `None` for another.
    pub fn from_bits(bits: u32) -> Option<SampleFormat> {
        match bits {
            16 => Some(SampleFormat::Pcm16),
            24 => Some(SampleFormat::Pcm24),
            32 => Some(SampleFormat::Float32),
            _ => None,
        }
    }

    /// Bits per sample.
    pub fn bits(self) -> u32 {
        match self {
            SampleFormat::Pcm16 => 16,
            SampleFormat::Pcm24 => 24,
            SampleFormat::Float32 => 32,
        }
    }

    /// Bytes of one stereo frame.
    pub fn frame_bytes(self) -> usize {
        2 * (self.bits() / 8) as usize
    }

    /// Bytes of the file's header: 44 for integers, 58 for floats (which carry a `fact`
    /// chunk).
    pub fn header_bytes(self) -> usize {
        match self {
            SampleFormat::Float32 => 58,
            _ => 44,
        }
    }
}

/// The header of a stereo WAV file of `frames` frames at `sample_rate`. The data of a file
/// longer than 4 GiB does not fit a WAV header: its size saturates.
pub fn wav_header(sample_rate: u32, format: SampleFormat, frames: u64) -> Vec<u8> {
    let frame_bytes = format.frame_bytes() as u64;
    let data = frames
        .saturating_mul(frame_bytes)
        .min(u64::from(u32::MAX - 64)) as u32;
    let float = format == SampleFormat::Float32;
    let mut out = Vec::with_capacity(format.header_bytes());
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(format.header_bytes() as u32 - 8 + data).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&(if float { 18u32 } else { 16 }).to_le_bytes());
    out.extend_from_slice(&(if float { 3u16 } else { 1 }).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&sample_rate.to_le_bytes());
    out.extend_from_slice(&(sample_rate.saturating_mul(frame_bytes as u32)).to_le_bytes());
    out.extend_from_slice(&(frame_bytes as u16).to_le_bytes());
    out.extend_from_slice(&(format.bits() as u16).to_le_bytes());
    if float {
        out.extend_from_slice(&0u16.to_le_bytes()); // cbSize
        out.extend_from_slice(b"fact");
        out.extend_from_slice(&4u32.to_le_bytes());
        out.extend_from_slice(&(frames.min(u64::from(u32::MAX)) as u32).to_le_bytes());
    }
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data.to_le_bytes());
    debug_assert_eq!(out.len(), format.header_bytes());
    out
}

/// What to render.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Plan {
    /// Frames of the content: the song from its start to the end of its last placement
    /// (or the loop region), at the sample rate. Written whatever the signal.
    pub body_frames: u64,
    /// Frames the transport plays before the content (module doc > Lead-in): rendered, neither
    /// written nor measured. At most [`MAX_BODY_SECS`].
    pub lead_in_frames: u64,
    pub format: SampleFormat,
}

/// Where the render is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// Rendering the content.
    Body,
    /// Rendering the tail until it falls silent.
    Tail,
    /// Finished: nothing more to write.
    Done,
}

/// Why a render cannot go on.
#[derive(Clone, Debug, PartialEq)]
pub enum OfflineError {
    /// The engine refused the stream.
    Stream(MsgError),
    /// The engine rejected or skipped a message: the render would not be the project.
    Messages { rejected: u32, skipped: u32 },
    /// The engine did not take the stream (its ring never drained).
    Stuck,
    /// The body is empty or longer than [`MAX_BODY_SECS`].
    Length,
}

/// What the content of a render measured, frozen when the content ends: the tail is not part
/// of it.
#[derive(Clone, Debug, PartialEq)]
pub struct Measure {
    /// Frames measured: the content's length.
    pub frames: u64,
    /// Levels by track slot, over the content.
    pub tracks: Vec<Level>,
    /// The output over the content, after the master and before the output protection.
    pub master: Level,
    /// Frames the output protection turned to silence for a non-finite sample, over the
    /// content.
    pub silenced: u64,
    /// The output protection's peak gain reduction over the content ([`Offline::reduction`]).
    pub reduction: f32,
}

/// The offline render (module doc).
pub struct Offline {
    prepare: Prepare,
    host: Host,
    sample_rate: u32,
    plan: Plan,
    stop: Vec<u8>,
    stopped: bool,
    start: Vec<u8>,
    started: bool,
    /// Frames of the pre-roll rendered so far, and how many it has at least.
    preroll: u64,
    preroll_frames: u64,
    /// The chains' latencies the pre-roll watches ([`Offline::latencies`]), and the pre-roll
    /// frame at which they last moved.
    latencies: (u32, u32, u64),
    latencies_at: u64,
    /// The device latency dropped from the start of the file (module doc), set at the start.
    lead: u64,
    /// The frames (counted from the start, like `rendered`) where a block ends and a report is
    /// closed: the stop and the edges of the levels' windows, ascending, once each.
    edges: Vec<u64>,
    /// The first edge not passed yet.
    edge: usize,
    /// Nothing more is written: the tail fell quiet or was cut. The render becomes
    /// [`Phase::Done`] once the levels' windows are over too ([`Offline::measure_end`]).
    ended: bool,
    phase: Phase,
    /// Frames rendered, written or not.
    rendered: u64,
    /// Frames written to the output.
    written: u64,
    /// Quiet frames since the last loud one, past the body; they wait in `held`.
    quiet: u32,
    held_left: Vec<f32>,
    held_right: Vec<f32>,
    silence_frames: u32,
    tail_frames: u64,
    tail_cut: bool,
    threshold: f32,
    peak: f32,
    clipped: u64,
    pcm: Vec<u8>,
    inbox: Vec<u8>,
    /// Times a stream stopped on a full engine and went on after the engine applied some.
    busy: u32,
    /// What the content measured, once the content has been rendered.
    measure: Option<Measure>,
    /// The disk planner's read jobs the host has not taken yet.
    disk_jobs: Vec<Job>,
    /// The media of every source found offline during the render, once each.
    missing: Vec<[u8; 32]>,
    /// Times a step stopped before a block to wait for the disk.
    disk_waits: u64,
    /// Runs each block's render (the allocation detector of a test).
    #[cfg(feature = "testing")]
    render_guard: Option<fn(&mut dyn FnMut())>,
}

impl core::fmt::Debug for Offline {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.debug_struct("Offline")
            .field("phase", &self.phase)
            .field("rendered", &self.rendered)
            .field("written", &self.written)
            .finish_non_exhaustive()
    }
}

impl Offline {
    /// An offline render at `sample_rate`. Refused when the plan's body is empty or longer
    /// than [`MAX_BODY_SECS`], or when the memory is.
    pub fn new(sample_rate: u32, plan: Plan) -> Result<Offline, OfflineError> {
        let rate = f64::from(sample_rate);
        if plan.body_frames == 0
            || plan.body_frames as f64 > MAX_BODY_SECS * rate
            || plan.lead_in_frames as f64 > MAX_BODY_SECS * rate
        {
            return Err(OfflineError::Length);
        }
        let (prepare, mut host) = channel(sample_rate as f32).map_err(OfflineError::Stream)?;
        // The reduction and silenced counters cover this render only (the channel is fresh, so
        // this is belt-and-braces): clear them before the first frame.
        host.engine_mut().reset_limiter_reduction();
        host.engine_mut().reset_limiter_silenced();
        host.tally_levels().map_err(OfflineError::Stream)?;
        let silence_frames = (SILENCE_SECS * sample_rate as f32) as u32;
        let reserve = |n: usize| -> Result<Vec<f32>, OfflineError> {
            let mut v = Vec::new();
            v.try_reserve_exact(n)
                .map_err(|_| OfflineError::Stream(MsgError::OutOfMemory { bytes: n * 4 }))?;
            Ok(v)
        };
        let pcm_cap =
            (MAX_STEP_FRAMES + silence_frames as usize + QUANTUM) * plan.format.frame_bytes();
        let mut pcm = Vec::new();
        pcm.try_reserve_exact(pcm_cap)
            .map_err(|_| OfflineError::Stream(MsgError::OutOfMemory { bytes: pcm_cap }))?;
        Ok(Offline {
            prepare,
            host,
            sample_rate,
            plan,
            stop: Vec::new(),
            stopped: false,
            start: Vec::new(),
            started: false,
            preroll: 0,
            preroll_frames: ((PREROLL_SECONDS * rate) as u64).div_ceil(QUANTUM as u64)
                * QUANTUM as u64,
            latencies: (0, 0, 0),
            latencies_at: 0,
            lead: 0,
            edges: Vec::new(),
            edge: 0,
            ended: false,
            phase: Phase::Body,
            rendered: 0,
            written: 0,
            quiet: 0,
            held_left: reserve(silence_frames as usize + QUANTUM)?,
            held_right: reserve(silence_frames as usize + QUANTUM)?,
            silence_frames,
            tail_frames: (MAX_TAIL_SECS * sample_rate as f32) as u64,
            tail_cut: false,
            threshold: 10f32.powf(SILENCE_DB / 20.0),
            peak: 0.0,
            clipped: 0,
            pcm,
            inbox: Vec::new(),
            busy: 0,
            measure: None,
            disk_jobs: Vec::new(),
            missing: Vec::new(),
            disk_waits: 0,
            #[cfg(feature = "testing")]
            render_guard: None,
        })
    }

    /// The stream (already encoded in the render's epoch) that stops the transport once the
    /// body is rendered.
    pub fn set_stop(&mut self, stream: &[u8]) {
        self.stop.clear();
        self.stop.extend_from_slice(stream);
    }

    /// [`Offline::set_stop`] with the first `len` bytes of the inbox.
    pub fn set_stop_from_inbox(&mut self, len: usize) {
        let len = len.min(self.inbox.len());
        self.stop.clear();
        self.stop.extend_from_slice(&self.inbox[..len]);
    }

    /// The stream (already encoded in the render's epoch) that starts the transport after the
    /// pre-roll (module doc). Without one, the setup starts it and there is no pre-roll: the
    /// file is aligned on the latency the setup leaves before the first block, in which a
    /// device that is not heard yet (one on the master, which fades in) counts none. The
    /// export (`commands::export`) always gives one.
    pub fn set_start(&mut self, stream: &[u8]) {
        self.start.clear();
        self.start.extend_from_slice(stream);
    }

    /// [`Offline::set_start`] with the first `len` bytes of the inbox.
    pub fn set_start_from_inbox(&mut self, len: usize) {
        let len = len.min(self.inbox.len());
        self.start.clear();
        self.start.extend_from_slice(&self.inbox[..len]);
    }

    /// Bytes of the file's header.
    pub fn header_len(&self) -> usize {
        self.plan.format.header_bytes()
    }

    /// Submits a `ControlMsg` stream and applies it before the next render, however long:
    /// a stream the engine's ring cannot hold at once is sent in pieces, each applied
    /// before the next goes in. The last message of the setup is the one that starts the
    /// transport.
    pub fn submit(&mut self, stream: &[u8]) -> Result<(), OfflineError> {
        let mut rest = stream;
        for _ in 0..MAX_DRAIN_ROUNDS {
            match self.prepare.submit(rest) {
                Ok(()) => return self.drain(),
                Err(MsgError::EngineBusy) => {
                    self.busy += 1;
                    let at = self.prepare.preparer().stopped_at().unwrap_or(0);
                    rest = &rest[at.min(rest.len())..];
                    self.host.pump();
                    self.prepare.flush();
                }
                Err(error) => return Err(OfflineError::Stream(error)),
            }
        }
        Err(OfflineError::Stuck)
    }

    /// Applies everything the engine holds: what waited on the queue and what sits in the ring
    /// (the engine applies at most `MAX_APPLY_PER_BLOCK` messages per block), so that the
    /// transport starts, and the first frame is rendered, from the whole setup, however long.
    /// The engine takes its live notes at each of these blocks and keeps only the last ones:
    /// a stream for an export carries none (the project plays itself).
    fn drain(&mut self) -> Result<(), OfflineError> {
        for _ in 0..MAX_DRAIN_ROUNDS {
            let applied = self.host.pump();
            self.prepare.flush();
            if applied == 0 && self.prepare.preparer().pending() == 0 {
                return Ok(());
            }
        }
        Err(OfflineError::Stuck)
    }

    /// The render's clock for the disk planner: the time rendered so far, in milliseconds.
    fn clock_ms(&self) -> u64 {
        (self.preroll + self.rendered).saturating_mul(1000) / u64::from(self.sample_rate.max(1))
    }

    /// Renders the pre-roll and submits the start stream (module doc). `Ok(false)` while it
    /// waits for the disk.
    fn start(&mut self) -> Result<bool, OfflineError> {
        if self.started {
            return Ok(true);
        }
        if !self.start.is_empty() {
            let limit = self.preroll_frames
                + (MAX_PREROLL_SETTLE_SECONDS * f64::from(self.sample_rate)) as u64;
            while self.preroll < limit && self.preroll < self.preroll_end() {
                self.prepare.flush();
                if !self.settle()? {
                    return Ok(false);
                }
                self.preroll += self.render(QUANTUM) as u64;
                let latencies = self.latencies();
                if latencies != self.latencies {
                    self.latencies = latencies;
                    self.latencies_at = self.preroll;
                }
            }
            // The pre-roll is not part of the content: the levels start again where the content does.
            self.host.write_feedback();
        }
        self.align()?;
        if !self.start.is_empty() {
            let start = std::mem::take(&mut self.start);
            self.submit(&start)?;
            self.start = start;
        }
        self.started = true;
        Ok(true)
    }

    /// Where the pre-roll may end (module doc): [`PREROLL_SECONDS`] after the chains' latencies
    /// last moved, plus the latency, in whole blocks. Without a latency, [`PREROLL_SECONDS`].
    fn preroll_end(&self) -> u64 {
        let latency =
            u64::from(self.host.engine().graph().latency()).next_multiple_of(QUANTUM as u64);
        self.latencies_at + self.preroll_frames + latency
    }

    /// What the pre-roll watches of the chains' latencies, as the last block measured them: the
    /// output's, the master's, and the sum of the tracks'.
    fn latencies(&self) -> (u32, u32, u64) {
        let engine = self.host.engine();
        let tracks = engine.state().tracks.as_slice().iter().flatten();
        (
            engine.graph().latency(),
            engine.graph().master_latency(),
            tracks.map(|t| u64::from(t.graph.latency())).sum(),
        )
    }

    /// Reads the device latency the engine compensates and sets the file's start on it, the
    /// levels' windows and the blocks' edges (module doc > Device latency).
    fn align(&mut self) -> Result<(), OfflineError> {
        self.host.engine_mut().measure_latency();
        let engine = self.host.engine();
        let body = self.plan.body_frames;
        let tracks = engine.state().tracks.as_slice();
        // `T + M`, where every track comes out. Under a capped compensation a track whose delay
        // is held at the limit comes out earlier (`crate::graph` > Latency): the file starts
        // where the first track comes out, so that none loses its first frames.
        let graph = engine.graph();
        let mut lead = graph.latency();
        if graph.latency_capped() {
            let earliest = tracks
                .iter()
                .flatten()
                .map(|t| t.graph.latency().saturating_add(t.graph.delay()))
                .min()
                .unwrap_or(0);
            lead = lead.min(earliest.saturating_add(graph.master_latency()));
        }
        self.lead = u64::from(lead);
        // The content comes out after the lead-in too: every window and edge moves by it.
        let skip = self.plan.lead_in_frames;
        let out_of_memory = |n: usize| OfflineError::Stream(MsgError::OutOfMemory { bytes: n * 8 });
        // Each track's meter, read before the compensation, shows the song after its own
        // chain's latency; an empty slot has none.
        let mut leads = Vec::new();
        leads
            .try_reserve_exact(tracks.len())
            .map_err(|_| out_of_memory(tracks.len()))?;
        leads.extend(
            tracks
                .iter()
                .map(|t| t.as_deref().map_or(0, |t| u64::from(t.graph.latency()))),
        );
        let count = leads.len() * 2 + 3;
        let mut edges = Vec::new();
        edges
            .try_reserve_exact(count)
            .map_err(|_| out_of_memory(count))?;
        edges.extend([skip + body, skip + self.lead, skip + body + self.lead]);
        for (slot, track) in tracks.iter().enumerate() {
            if track.is_some() {
                edges.extend([skip + leads[slot], skip + body + leads[slot]]);
            }
        }
        edges.retain(|&e| e > 0);
        edges.sort_unstable();
        edges.dedup();
        self.edges = edges;
        self.edge = 0;
        let lead = self.lead;
        self.host
            .tally_levels_over(
                body,
                |slot| skip + leads.get(slot).copied().unwrap_or(0),
                skip + lead,
            )
            .map_err(OfflineError::Stream)
    }

    /// The device latency the render drops from the start of the file (module doc > Device
    /// latency): the engine's `T + M` once the render started, 0 before.
    pub fn lead(&self) -> u64 {
        self.lead
    }

    /// The frames of the lead-in ([`Plan::lead_in_frames`]): rendered before the content,
    /// neither written nor measured.
    pub fn lead_in(&self) -> u64 {
        self.plan.lead_in_frames
    }

    /// The frame, counted from the start, where the content's first frame comes out: past the
    /// lead-in and the device latency.
    fn content_start(&self) -> u64 {
        self.plan.lead_in_frames + self.lead
    }

    /// Gets the disk planner idle before a block (module doc): `Ok(true)` when the block can
    /// be rendered, `Ok(false)` when reads are under way and the host must serve them first.
    fn settle(&mut self) -> Result<bool, OfflineError> {
        // A project without audio clips has nothing to wait for: its render is as before.
        if self.prepare.disk().no_sources() && self.prepare.disk().idle() && !self.waiting() {
            return Ok(true);
        }
        for _ in 0..MAX_SETTLE_ROUNDS {
            // What the planner sent (segments, rings) is applied before it is asked again.
            self.drain()?;
            let now = self.clock_ms();
            let n = self.prepare.disk_poll(now).len();
            if self.disk_jobs.try_reserve(n).is_err() {
                // Never left in flight unseen by the host (the render would wait for them
                // forever): failed back, the planner reads them again later.
                for i in 0..n {
                    let id = self.prepare.disk().jobs()[i].id;
                    self.prepare.disk_failed(id, Failure::Unreadable);
                }
                continue;
            }
            self.disk_jobs.extend_from_slice(self.prepare.disk().jobs());
            for media in self.prepare.disk().offline_media() {
                if !self.missing.contains(&media) {
                    self.missing.push(media);
                }
            }
            if self.waiting() {
                return Ok(false);
            }
            if self.prepare.disk().idle() && self.prepare.preparer().pending() == 0 {
                // The poll's last messages reach the engine before the block.
                self.drain()?;
                return Ok(true);
            }
        }
        Ok(true)
    }

    /// Whether the render waits for read jobs: some not taken by the host yet
    /// ([`Offline::take_disk_jobs`]) or not answered yet.
    pub fn waiting(&self) -> bool {
        !self.disk_jobs.is_empty() || self.prepare.disk().in_flight() > 0
    }

    /// The read jobs the host has not taken yet, taken: each must be answered with
    /// [`Offline::disk_done`] or [`Offline::disk_failed`].
    pub fn take_disk_jobs(&mut self) -> Vec<Job> {
        std::mem::take(&mut self.disk_jobs)
    }

    /// Job `id` read `bytes` of a file of `file_len` bytes.
    pub fn disk_done(&mut self, id: u32, bytes: &[u8], file_len: u64) {
        self.prepare.disk_done(id, bytes, file_len);
    }

    /// Job `id` could not be read.
    pub fn disk_failed(&mut self, id: u32, why: Failure) {
        self.prepare.disk_failed(id, why);
    }

    /// The media (SHA-256 of the blob) of every audio source found offline during the render
    /// once a clip of it played (a voice asked for it: `Disk::offline_media`): those clips are
    /// silent in the file. A source whose clips are outside the rendered range is not named.
    pub fn missing(&self) -> &[[u8; 32]] {
        &self.missing
    }

    /// Times a step stopped before a block to wait for the disk.
    pub fn disk_waits(&self) -> u64 {
        self.disk_waits
    }

    /// Blocks in which an audio clip's voice lacked frames (`DiskStats::underruns`): 0 in an
    /// export whose reads were all served.
    pub fn underruns(&self) -> u32 {
        self.host
            .engine()
            .disk_stats()
            .underruns
            .load(core::sync::atomic::Ordering::Relaxed)
    }

    /// The address-stable inbox of at least `len` bytes, for a host that writes a stream
    /// into memory it shares with the engine (the WASM build); `None` when the memory is
    /// refused.
    pub fn inbox(&mut self, len: usize) -> Option<&mut [u8]> {
        if len > self.inbox.len() {
            self.inbox.try_reserve_exact(len - self.inbox.len()).ok()?;
            self.inbox.resize(len, 0);
        }
        Some(&mut self.inbox)
    }

    /// Submits the first `len` bytes of the inbox ([`Offline::submit`]).
    pub fn submit_inbox(&mut self, len: usize) -> Result<(), OfflineError> {
        let stream = std::mem::take(&mut self.inbox);
        let result = self.submit(&stream[..len.min(stream.len())]);
        self.inbox = stream;
        result
    }

    /// How many times the engine was full while a stream went in (the stream then waited for
    /// the engine to apply what it held).
    pub fn busy(&self) -> u32 {
        self.busy
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    /// Frames rendered so far, whether written or not.
    pub fn rendered(&self) -> u64 {
        self.rendered
    }

    /// Frames written to the output so far: the length of the file once the render is done.
    pub fn written(&self) -> u64 {
        self.written
    }

    /// The body's length in frames.
    pub fn body_frames(&self) -> u64 {
        self.plan.body_frames
    }

    /// Whether the tail was cut at [`MAX_TAIL_SECS`] while still sounding.
    pub fn tail_cut(&self) -> bool {
        self.tail_cut
    }

    /// The largest sample written, after the output protection (#402) and before the integer
    /// rounding of the format (linear). Since the output protection holds every sample to
    /// [`crate::limiter::CEILING`] (−0.3 dBFS), `peak` is always ≤ that value and `clipped`
    /// is always 0. They remain because the WAV export result shows a "highest level" figure
    /// to the user, and future formats may have a different ceiling. The overload the user
    /// cares about (a mix pushed into the limiter) is [`Offline::reduction`], not `peak`.
    pub fn peak(&self) -> f32 {
        self.peak
    }

    /// The peak gain reduction the output protection applied over this render, in `[0, 1]`
    /// (`0.0` = never engaged). This is a gain-reduction ratio, not a level: `-20·log10(1 -
    /// reduction)` is the deepest attenuation in dB. The export shows a warning when it is above
    /// a small threshold: the file does not clip (the limiter holds it under the ceiling), but
    /// the mix was pushed into the limiter, so it was audibly attenuated. It measures the same
    /// over-the-ceiling condition the master meter shows live before the limiter, but as the
    /// reduction the limiter applied, not as the pre-limiter level (#402, 2026-10-31).
    pub fn reduction(&self) -> f32 {
        self.host.engine().limiter_reduction()
    }

    /// How many stereo frames the protection turned to silence because a sample was non-finite
    /// (NaN or infinity) over this render (frames, not samples). `0` on a clean render. The
    /// limiter is the last stage, so a device or a non-device path (master strip, automation,
    /// summing) that blew up leaves the engine as silence that the output `assert_finite` can no
    /// longer catch; this counter is how an offline render still catches it (#402).
    pub fn silenced(&self) -> u64 {
        self.host.engine().limiter_silenced()
    }

    /// Samples an integer format clipped to full scale. Always 0 since the output protection
    /// (#402) holds every sample below the integer range of any standard format. Use
    /// [`Offline::reduction`] to warn the user about an overloaded mix.
    pub fn clipped(&self) -> u64 {
        self.clipped
    }

    /// The bytes written by the last [`Offline::step`].
    pub fn pcm(&self) -> &[u8] {
        &self.pcm
    }

    /// The file's header for what was written. Call it once the render is done.
    pub fn header(&self) -> Vec<u8> {
        wav_header(self.sample_rate, self.plan.format, self.written)
    }

    /// Renders up to `max_frames` (clamped to [`MAX_STEP_FRAMES`], at least one block)
    /// and encodes what is to be written into [`Offline::pcm`], replacing the last step's.
    /// Returns the phase after the step. Cheap to call again once [`Phase::Done`]. Stops
    /// before a block, possibly the first, while the disk planner has reads under way
    /// ([`Offline::waiting`]: module doc).
    pub fn step(&mut self, max_frames: usize) -> Result<Phase, OfflineError> {
        self.pcm.clear();
        if self.phase == Phase::Done {
            return Ok(Phase::Done);
        }
        let budget = max_frames.clamp(QUANTUM, MAX_STEP_FRAMES);
        let mut used = 0;
        if !self.start()? {
            self.disk_waits += 1;
            used = budget;
        }
        while used < budget && self.phase != Phase::Done {
            if self.phase == Phase::Body && self.rendered >= self.measure_end() {
                self.phase = Phase::Tail;
                self.freeze_measure();
            }
            // The tail ended (quiet, or cut), but no earlier than the levels' windows.
            if self.phase == Phase::Tail && self.ended {
                self.phase = Phase::Done;
                break;
            }
            // The transport stops on the content's last frame, `lead` frames before that frame
            // comes out (module doc > Device latency), after the lead-in.
            if self.rendered >= self.plan.lead_in_frames + self.plan.body_frames && !self.stopped {
                self.stopped = true;
                if !self.stop.is_empty() {
                    let stop = std::mem::take(&mut self.stop);
                    self.submit(&stop)?;
                    self.stop = stop;
                }
            }
            self.prepare.flush();
            if !self.settle()? {
                self.disk_waits += 1;
                break;
            }
            // A block ends on the next edge: the content's last frame, so that the stop lands
            // there and not up to a block later (what follows the range must not be heard), and
            // the levels' windows, whose reports are closed there.
            let block = match self.edges.get(self.edge) {
                Some(&edge) => (edge - self.rendered).min(QUANTUM as u64) as usize,
                None => QUANTUM,
            };
            let n = self.render(block);
            used += n;
            self.take_block(n);
            if self.edges.get(self.edge) == Some(&self.rendered) {
                self.edge += 1;
                self.host.write_feedback();
            }
            // The output protection's counters cover the content: what the lead-in did to them
            // is forgotten where the content's first frame comes out (an edge: a block ends
            // there).
            if self.plan.lead_in_frames > 0 && self.rendered == self.content_start() {
                self.host.engine_mut().reset_limiter_reduction();
                self.host.engine_mut().reset_limiter_silenced();
            }
        }
        let (rejected, skipped) = (
            self.prepare.preparer().rejected(),
            self.host.engine().skipped(),
        );
        if rejected > 0 || skipped > 0 {
            return Err(OfflineError::Messages { rejected, skipped });
        }
        Ok(self.phase)
    }

    /// What the content measured: `None` until the content has been rendered (the first step
    /// that reaches [`Phase::Tail`]). The tail is not in it.
    pub fn measure(&self) -> Option<&Measure> {
        self.measure.as_ref()
    }

    /// The frame, counted from the start, after the content's last one comes out: the body
    /// past the device latency (module doc > Device latency).
    fn content_end(&self) -> u64 {
        self.plan.body_frames + self.content_start()
    }

    /// The frame, counted from the start, where every level window has ended: the content's
    /// end, or later under a capped compensation, where a track that comes out after the
    /// others meters its last frame (`body + L_t`, the last edge). The content is rendered
    /// ([`Phase::Body`]) until then.
    fn measure_end(&self) -> u64 {
        self.edges
            .last()
            .copied()
            .unwrap_or(0)
            .max(self.content_end())
    }

    /// Keeps the levels of the content. Its last block ended on an edge (the last one), which
    /// closed the metering period there.
    fn freeze_measure(&mut self) {
        if let Some(levels) = self.host.levels() {
            self.measure = Some(Measure {
                frames: levels.frames,
                tracks: levels.tracks,
                master: levels.master,
                silenced: self.host.engine().limiter_silenced(),
                reduction: self.host.engine().limiter_reduction(),
            });
        }
    }

    /// Renders one block of the engine: the audio path, the only part of a step a test's
    /// allocation detector may watch ([`Offline::set_render_guard`]).
    fn render(&mut self, frames: usize) -> usize {
        #[cfg(feature = "testing")]
        if let Some(guard) = self.render_guard {
            let mut n = 0;
            let host = &mut self.host;
            guard(&mut || n = host.render(frames));
            return n;
        }
        self.host.render(frames)
    }

    /// Runs every block's render through `guard` (a test wraps it in its allocation detector:
    /// the disk planner and the encoding around it allocate, the audio path must not).
    #[cfg(feature = "testing")]
    pub fn set_render_guard(&mut self, guard: fn(&mut dyn FnMut())) {
        self.render_guard = Some(guard);
    }

    /// Writes or holds the `n` frames just rendered.
    fn take_block(&mut self, n: usize) {
        for i in 0..n {
            let (l, r) = (self.host.left()[i], self.host.right()[i]);
            let (l, r) = (
                if l.is_finite() { l } else { 0.0 },
                if r.is_finite() { r } else { 0.0 },
            );
            let index = self.rendered;
            self.rendered += 1;
            // What comes out before the song's first frame: the lead-in and the device latency.
            if index < self.content_start() {
                continue;
            }
            if index < self.content_end() {
                self.write(l, r);
                continue;
            }
            if self.phase == Phase::Done || self.ended {
                continue;
            }
            if l.abs() > self.threshold || r.abs() > self.threshold {
                for k in 0..self.held_left.len() {
                    let (hl, hr) = (self.held_left[k], self.held_right[k]);
                    self.write(hl, hr);
                }
                self.held_left.clear();
                self.held_right.clear();
                self.quiet = 0;
                self.write(l, r);
            } else {
                self.held_left.push(l);
                self.held_right.push(r);
                self.quiet += 1;
                if self.quiet >= self.silence_frames {
                    self.ended = true;
                    continue;
                }
            }
            if self.rendered - self.content_end() >= self.tail_frames {
                self.tail_cut = true;
                self.ended = true;
            }
        }
    }

    /// Encodes one frame into the output.
    fn write(&mut self, l: f32, r: f32) {
        self.written += 1;
        self.peak = self.peak.max(l.abs()).max(r.abs());
        for s in [l, r] {
            match self.plan.format {
                SampleFormat::Float32 => self.pcm.extend_from_slice(&s.to_le_bytes()),
                SampleFormat::Pcm16 => {
                    let v = self.quantize(s, 32_767.0);
                    self.pcm.extend_from_slice(&(v as i16).to_le_bytes());
                }
                SampleFormat::Pcm24 => {
                    let v = self.quantize(s, 8_388_607.0);
                    self.pcm.extend_from_slice(&v.to_le_bytes()[..3]);
                }
            }
        }
    }

    /// `s` as an integer of full scale `scale`, rounded and clipped (and counted).
    fn quantize(&mut self, s: f32, scale: f32) -> i32 {
        if s.abs() > 1.0 {
            self.clipped += 1;
        }
        (s.clamp(-1.0, 1.0) * scale).round() as i32
    }
}

/// A render block is never larger than the engine's block limit.
const _: () = assert!(QUANTUM <= limits::MAX_BLOCK_FRAMES);
