//! The prepare/apply cycle (MO-1, `docs/specs/02-decoupage-mvp.md` § 2.3): the two sides
//! of the engine channel that `crate::msg` declares.
//!
//! - [`Preparer`], the **prepare side** (a Worker in web mode, the helper's control thread
//!   in Boost mode): decodes the `ControlMsg` stream, turns each message into at most one
//!   [`RtMsg`] ([`Preparer::prepare`], which may allocate, fallibly), pushes it on the rt
//!   ring (or parks it in its ordered queue when the ring is full), routes the live notes
//!   to the live queue, and drops the [`Garbage`] the audio side sends back.
//! - [`Engine`], the **audio side**: at the start of each block ([`Engine::begin_block`])
//!   it applies the rt messages that arrived ([`Engine::apply`]: no allocation, no free,
//!   no lock, no panic), then takes the live events of the block, then checks the live
//!   overflow. What it replaces goes back as one garbage item per message.
//!
//! [`channel`] builds both sides, their rings and the initial [`State`]. The transport of
//! each target (the helper's thread, the web Worker on shared memory) is MO-2's; rendering
//! the tracks is the graph's ([`crate::graph`], MO-3: [`Engine::render`]); routing events
//! with their offsets ([`crate::events`], MO-4) is the graph's too; the transport clock
//! TR-1's; launching LA's. [`State`] holds what they will read, nothing more.
//!
//! A track that leaves its slot (removed, replaced, or dropped by a `Reset`) is not garbage
//! at `apply`: it fades out in the graph, then comes back through the retire ring, which
//! [`Preparer::collect`] drains with the garbage ring.
//!
//! # The shadow
//!
//! The prepare side keeps a shadow of the runtime tables the audio side will hold once
//! everything sent is applied: the capacity of every slot array, which tracks and which
//! devices exist. It decides the growths from it (module doc of `crate::msg`) and refuses
//! a message naming a track or a device that does not exist ([`MsgError::NoSuchTarget`]).
//! `prepare` is atomic: every allocation happens first, the shadow and the staging are
//! changed only once they all succeeded, so a refused allocation
//! ([`MsgError::OutOfMemory`]) leaves the prepare side as it was.

use std::collections::{HashMap, VecDeque};
use std::sync::Arc;

use rtrb::{Consumer, Producer, PushError, RingBuffer};

use crate::arrangement;
use crate::automation::TrackLanes;
use crate::clip_player::{ClipNotes, ClipPlayer};
use crate::device::{Device, DeviceDescriptor, DeviceRole, DeviceSetup, EventBuffer, Factory};
use crate::graph::{
    BlockClock, Graph, Outgoing, RETIRE_RING_CAPACITY, Retired, TRACK_INPUT_EVENTS, TrackGraph,
};
use crate::launcher;
use crate::limiter::Limiter;
use crate::metronome::{Clicker, MAX_COUNT_IN_BARS};
use crate::msg::{
    ActiveClip, AutomationPoint, AutomationTarget, ClipSlot, ControlMsg, DeviceKind, DeviceReadout,
    DeviceSlot, Feedback, Garbage, HEADER_BYTES, Header, LaneSlot, LaunchMsg, LiveEvent,
    LiveOverflow, MsgError, Note, PAGE_SLOTS, Page, PagedGrowth, PagedPut, PagedSpare, ParamId,
    Placed, Put, RtMsg, SceneSlot, Slots, SourceSlot, Spare, Table, Tag, TrackKind, TrackMeter,
    TrackSlot, TransportMsg, TransportState, limits, state_pairs, try_box,
};
use crate::recorder::{RecordClock, Recorder};
use crate::time::{Frame, LoopRegion, Quantize, SampleRate, Tempo, Tick, TimeSignature};
use crate::transport::{Segment, Transport};

/// Initial capacities of the runtime tables: small, every table grows on demand
/// (decision 7), each kind up to its safety limit.
pub mod initial {
    pub const TRACKS: usize = 16;
    /// Pages of the clip directory (each page holds `msg::PAGE_SLOTS` clips).
    pub const CLIP_PAGES: usize = 4;
    /// Pages of the lane directory.
    pub const LANE_PAGES: usize = 1;
    pub const SOURCES: usize = 16;
    pub const DEVICES_PER_TRACK: usize = 4;
    pub const SCENES_PER_TRACK: usize = 8;
}

/// The lowest sample rate the devices build for (#236): below it they fall back to 48 kHz.
pub const MIN_DEVICE_RATE: u32 = 8_000;

/// Resolves a device kind to the factory that builds it (the registry the host gives).
pub type Resolver = fn(DeviceKind) -> Option<Factory>;

/// The resolver of the built-in devices: the registry of [`crate::devices`] (DV-1).
pub fn builtin_factory(kind: DeviceKind) -> Option<Factory> {
    crate::devices::factory(kind)
}

// ---------------------------------------------------------------- the engine state

/// A device of a track's chain, as `prepare` built it.
pub struct DeviceEntry {
    pub device: Box<dyn Device>,
    pub enabled: bool,
    /// A MIDI effect's output, sized by `prepare` from its declared bounds
    /// ([`crate::graph::TRACK_INPUT_EVENTS`]); `None` for the other roles.
    pub events_out: Option<EventBuffer>,
    /// How much of the device's output the chain hears, in `[0, 1]`, moving toward 1 while
    /// it is enabled and in its slot and toward 0 otherwise (#233, [`crate::graph`] >
    /// Device fades). 1 as `prepare` builds it.
    pub(crate) fade: f32,
    /// The slot an outgoing device held: it fades out there.
    pub(crate) slot: u16,
    /// How an outgoing device fades out at its slot ([`Leave`]).
    pub(crate) leave: Leave,
}

/// How an outgoing device fades out at its slot ([`crate::graph`] > Device fades). One byte:
/// it fits in [`DeviceEntry`]'s padding.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Leave {
    /// Replaced: in parallel with its replacement (#233).
    #[default]
    Parallel,
    /// Removed, without a line: in series, before the device now in its slot (#800).
    Series,
    /// Removed, with a line: through its line, in parallel with the device in its slot, as
    /// a replaced one (#749), until a device without a line moves into the slot toward the
    /// head (#838), which makes it [`Leave::Front`].
    Lined,
    /// Removed, with a line, a device without a line moved into its slot from behind it: it
    /// fades out through its line in front of that device, which receives the slot's old
    /// timing until the slot switches (#838).
    Front,
}

impl DeviceEntry {
    /// A device as `prepare` builds it: enabled, fully heard.
    pub fn new(device: Box<dyn Device>, events_out: Option<EventBuffer>) -> Self {
        DeviceEntry {
            device,
            enabled: true,
            events_out,
            fade: 1.0,
            slot: 0,
            leave: Leave::Parallel,
        }
    }

    /// The track its detection listens to (#952, [`Device::sidechain`]), `None` for its own.
    pub fn key(&self) -> Option<TrackSlot> {
        self.device.sidechain()
    }

    /// How much of the device's output the chain hears at the next frame (#233).
    pub fn fade(&self) -> f32 {
        self.fade
    }

    /// The level its fade moves toward: 1 while enabled, 0 otherwise (an outgoing device is
    /// disabled).
    pub(crate) fn target(&self) -> f32 {
        if self.enabled { 1.0 } else { 0.0 }
    }
}

impl core::fmt::Debug for DeviceEntry {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.debug_struct("DeviceEntry")
            .field("kind", &self.device.descriptor().kind)
            .field("enabled", &self.enabled)
            .finish()
    }
}

/// A launch asked for a track, executed at the next quantization boundary (LA's).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LaunchRequest {
    Clip(SceneSlot),
    Stop,
}

/// A track: its mix, its chain (a slot array of devices), its row of the launch grid (a
/// slot array of clips) and its arrangement (a content snapshot).
#[derive(Debug)]
pub struct Track {
    pub kind: TrackKind,
    pub gain: f32,
    pub pan: f32,
    pub mute: bool,
    pub solo: bool,
    pub armed: bool,
    pub monitor: bool,
    pub devices: Slots<Box<DeviceEntry>>,
    pub scenes: Slots<ClipSlot>,
    pub placements: Table<Placed>,
    /// The last launch asked for this track, not yet taken by its player.
    pub launch: Option<LaunchRequest>,
    /// `BackToArrangement` asked for this track, not yet taken by its player (GR-1).
    pub back: bool,
    /// The graph's levels of the track, and its link while it retires.
    pub graph: TrackGraph,
    /// The clip player (CL-2): the launched clip and its read state.
    pub player: ClipPlayer,
    /// Given by the prepare side's disk planner when the track is created: a request of a
    /// track that the slot no longer holds is ignored (AU-3).
    pub instance: u32,
    /// Its stream ports (AU-3, [`crate::audio_source`]): what its voices read from disk.
    pub ports: [crate::audio_source::Port; crate::audio_source::PORTS_PER_TRACK],
    /// The audio clip player (AU-4, [`crate::devices::clip_player`]): the instrument stage of
    /// an audio track.
    pub audio: crate::devices::clip_player::AudioPlayer,
}

/// What a clip plays.
#[derive(Debug)]
pub enum ClipContent {
    /// A MIDI clip's notes, in their delivery order ([`crate::clip_player`]).
    Notes(ClipNotes),
    /// An audio clip (AU-3 sends it, AU-4 plays it), boxed so that a clip slot stays as small
    /// as a MIDI clip's (the clip table's worst case counts against the wasm32 cap).
    Audio(Box<AudioClip>),
}

/// An audio clip: a range `[start, start + length)` of a source, its linear gain and its loop
/// in source frames relative to `start`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AudioClip {
    pub source: SourceSlot,
    pub start: Frame,
    pub length: Frame,
    pub gain: f32,
    pub looping: Option<(Frame, Frame)>,
}

/// A clip: its content, its length and its loop (ticks, MIDI clips).
#[derive(Debug)]
pub struct Clip {
    pub length: Tick,
    /// The loop `[start, end)` within `[0, length]`; `None`: played once (CL-2).
    pub looping: Option<LoopRegion>,
    /// The track whose clip player plays it, written by the audio side (CL-2): a clip
    /// plays on one track at a time.
    pub on_track: Option<TrackSlot>,
    pub content: ClipContent,
}

/// An automation lane: what it drives and its points (a content snapshot), sorted by tick,
/// one per tick, finite (the Preparer's work); a gain lane's values are in dB; and the audio
/// side's state of its reading ([`crate::automation`], AM-2).
#[derive(Debug)]
pub struct Lane {
    pub track: TrackSlot,
    pub target: AutomationTarget,
    pub points: Table<AutomationPoint>,
    pub run: crate::automation::LaneRun,
}

/// A declared audio source and its resident segments (AU-3, [`crate::audio_source`]): the
/// disk side puts them (`RtMsg::SegmentPut`), voices read them.
#[derive(Debug)]
pub struct Source {
    pub sample_rate: u32,
    pub channels: u8,
    pub frames: Frame,
    pub segments: [Option<Box<crate::audio_source::Segment>>; crate::audio_source::MAX_SEGMENTS],
}

/// Transport settings (`SetTransport`).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct TransportSettings {
    pub tempo: Tempo,
    pub signature: TimeSignature,
    pub launch_quantize: Quantize,
}

/// The metronome (`SetMetronome`, TR-2).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Metronome {
    pub enabled: bool,
    pub volume: f32,
    pub count_in_bars: u8,
}

/// The master mix (`SetMaster`, MX-1).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Master {
    pub gain: f32,
    pub pan: f32,
    pub mute: bool,
}

impl Default for Master {
    fn default() -> Self {
        Master {
            gain: 1.0,
            pan: 0.0,
            mute: false,
        }
    }
}

/// What the transport orders asked; TR-1's clock reads and consumes it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Playback {
    pub playing: bool,
    pub recording: bool,
    /// How much earlier the notes of a take are placed, in microseconds: the value of the
    /// last `SetRecording { recording: true }`, even one sent while a take runs (#560). The
    /// recorder takes it when a take begins and keeps its own for the take.
    pub record_shift_us: i32,
    pub loop_region: Option<LoopRegion>,
    /// The position the last `Play` or `Seek` asked for, not yet taken by the clock.
    pub cue: Option<Tick>,
}

/// A runtime table too large to move slot by slot (clips, lanes): a directory of pages of
/// [`PAGE_SLOTS`] slots. A page is allocated by `prepare` the first time one of its slots
/// is used; the directory grows like any slot array, so a growth moves one pointer per
/// page (at most `limit / PAGE_SLOTS`), never one per slot.
#[derive(Debug)]
pub struct Paged<T> {
    pages: Slots<Page<T>>,
}

impl<T> Paged<T> {
    /// An empty table whose directory holds `pages` pages, none allocated.
    pub fn try_new(pages: usize) -> Result<Self, MsgError> {
        Ok(Paged {
            pages: Table::try_filled(pages)?,
        })
    }

    /// Slots the directory can address.
    pub fn capacity(&self) -> usize {
        self.pages.capacity().saturating_mul(PAGE_SLOTS)
    }

    /// Pages the directory holds (allocated or not).
    pub fn directory_capacity(&self) -> usize {
        self.pages.capacity()
    }

    /// The value in `slot`, if any.
    pub fn get(&self, slot: u32) -> Option<&T> {
        let slot = slot as usize;
        self.pages
            .as_slice()
            .get(slot / PAGE_SLOTS)?
            .as_ref()?
            .as_slice()
            .get(slot % PAGE_SLOTS)?
            .as_ref()
    }

    /// The value in `slot`, to change, if any.
    pub fn get_mut(&mut self, slot: u32) -> Option<&mut T> {
        let slot = slot as usize;
        self.pages
            .as_mut_slice()
            .get_mut(slot / PAGE_SLOTS)?
            .as_mut()?
            .as_mut_slice()
            .get_mut(slot % PAGE_SLOTS)?
            .as_mut()
    }

    /// Calls `f` with the slot and the value of every value held, in slot order, visiting
    /// every slot of the allocated pages. No allocation.
    pub fn for_each_mut(&mut self, mut f: impl FnMut(u32, &mut T)) {
        for (p, page) in self.pages.as_mut_slice().iter_mut().enumerate() {
            let Some(page) = page.as_mut() else {
                continue;
            };
            for (i, value) in page.as_mut_slice().iter_mut().enumerate() {
                if let Some(value) = value.as_mut() {
                    // A directory addresses fewer than `u32::MAX` slots (`limits`).
                    f((p * PAGE_SLOTS + i) as u32, value);
                }
            }
        }
    }

    /// The values held, in slot order.
    pub fn iter(&self) -> impl Iterator<Item = &T> {
        self.pages
            .as_slice()
            .iter()
            .flatten()
            .flat_map(|page| page.as_slice().iter().flatten())
    }

    /// Puts a value on the audio path (see [`PagedPut`]): the larger directory first, then
    /// the page, then the value. Returns what is left over and whether the put was a
    /// contract violation (a directory not larger than the live one, a slot beyond it).
    fn put(&mut self, put: PagedPut<T>) -> (PagedSpare<T>, bool) {
        let PagedPut {
            slot,
            value,
            growth,
        } = put;
        let mut violation = false;
        let mut spare = PagedSpare::NONE;
        let index = slot as usize;
        if let Some(mut growth) = growth {
            if let Some(mut directory) = growth.directory.take() {
                if directory.capacity() > self.pages.capacity() {
                    directory.take_slots_from(&mut self.pages);
                    growth.directory = Some(core::mem::replace(&mut self.pages, directory));
                } else {
                    growth.directory = Some(directory);
                    violation = true;
                }
            }
            if let Some(page) = growth.page.take() {
                match self.pages.as_mut_slice().get_mut(index / PAGE_SLOTS) {
                    Some(entry @ None) => *entry = Some(page),
                    _ => growth.page = Some(page),
                }
            }
            spare.growth = Some(growth);
        }
        let entry = self
            .pages
            .as_mut_slice()
            .get_mut(index / PAGE_SLOTS)
            .and_then(Option::as_mut)
            .and_then(|page| page.as_mut_slice().get_mut(index % PAGE_SLOTS));
        match entry {
            Some(entry) => spare.item = entry.replace(value),
            None => {
                spare.item = Some(value);
                violation = true;
            }
        }
        (spare, violation)
    }

    /// Takes the value out of `slot` (`None` when empty or its page was never allocated);
    /// `Err` when the slot is beyond the directory.
    fn take(&mut self, slot: u32) -> Result<Option<T>, ()> {
        let index = slot as usize;
        match self.pages.as_mut_slice().get_mut(index / PAGE_SLOTS) {
            Some(Some(page)) => Ok(page
                .as_mut_slice()
                .get_mut(index % PAGE_SLOTS)
                .and_then(Option::take)),
            Some(None) => Ok(None),
            None => Err(()),
        }
    }
}

/// Makes a lane's points what the audio side reads (AM-2, [`crate::automation`]): finite
/// values only, sorted by tick, one point per tick (the compiler sends them so; otherwise
/// which of equal ticks stays is the unstable sort's choice, the same in every build). A gain
/// lane keeps its dB: the audio side reads them along the fader's travel, which clamps
/// them to its range ([`crate::fader`]). In place, no allocation, off the audio path.
fn sanitize_points(points: &mut Vec<AutomationPoint>) {
    points.retain(|p| p.value.is_finite());
    if !points.is_sorted_by(|a, b| a.tick < b.tick) {
        points.sort_unstable_by_key(|p| p.tick);
        points.dedup_by_key(|p| p.tick);
    }
}

/// Everything the audio side holds about the project. Built by `prepare` (the initial one
/// by [`channel`], a fresh one for each `Reset`), mutated only by `apply`.
#[derive(Debug)]
pub struct State {
    pub transport: TransportSettings,
    /// The project's scale (`SetScale`, #690), copied into every block's transport.
    pub scale: crate::device::PitchSet,
    /// The project's key changes (`SetKeyChanges`, #953); `None` for none.
    pub key_changes: Option<Box<crate::keymap::KeyMap>>,
    /// The project's time-signature changes (`SetSignatureChanges`, #990); `None` for none.
    pub signature_changes: Option<Box<crate::meter::SignatureTable>>,
    pub metronome: Metronome,
    pub master: Master,
    /// The master's timed gain, pan and mute ([`crate::mixer`], MX-1): set off the audio
    /// path with [`State::set_master_schedule`]; a `Reset` brings the new state's, none.
    pub(crate) master_schedule: Option<Box<crate::events::Schedule>>,
    /// Counts the replacements of `master_schedule`: the graph's master strip goes back to
    /// the faders when it changes.
    pub(crate) master_schedule_gen: u32,
    pub playback: Playback,
    pub selected: Option<TrackSlot>,
    pub tracks: Slots<Box<Track>>,
    /// The master's chain (#364): effects only, run in slot order over the sum of the tracks,
    /// before the master's fader ([`crate::graph`]). Addressed by [`TrackSlot::MASTER`].
    pub master_devices: Slots<Box<DeviceEntry>>,
    pub clips: Paged<Box<Clip>>,
    pub lanes: Paged<Box<Lane>>,
    pub sources: Slots<Box<Source>>,
}

impl State {
    /// The meter in force (#990): the transport's signature from tick 0 and the changes
    /// after it. No allocation.
    pub fn meter(&self) -> crate::time::Meter<'_> {
        match self.signature_changes.as_deref() {
            Some(table) => table.meter(self.transport.signature),
            None => crate::time::Meter::constant(self.transport.signature),
        }
    }

    /// Puts `schedule` on the master (its timed gain, pan and mute, [`crate::mixer`]) and
    /// returns the one it replaces, to be freed off the audio path. No message fills it:
    /// the master's automation is #378's; the tests set it.
    pub fn set_master_schedule(
        &mut self,
        schedule: Option<Box<crate::events::Schedule>>,
    ) -> Option<Box<crate::events::Schedule>> {
        self.master_schedule_gen = self.master_schedule_gen.wrapping_add(1);
        core::mem::replace(&mut self.master_schedule, schedule)
    }

    /// The master's schedule, if any.
    pub fn master_schedule(&self) -> Option<&crate::events::Schedule> {
        self.master_schedule.as_deref()
    }

    /// An empty state with the initial capacities, through fallible allocations.
    pub fn try_new() -> Result<Self, MsgError> {
        Ok(State {
            transport: TransportSettings::default(),
            scale: crate::device::PitchSet::EMPTY,
            key_changes: None,
            signature_changes: None,
            metronome: Metronome::default(),
            master: Master::default(),
            master_schedule: None,
            master_schedule_gen: 0,
            playback: Playback::default(),
            selected: None,
            tracks: Table::try_filled(initial::TRACKS)?,
            master_devices: Table::try_filled(initial::DEVICES_PER_TRACK)?,
            clips: Paged::try_new(initial::CLIP_PAGES)?,
            lanes: Paged::try_new(initial::LANE_PAGES)?,
            sources: Table::try_filled(initial::SOURCES)?,
        })
    }

    /// The track in `slot`, if it exists.
    pub fn track(&self, slot: TrackSlot) -> Option<&Track> {
        self.tracks.as_slice().get(slot.0 as usize)?.as_deref()
    }

    /// The track in `slot`, if it exists, to mutate it.
    pub fn track_mut(&mut self, slot: TrackSlot) -> Option<&mut Track> {
        self.tracks
            .as_mut_slice()
            .get_mut(slot.0 as usize)?
            .as_deref_mut()
    }

    /// The device row of track `track`, or of the master's chain for [`TrackSlot::MASTER`].
    pub fn chain(&self, track: TrackSlot) -> Option<&Slots<Box<DeviceEntry>>> {
        if track.is_master() {
            Some(&self.master_devices)
        } else {
            Some(&self.track(track)?.devices)
        }
    }

    /// [`State::chain`], to mutate it.
    pub fn chain_mut(&mut self, track: TrackSlot) -> Option<&mut Slots<Box<DeviceEntry>>> {
        if track.is_master() {
            Some(&mut self.master_devices)
        } else {
            Some(&mut self.track_mut(track)?.devices)
        }
    }

    /// The device in `device` of track `track` (or of the master), if it exists.
    pub fn device(&self, track: TrackSlot, device: DeviceSlot) -> Option<&DeviceEntry> {
        self.chain(track)?
            .as_slice()
            .get(device.0 as usize)?
            .as_deref()
    }

    /// The clip in `slot`, if it exists.
    pub fn clip(&self, slot: ClipSlot) -> Option<&Clip> {
        self.clips.get(slot.0).map(|c| &**c)
    }

    /// The lane in `slot`, if it exists.
    pub fn lane(&self, slot: LaneSlot) -> Option<&Lane> {
        self.lanes.get(slot.0).map(|l| &**l)
    }

    /// The source in `slot`, if it exists.
    pub fn source(&self, slot: SourceSlot) -> Option<&Source> {
        self.sources.as_slice().get(slot.0 as usize)?.as_deref()
    }
}

// ---------------------------------------------------------------- channel

/// Builds the two sides of the engine channel: the rt ring ([`limits::RT_RING_CAPACITY`]),
/// the garbage ring ([`limits::GARBAGE_RING_CAPACITY`]), the live queue
/// ([`limits::LIVE_QUEUE_CAPACITY`]), the overflow counter, the prepare side's queue
/// ([`limits::PENDING_QUEUE_CAPACITY`], reserved now) and the initial state. `setup` is
/// what devices are built for; `factories` resolves a `DeviceInsert`'s kind.
pub fn channel(setup: DeviceSetup, factories: Resolver) -> Result<(Preparer, Engine), MsgError> {
    channel_with(setup, factories, limits::RT_RING_CAPACITY)
}

/// [`channel`] with a smaller rt ring (and its garbage ring one slot larger), for tests of
/// the backpressure.
pub fn channel_with(
    setup: DeviceSetup,
    factories: Resolver,
    rt_capacity: usize,
) -> Result<(Preparer, Engine), MsgError> {
    let rt_capacity = rt_capacity.max(1);
    let (rt_tx, rt_rx) = RingBuffer::new(rt_capacity);
    let (gc_tx, gc_rx) = RingBuffer::new(rt_capacity + 1);
    let (live_tx, live_rx) = RingBuffer::new(limits::LIVE_QUEUE_CAPACITY);
    let (retired_tx, retired_rx) = RingBuffer::new(RETIRE_RING_CAPACITY);
    let overflow = Arc::new(LiveOverflow::new());
    let disk_stats = Arc::new(crate::audio_source::DiskStats::default());
    let (disk_tx, disk_rx) = crate::audio_source::request_queue();
    let mut pending = VecDeque::new();
    pending
        .try_reserve_exact(limits::PENDING_QUEUE_CAPACITY)
        .map_err(|_| MsgError::OutOfMemory {
            bytes: limits::PENDING_QUEUE_CAPACITY * size_of::<RtMsg>(),
        })?;
    let preparer = Preparer {
        epoch: 0,
        setup,
        factories,
        rt: rt_tx,
        garbage: gc_rx,
        retired: retired_rx,
        live: live_tx,
        overflow: Arc::clone(&overflow),
        pending,
        pending_capacity: limits::PENDING_QUEUE_CAPACITY,
        shadow: Shadow::try_new()?,
        notes: HashMap::new(),
        points: HashMap::new(),
        placements: HashMap::new(),
        rejected: 0,
        collected: 0,
        stopped_at: None,
        disk: crate::audio_source::Disk::new(Arc::clone(&disk_stats), disk_rx),
    };
    let graph = Graph::try_new(&setup, retired_tx)?;
    // TR-1 cuts a block of `frames` in at most `frames + 2` segments (at most `frames + 1`
    // wraps, then the rest of the block).
    let segments = Table::try_with_capacity(graph.max_frames().saturating_add(2))?;
    let engine = Engine {
        state: try_box(State::try_new()?)?,
        graph,
        segments,
        transport: Transport::new(rate_of(&setup)),
        clicker: Clicker::new(rate_of(&setup)),
        rt: rt_rx,
        garbage: gc_tx,
        live: live_rx,
        overflow,
        overflow_seen: 0,
        live_block: Table::try_with_capacity(limits::LIVE_QUEUE_CAPACITY)?,
        release_live: false,
        host_origin: 0,
        applied: 0,
        skipped: 0,
        leaked: 0,
        cut: None,
        limiter: Limiter::new(rate_of(&setup)),
        recorder: Recorder::try_new()?,
        disk_tx,
        disk_stats,
        #[cfg(feature = "testing")]
        poison: 0,
    };
    Ok((preparer, engine))
}

// ---------------------------------------------------------------- the prepare side

/// What the prepare side knows of a track it created.
#[derive(Debug)]
struct TrackShadow {
    /// The track's kind: the unit of its placements' spans ([`Placed`]).
    kind: TrackKind,
    /// One entry per slot of the track's device table: `None` when empty, otherwise the
    /// capacity of the device's MIDI output (0 for a device that writes no notes), from
    /// which a MIDI effect inserted after it is sized.
    devices: Vec<Option<DeviceShadow>>,
    scenes_capacity: usize,
    /// The slots a device with a latency line was removed from and nothing took since
    /// (#800): a device moved into one may find the leaving device holding the slot's timing
    /// (#761), so `prepare` builds it again too and `apply` picks one or the other. At most
    /// [`VACATED_ROOM`], reserved at creation (no allocation after).
    vacated: Vec<u16>,
}

/// The vacated slots a chain's shadow remembers (#800): as many as its outgoing list holds.
const VACATED_ROOM: usize = crate::graph::OUTGOING_ROOM;

/// What the prepare side keeps of a device to build it again at another sample rate (#236):
/// its kind, the parameter values it was given (by its insert, then by `ParamSet`; only the
/// ids its descriptor declares, each once, in the order first given), whether it is enabled,
/// and the capacity of its MIDI output.
#[derive(Clone, Debug)]
struct DeviceShadow {
    midi_out: usize,
    kind: DeviceKind,
    descriptor: &'static DeviceDescriptor,
    params: Vec<(ParamId, f32)>,
    enabled: bool,
    /// Whether `prepare` wrapped it with a latency line (#749).
    lined: bool,
    /// The track its detection listens to (#952), `None` for its own: a device built again
    /// keeps it.
    key: Option<TrackSlot>,
}

impl DeviceShadow {
    /// Sets a parameter's value: in place, or in the room the insert reserved for every
    /// declared id (no allocation). An id the device does not declare changes nothing.
    fn set(&mut self, id: ParamId, value: f32) {
        let Some(value) = self.descriptor.param(id).and_then(|p| p.sanitize(value)) else {
            return;
        };
        if let Some(entry) = self.params.iter_mut().find(|(i, _)| *i == id) {
            entry.1 = value;
        } else if self.params.len() < self.params.capacity() {
            self.params.push((id, value));
        }
    }
}

impl TrackShadow {
    fn try_new(kind: TrackKind) -> Result<Self, MsgError> {
        let mut vacated = Vec::new();
        vacated
            .try_reserve_exact(VACATED_ROOM)
            .map_err(|_| oom::<u16>(VACATED_ROOM))?;
        Ok(TrackShadow {
            kind,
            devices: try_vec(initial::DEVICES_PER_TRACK, None)?,
            scenes_capacity: initial::SCENES_PER_TRACK,
            vacated,
        })
    }
}

/// The runtime tables as the audio side will hold them once everything sent is applied.
#[derive(Debug)]
struct Shadow {
    /// One entry per slot of the track table.
    tracks: Vec<Option<TrackShadow>>,
    /// The master's chain (#364): its device row only (`scenes_capacity` is not used).
    master: TrackShadow,
    clips: PagedShadow,
    lanes: PagedShadow,
    sources: usize,
}

/// What the prepare side knows of a paged table: which pages it allocated, one flag per
/// page of the directory.
#[derive(Debug)]
struct PagedShadow {
    pages: Vec<bool>,
}

impl PagedShadow {
    fn try_new(pages: usize) -> Result<Self, MsgError> {
        Ok(PagedShadow {
            pages: try_vec(pages, false)?,
        })
    }

    /// The growth a put in `slot` needs, built (fallibly) but not committed; `limit` is the
    /// table's safety limit in slots.
    fn growth<T>(&self, slot: u32, limit: u32) -> Result<Option<Box<PagedGrowth<T>>>, MsgError> {
        let page = slot as usize / PAGE_SLOTS;
        let pages_limit = (limit as usize).div_ceil(PAGE_SLOTS);
        let directory = grow_for::<Page<T>>(self.pages.len(), page, pages_limit as u32)?;
        let needs_page = !self.pages.get(page).copied().unwrap_or(false);
        if directory.is_none() && !needs_page {
            return Ok(None);
        }
        let page = if needs_page {
            Some(Table::try_filled(PAGE_SLOTS)?)
        } else {
            None
        };
        Ok(Some(try_box(PagedGrowth { directory, page })?))
    }

    /// Whether the page of `slot` was sent (a value may be there).
    fn has_page(&self, slot: u32) -> bool {
        self.pages
            .get(slot as usize / PAGE_SLOTS)
            .copied()
            .unwrap_or(false)
    }

    /// Reserves the flags of a growth (fallible, nothing changes).
    fn reserve<T>(&mut self, growth: &Option<Box<PagedGrowth<T>>>) -> Result<(), MsgError> {
        if let Some(directory) = growth.as_ref().and_then(|g| g.directory.as_ref()) {
            let more = directory.capacity().saturating_sub(self.pages.len());
            self.pages
                .try_reserve_exact(more)
                .map_err(|_| oom::<bool>(more))?;
        }
        Ok(())
    }

    /// Commits a growth whose flags were reserved: no allocation.
    fn commit<T>(&mut self, slot: u32, growth: &Option<Box<PagedGrowth<T>>>) {
        let Some(growth) = growth else { return };
        if let Some(directory) = &growth.directory {
            self.pages.resize(directory.capacity(), false);
        }
        if growth.page.is_some()
            && let Some(flag) = self.pages.get_mut(slot as usize / PAGE_SLOTS)
        {
            *flag = true;
        }
    }
}

impl Shadow {
    fn try_new() -> Result<Self, MsgError> {
        let mut tracks = Vec::new();
        tracks
            .try_reserve_exact(initial::TRACKS)
            .map_err(|_| oom::<Option<TrackShadow>>(initial::TRACKS))?;
        tracks.resize_with(initial::TRACKS, || None);
        Ok(Shadow {
            tracks,
            master: TrackShadow::try_new(TrackKind::Midi)?,
            clips: PagedShadow::try_new(initial::CLIP_PAGES)?,
            lanes: PagedShadow::try_new(initial::LANE_PAGES)?,
            sources: initial::SOURCES,
        })
    }

    fn track(&self, slot: TrackSlot) -> Option<&TrackShadow> {
        self.tracks.get(slot.0 as usize)?.as_ref()
    }

    /// The shadow of the device row of a track, or of the master's chain.
    fn chain(&self, track: TrackSlot) -> Option<&TrackShadow> {
        if track.is_master() {
            Some(&self.master)
        } else {
            self.track(track)
        }
    }

    fn chain_mut(&mut self, track: TrackSlot) -> Option<&mut TrackShadow> {
        if track.is_master() {
            Some(&mut self.master)
        } else {
            self.tracks.get_mut(track.0 as usize)?.as_mut()
        }
    }

    fn has_device(&self, track: TrackSlot, device: DeviceSlot) -> bool {
        self.chain(track)
            .and_then(|t| t.devices.get(device.0 as usize))
            .is_some_and(Option::is_some)
    }
}

/// A chunked upload being staged (module doc of `crate::msg`, chunked uploads).
#[derive(Debug)]
struct Stage<T> {
    total: u32,
    items: Vec<T>,
}

/// The prepare side of the channel (module doc). Off the audio path: it may allocate,
/// always fallibly.
pub struct Preparer {
    epoch: u16,
    setup: DeviceSetup,
    factories: Resolver,
    rt: Producer<RtMsg>,
    garbage: Consumer<Garbage>,
    retired: Consumer<Retired>,
    live: Producer<LiveEvent>,
    overflow: Arc<LiveOverflow>,
    pending: VecDeque<RtMsg>,
    pending_capacity: usize,
    shadow: Shadow,
    notes: HashMap<u32, Stage<Note>>,
    points: HashMap<u32, Stage<AutomationPoint>>,
    placements: HashMap<u32, Stage<Placed>>,
    rejected: u32,
    collected: u64,
    stopped_at: Option<usize>,
    /// The disk planner (AU-3, [`crate::audio_source::Disk`]).
    disk: crate::audio_source::Disk,
}

impl core::fmt::Debug for Preparer {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.debug_struct("Preparer")
            .field("epoch", &self.epoch)
            .field("pending", &self.pending.len())
            .field("rejected", &self.rejected)
            .finish_non_exhaustive()
    }
}

/// The allocation error of `n` items of `T`.
fn oom<T>(n: usize) -> MsgError {
    MsgError::OutOfMemory {
        bytes: n.saturating_mul(size_of::<T>()),
    }
}

fn try_vec<T: Clone>(n: usize, value: T) -> Result<Vec<T>, MsgError> {
    let mut v = Vec::new();
    v.try_reserve_exact(n).map_err(|_| oom::<T>(n))?;
    v.resize(n, value);
    Ok(v)
}

/// The capacity a slot array grows to so that `slot` fits: doubled until it does, never
/// above `limit` (the project keeps every slot below it).
fn grown_capacity(current: usize, slot: usize, limit: usize) -> usize {
    let mut capacity = current.max(1);
    while capacity <= slot {
        capacity = capacity.saturating_mul(2);
    }
    capacity.min(limit.max(slot + 1))
}

/// The next slot array when `slot` is beyond `current`, else `None`.
fn grow_for<T>(current: usize, slot: usize, limit: u32) -> Result<Option<Slots<T>>, MsgError> {
    if slot < current {
        return Ok(None);
    }
    Ok(Some(Table::try_filled(grown_capacity(
        current,
        slot,
        limit as usize,
    ))?))
}

impl Preparer {
    /// The epoch of the engine generation this side accepts.
    pub fn epoch(&self) -> u16 {
        self.epoch
    }

    /// Messages refused so far (unknown tags, stale epochs, bad payloads, limits, unknown
    /// devices, missing targets, bad chunks): `Feedback::rejected`.
    pub fn rejected(&self) -> u32 {
        self.rejected
    }

    /// The track slots this side has prepared (added and not removed since the last
    /// `Reset`), lowest first: what a host that holds no project addresses to release every
    /// note (the helper at the end of a page's session, BO-1).
    pub fn track_slots(&self) -> impl Iterator<Item = TrackSlot> + '_ {
        self.shadow
            .tracks
            .iter()
            .enumerate()
            .filter(|(_, track)| track.is_some())
            .map(|(slot, _)| TrackSlot(slot as u32))
    }

    /// Rt messages parked because the ring was full.
    pub fn pending(&self) -> usize {
        self.pending.len()
    }

    /// Garbage items dropped so far.
    pub fn collected(&self) -> u64 {
        self.collected
    }

    /// The live overflow counter this side increments (shared with the audio side).
    pub fn overflow(&self) -> &LiveOverflow {
        &self.overflow
    }

    /// Decodes and handles a stream of messages (the binary format of `crate::msg`).
    /// Unknown tags, stale epochs and rejected messages are skipped and counted; a corrupt
    /// stream, a refused allocation or a stalled engine stops it and is returned. The
    /// messages before the one that stopped it were handled; [`Preparer::stopped_at`] gives
    /// the offset of that message, from which the stream can be sent again once the cause
    /// is gone (a refused message left nothing behind), or the project resyncs with a
    /// `Reset`.
    pub fn submit(&mut self, stream: &[u8]) -> Result<(), MsgError> {
        let mut at = 0usize;
        self.stopped_at = None;
        while at < stream.len() {
            let bytes = &stream[at..];
            match Header::decode(bytes, self.epoch) {
                Ok(header) => {
                    let end = HEADER_BYTES + header.len as usize;
                    let outcome = ControlMsg::decode(&header, &bytes[HEADER_BYTES..end])
                        .and_then(|msg| self.handle(msg));
                    if let Err(error) = outcome {
                        if error.stops_the_stream() {
                            self.stopped_at = Some(at);
                            return Err(error);
                        }
                        self.rejected = self.rejected.saturating_add(1);
                    }
                    at = at.saturating_add(Header::frame_len(header.len));
                }
                Err(MsgError::UnknownTag { skip, .. }) => {
                    self.rejected = self.rejected.saturating_add(1);
                    at = at.saturating_add(skip);
                }
                Err(MsgError::StaleEpoch { .. }) => {
                    // The header is whole (the epoch is checked after the length), so its
                    // length says where the next message starts.
                    let len = u32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]);
                    self.rejected = self.rejected.saturating_add(1);
                    at = at.saturating_add(Header::frame_len(len));
                }
                Err(error) => {
                    self.stopped_at = Some(at);
                    return Err(error);
                }
            }
        }
        Ok(())
    }

    /// The byte offset, in the stream of the last [`Preparer::submit`], of the message that
    /// stopped it; `None` when the whole stream was handled.
    pub fn stopped_at(&self) -> Option<usize> {
        self.stopped_at
    }

    /// Handles one decoded message: a live note goes to the live queue (on overflow it is
    /// dropped and counted, [`LiveOverflow`]); anything else is prepared and sent. A
    /// rejection is returned to the caller (`submit` counts it).
    pub fn handle(&mut self, msg: ControlMsg) -> Result<(), MsgError> {
        msg.check_limits()?;
        if let Some(event) = live_event(&msg) {
            if self.live.push(event).is_err() {
                self.overflow.record();
            }
            return Ok(());
        }
        self.flush();
        if self.pending.len() >= self.pending_capacity {
            return Err(MsgError::EngineBusy);
        }
        if let Some(rt) = self.prepare(msg)? {
            self.send(rt);
        }
        Ok(())
    }

    /// Pushes what waited in the queue, in order, as far as the ring has room; drains the
    /// garbage ring before every push (the invariant of `crate::msg`).
    pub fn flush(&mut self) {
        self.collect();
        while let Some(msg) = self.pending.pop_front() {
            self.collect();
            if let Err(PushError::Full(refused)) = self.rt.push(msg) {
                self.pending.push_front(refused);
                break;
            }
        }
    }

    /// Drops what the audio side sent back (the garbage, and the tracks and devices that
    /// finished fading out); returns how many items.
    pub fn collect(&mut self) -> usize {
        let mut n = 0;
        while let Ok(garbage) = self.garbage.pop() {
            drop(garbage);
            n += 1;
        }
        while let Ok(retired) = self.retired.pop() {
            drop(retired);
            n += 1;
        }
        self.collected += n as u64;
        n
    }

    /// The disk planner's poll at `now_ms` (AU-3): what waited is pushed, the planner plans,
    /// its messages are sent as far as the queue allows ([`Disk::next_message`]), and its new
    /// read jobs are returned.
    ///
    /// [`Disk::next_message`]: crate::audio_source::Disk::next_message
    pub fn disk_poll(&mut self, now_ms: u64) -> &[crate::audio_source::Job] {
        self.flush();
        self.disk.poll(now_ms);
        self.send_disk();
        self.disk.jobs()
    }

    /// A read job's bytes.
    pub fn disk_done(&mut self, id: u32, bytes: &[u8], file_len: u64) {
        self.disk.done(id, bytes, file_len);
        self.send_disk();
    }

    /// A read job failed.
    pub fn disk_failed(&mut self, id: u32, why: crate::audio_source::Failure) {
        self.disk.failed(id, why);
        self.send_disk();
    }

    /// The disk planner.
    pub fn disk(&self) -> &crate::audio_source::Disk {
        &self.disk
    }

    /// The disk planner, to set its budget.
    pub fn disk_mut(&mut self) -> &mut crate::audio_source::Disk {
        &mut self.disk
    }

    fn send_disk(&mut self) {
        while self.pending.len() < self.pending_capacity {
            let Some(msg) = self.disk.next_message(self.pending.len()) else {
                break;
            };
            self.send(msg);
        }
    }

    /// Sends a prepared message: on the ring when nothing waits and it has room, else at
    /// the end of the queue (whose room `handle` checked: no allocation here).
    fn send(&mut self, msg: RtMsg) {
        if self.pending.is_empty() {
            self.collect();
            if let Err(PushError::Full(refused)) = self.rt.push(msg) {
                self.pending.push_back(refused);
            }
        } else {
            self.pending.push_back(msg);
        }
    }

    /// `Engine::prepare` of the spec: turns a control message into at most one rt message,
    /// off the audio path. It allocates what the audio side will need (tables, devices,
    /// grown slot arrays), fallibly, and commits its shadow and staging only once every
    /// allocation succeeded. `Ok(None)`: nothing reaches the audio side (a chunk staged, a
    /// live note, which [`Preparer::handle`] routes instead).
    pub fn prepare(&mut self, msg: ControlMsg) -> Result<Option<RtMsg>, MsgError> {
        let rt = match msg {
            ControlMsg::Reset { epoch } => {
                let state = try_box(State::try_new()?)?;
                let shadow = Shadow::try_new()?;
                self.epoch = epoch;
                self.shadow = shadow;
                self.notes.clear();
                self.points.clear();
                self.placements.clear();
                self.disk.reset();
                RtMsg::Reset(state)
            }
            ControlMsg::SetTransport {
                tempo,
                signature,
                launch_quantize,
            } => RtMsg::SetTransport {
                tempo,
                signature,
                launch_quantize,
            },
            ControlMsg::SetMetronome {
                enabled,
                volume,
                count_in_bars,
            } => RtMsg::SetMetronome {
                enabled,
                volume,
                count_in_bars,
            },
            ControlMsg::SetMaster { gain, pan, mute } => RtMsg::SetMaster { gain, pan, mute },
            ControlMsg::SetScale { pitch_classes } => {
                RtMsg::SetScale(crate::device::PitchSet::from_bits(pitch_classes))
            }
            ControlMsg::SetKeyChanges { changes } => {
                let ticks: Vec<(i64, u16)> = changes.iter().map(|(t, b)| (t.0, *b)).collect();
                let tag = Tag::SetKeyChanges as u16;
                let map = crate::keymap::KeyMap::new(&ticks).ok_or(MsgError::BadPayload { tag })?;
                RtMsg::SetKeyChanges(if map.is_empty() {
                    None
                } else {
                    Some(try_box(map)?)
                })
            }
            ControlMsg::SetSignatureChanges { changes } => {
                let tag = Tag::SetSignatureChanges as u16;
                let table = crate::meter::SignatureTable::new(&changes)
                    .ok_or(MsgError::BadPayload { tag })?;
                RtMsg::SetSignatureChanges(if table.is_empty() {
                    None
                } else {
                    Some(try_box(table)?)
                })
            }
            ControlMsg::TrackCreate { track, kind } => self.prepare_track(track, kind)?,
            ControlMsg::TrackRemove { track } => {
                self.existing_track(track)?;
                self.shadow.tracks[track.0 as usize] = None;
                self.placements.remove(&track.0);
                self.disk.track_removed(track);
                RtMsg::TrackRemove(track)
            }
            ControlMsg::TrackSetMix {
                track,
                gain,
                pan,
                mute,
            } => {
                self.existing_track(track)?;
                RtMsg::TrackSetMix {
                    track,
                    gain,
                    pan,
                    mute,
                }
            }
            ControlMsg::HoldMix { track, gain, pan } => {
                if !track.is_master() {
                    self.existing_track(track)?;
                }
                RtMsg::HoldMix { track, gain, pan }
            }
            ControlMsg::TrackSetSolo { track, solo } => {
                self.existing_track(track)?;
                RtMsg::TrackSetSolo { track, solo }
            }
            ControlMsg::TrackArm { track, armed } => {
                self.existing_track(track)?;
                RtMsg::TrackArm { track, armed }
            }
            ControlMsg::TrackSetMonitor { track, monitor } => {
                self.existing_track(track)?;
                RtMsg::TrackSetMonitor { track, monitor }
            }
            ControlMsg::SelectTrack { track } => {
                if let Some(t) = track {
                    self.existing_track(t)?;
                }
                RtMsg::SelectTrack { track }
            }
            ControlMsg::DeviceInsert {
                track,
                device,
                kind,
                state,
            } => self.prepare_device(track, device, kind, &state)?,
            ControlMsg::DeviceRemove { track, device } => {
                self.existing_device(track, device)?;
                self.remove_device(track, device);
                RtMsg::DeviceRemove { track, device }
            }
            ControlMsg::DeviceMove { track, from, to } => {
                match self.prepare_move(track, from, to)? {
                    Some(rt) => rt,
                    None => return Ok(None),
                }
            }
            ControlMsg::DeviceSetEnabled {
                track,
                device,
                enabled,
            } => {
                self.existing_device(track, device)?;
                if let Some(kept) = self.device_shadow(track, device) {
                    kept.enabled = enabled;
                }
                RtMsg::DeviceSetEnabled {
                    track,
                    device,
                    enabled,
                }
            }
            ControlMsg::DeviceSidechain {
                track,
                device,
                source,
            } => {
                self.existing_device(track, device)?;
                let bad = MsgError::BadPayload {
                    tag: Tag::DeviceSidechain as u16,
                };
                let kept = self.device_shadow(track, device).ok_or(bad)?;
                // A track's device that declares it (#952); the master's chain is refused by
                // the message's own check (its slot is past the tracks).
                if track.is_master()
                    || !kept.descriptor.sidechain
                    || source.is_some_and(|s| s.0 >= limits::MAX_TRACKS)
                {
                    return Err(bad);
                }
                let key = source.filter(|s| *s != track);
                kept.key = key;
                RtMsg::DeviceSidechain { track, device, key }
            }
            ControlMsg::ParamSet {
                track,
                device,
                param,
                value,
            } => {
                self.existing_device(track, device)?;
                if let Some(kept) = self.device_shadow(track, device) {
                    kept.set(param, value);
                }
                RtMsg::ParamSet {
                    track,
                    device,
                    param,
                    value,
                }
            }
            ControlMsg::ClipNotesUpload {
                clip,
                length,
                looping,
                first,
                total,
                notes,
            } => {
                if !completes(&self.notes, clip.0, first, total, notes.len()) {
                    stage(
                        &mut self.notes,
                        clip.0,
                        first,
                        total,
                        notes,
                        &mut self.rejected,
                    )?;
                    return Ok(None);
                }
                // The last chunk: everything allocated before it is staged, so that a
                // refusal leaves the staging as it was.
                // The table is allocated now and filled once the notes are staged.
                let table = ClipNotes::try_with_capacity(total as usize)?;
                let (mut value, growth) = self.prepare_clip(
                    clip,
                    Clip {
                        length,
                        looping,
                        on_track: None,
                        content: ClipContent::Notes(ClipNotes::default()),
                    },
                )?;
                let staged = stage(
                    &mut self.notes,
                    clip.0,
                    first,
                    total,
                    notes,
                    &mut self.rejected,
                )?;
                let Some(notes) = staged else {
                    return Ok(None);
                };
                let mut table = table;
                table.fill(&notes);
                value.content = ClipContent::Notes(table);
                // A slot that held an audio clip: the disk planner no longer preloads it.
                self.disk.clip_removed(clip.0);
                self.finish_clip(clip, value, growth)
            }
            ControlMsg::ClipRemove { clip } => {
                self.notes.remove(&clip.0);
                self.disk.clip_removed(clip.0);
                if !self.shadow.clips.has_page(clip.0) {
                    // Never put (an upload rejected or not finished): nothing to remove.
                    return Ok(None);
                }
                RtMsg::ClipRemove(clip)
            }
            ControlMsg::AudioSourceDeclare {
                source,
                sample_rate,
                channels,
                frames,
                media,
            } => {
                let value = try_box(Source {
                    sample_rate,
                    channels,
                    frames,
                    segments: Default::default(),
                })?;
                let grown = grow_for(
                    self.shadow.sources,
                    source.0 as usize,
                    limits::MAX_AUDIO_SOURCES,
                )?;
                self.disk
                    .declare(source, sample_rate, channels, frames.0, media)?;
                if let Some(g) = &grown {
                    self.shadow.sources = g.capacity();
                }
                RtMsg::SourcePut(Put {
                    slot: source.0,
                    value,
                    grown,
                })
            }
            ControlMsg::AudioSourceRelease { source } => {
                if source.0 as usize >= self.shadow.sources {
                    return Ok(None);
                }
                self.disk.release(source);
                RtMsg::SourceRemove(source)
            }
            ControlMsg::ClipAudioSet {
                clip,
                source,
                start,
                length,
                gain,
                looping,
            } => {
                let (value, growth) = self.prepare_clip(
                    clip,
                    Clip {
                        length: Tick::ZERO,
                        looping: None,
                        on_track: None,
                        content: ClipContent::Audio(try_box(AudioClip {
                            source,
                            start,
                            length,
                            gain,
                            looping,
                        })?),
                    },
                )?;
                self.notes.remove(&clip.0);
                self.disk.clip_set(
                    clip.0,
                    source,
                    start.0,
                    length.0,
                    looping.map(|(s, e)| (s.0, e.0)),
                );
                self.finish_clip(clip, value, growth)
            }
            ControlMsg::TrackPlacementsUpload {
                track,
                first,
                total,
                placements,
            } => {
                let kind = self.existing_track(track)?.kind;
                // The runtime table's form of each placement, in the track's unit (#1237).
                let staged = stage(
                    &mut self.placements,
                    track.0,
                    first,
                    total,
                    placements.iter().map(|p| Placed::of(p, kind)),
                    &mut self.rejected,
                )?;
                let Some(mut placements) = staged else {
                    return Ok(None);
                };
                // Sorted and sane for the arrangement player; in place, no allocation.
                arrangement::prepare_table(&mut placements);
                RtMsg::PlacementsSet {
                    track,
                    placements: Table::from_vec(placements),
                }
            }
            ControlMsg::AutomationLaneUpload {
                lane,
                track,
                target,
                first,
                total,
                points,
            } => {
                // The master's row (#378) is not a track of the table.
                if !track.is_master() {
                    self.existing_track(track)?;
                }
                if !completes(&self.points, lane.0, first, total, points.len()) {
                    stage(
                        &mut self.points,
                        lane.0,
                        first,
                        total,
                        points,
                        &mut self.rejected,
                    )?;
                    return Ok(None);
                }
                // The last chunk: allocate the box and the grown table before staging it,
                // so that a refusal leaves the staging as it was.
                let growth = self.shadow.lanes.growth(lane.0, limits::MAX_LANES)?;
                self.shadow.lanes.reserve(&growth)?;
                let mut value = try_box(Lane {
                    track,
                    target,
                    points: Table::from_vec(Vec::new()),
                    run: crate::automation::LaneRun::default(),
                })?;
                let staged = stage(
                    &mut self.points,
                    lane.0,
                    first,
                    total,
                    points,
                    &mut self.rejected,
                )?;
                let Some(mut points) = staged else {
                    return Ok(None);
                };
                sanitize_points(&mut points);
                value.points = Table::from_vec(points);
                self.shadow.lanes.commit(lane.0, &growth);
                RtMsg::LanePut(PagedPut {
                    slot: lane.0,
                    value,
                    growth,
                })
            }
            ControlMsg::AutomationLaneRemove { lane } => {
                self.points.remove(&lane.0);
                if !self.shadow.lanes.has_page(lane.0) {
                    return Ok(None);
                }
                RtMsg::LaneRemove(lane)
            }
            ControlMsg::SceneSetSlot { track, scene, clip } => {
                let capacity = self.existing_track(track)?.scenes_capacity;
                let grown = grow_for(capacity, scene.0 as usize, limits::MAX_SCENES)?;
                if let (Some(g), Some(Some(t))) =
                    (&grown, self.shadow.tracks.get_mut(track.0 as usize))
                {
                    t.scenes_capacity = g.capacity();
                }
                RtMsg::SceneSet {
                    track,
                    scene,
                    clip,
                    grown,
                }
            }
            ControlMsg::LaunchClip { track, scene } => {
                self.existing_track(track)?;
                RtMsg::Launch(LaunchMsg::Clip { track, scene })
            }
            ControlMsg::LaunchScene { scene } => RtMsg::Launch(LaunchMsg::Scene { scene }),
            ControlMsg::StopTrack { track } => {
                self.existing_track(track)?;
                RtMsg::Launch(LaunchMsg::StopTrack { track })
            }
            ControlMsg::StopAll => RtMsg::Launch(LaunchMsg::StopAll),
            ControlMsg::BackToArrangement => RtMsg::Launch(LaunchMsg::BackToArrangement),
            ControlMsg::BackTrackToArrangement { track } => {
                self.existing_track(track)?;
                RtMsg::Launch(LaunchMsg::BackTrackToArrangement { track })
            }
            ControlMsg::Play { from } => RtMsg::Transport(TransportMsg::Play { from }),
            ControlMsg::Stop => RtMsg::Transport(TransportMsg::Stop),
            ControlMsg::AllSoundOff => RtMsg::AllSoundOff,
            ControlMsg::Seek { tick } => RtMsg::Transport(TransportMsg::Seek { tick }),
            ControlMsg::SetLoop { region } => RtMsg::Transport(TransportMsg::SetLoop { region }),
            ControlMsg::SetRecording {
                recording,
                shift_us,
            } => RtMsg::Transport(TransportMsg::SetRecording {
                recording,
                shift_us,
            }),
            ControlMsg::NoteOn { .. }
            | ControlMsg::NoteOff { .. }
            | ControlMsg::AllNotesOff { .. } => {
                return Ok(None);
            }
        };
        Ok(Some(rt))
    }

    fn existing_track(&self, track: TrackSlot) -> Result<&TrackShadow, MsgError> {
        self.shadow.track(track).ok_or(MsgError::NoSuchTarget)
    }

    fn existing_device(&self, track: TrackSlot, device: DeviceSlot) -> Result<(), MsgError> {
        if self.shadow.has_device(track, device) {
            Ok(())
        } else {
            Err(MsgError::NoSuchTarget)
        }
    }

    /// What the prepare side keeps of a device (#236).
    fn device_shadow(&mut self, track: TrackSlot, device: DeviceSlot) -> Option<&mut DeviceShadow> {
        self.shadow
            .chain_mut(track)?
            .devices
            .get_mut(device.0 as usize)?
            .as_mut()
    }

    fn remove_device(&mut self, track: TrackSlot, device: DeviceSlot) {
        if let Some(t) = self.shadow.chain_mut(track)
            && let Some(flag) = t.devices.get_mut(device.0 as usize)
        {
            let lined = flag.as_ref().is_some_and(|d| d.lined);
            *flag = None;
            if lined && !t.vacated.contains(&device.0) && t.vacated.len() < VACATED_ROOM {
                t.vacated.push(device.0);
            }
        }
    }

    fn prepare_track(&mut self, track: TrackSlot, kind: TrackKind) -> Result<RtMsg, MsgError> {
        let slot = track.0 as usize;
        let mut value = try_box(Track {
            kind,
            gain: 1.0,
            pan: 0.0,
            mute: false,
            solo: false,
            armed: false,
            monitor: false,
            devices: Table::try_filled(initial::DEVICES_PER_TRACK)?,
            scenes: Table::try_filled(initial::SCENES_PER_TRACK)?,
            placements: Table::from_vec(Vec::new()),
            launch: None,
            back: false,
            graph: TrackGraph::new(),
            player: ClipPlayer::default(),
            instance: 0,
            ports: Default::default(),
            audio: Default::default(),
        })?;
        let shadow = TrackShadow::try_new(kind)?;
        let grown = grow_for(self.shadow.tracks.len(), slot, limits::MAX_TRACKS)?;
        if let Some(g) = &grown {
            let more = g.capacity() - self.shadow.tracks.len();
            self.shadow
                .tracks
                .try_reserve_exact(more)
                .map_err(|_| oom::<Option<TrackShadow>>(more))?;
            self.shadow.tracks.resize_with(g.capacity(), || None);
        }
        // Commit: nothing below allocates or fails.
        value.instance = self.disk.track_created(track);
        self.shadow.tracks[slot] = Some(shadow);
        // A new track starts with an empty arrangement: a staging for an old one is void.
        self.placements.remove(&track.0);
        Ok(RtMsg::TrackPut(Put {
            slot: track.0,
            value,
            grown,
        }))
    }

    fn prepare_device(
        &mut self,
        track: TrackSlot,
        device: DeviceSlot,
        kind: DeviceKind,
        state: &[u8],
    ) -> Result<RtMsg, MsgError> {
        let shadow = self.shadow.chain(track).ok_or(MsgError::NoSuchTarget)?;
        let capacity = shadow.devices.len();
        // A MIDI effect receives at most what the track gives a sub-block, or what the
        // largest MIDI effect before it writes (MO-4: chained outputs never fill). One
        // inserted before it moves it to the next slot (the project's slot band, #219), where it
        // is built again and sized from the new one.
        let input_events = shadow
            .devices
            .iter()
            .take(device.0 as usize)
            .flatten()
            .map(|d| d.midi_out)
            .fold(TRACK_INPUT_EVENTS, usize::max);
        // The chain shares one budget of MIDI output (#219): what the MIDI effects before it
        // took is not this one's.
        let used = shadow
            .devices
            .iter()
            .take(device.0 as usize)
            .flatten()
            .map(|d| d.midi_out)
            .sum();
        let (mut value, descriptor) = self.build_device(
            &self.setup,
            track,
            kind,
            input_events,
            midi_room(used),
            state_pairs(state),
        )?;
        let midi_out = value.events_out.as_ref().map_or(0, EventBuffer::capacity);
        // What a rebuild needs (#236): every declared id has room, so a later `ParamSet`
        // never allocates.
        let mut params = Vec::new();
        params
            .try_reserve_exact(descriptor.params.len())
            .map_err(|_| oom::<(ParamId, f32)>(descriptor.params.len()))?;
        let lined = value.device.bypass().is_some();
        let mut kept = DeviceShadow {
            midi_out,
            kind,
            descriptor,
            params,
            enabled: true,
            lined,
            key: None,
        };
        for (id, v) in state_pairs(state) {
            kept.set(id, v);
        }
        let slot = device.0 as usize;
        let grown = grow_for(capacity, slot, limits::MAX_DEVICES_PER_TRACK)?;
        let mut flags = None;
        if let Some(g) = &grown {
            flags = Some(try_vec(g.capacity(), None)?);
        }
        // Commit.
        if let Some(t) = self.shadow.chain_mut(track) {
            if let Some(mut flags) = flags {
                for (to, from) in flags.iter_mut().zip(t.devices.iter_mut()) {
                    *to = from.take();
                }
                t.devices = flags;
            }
            if let Some(flag) = t.devices.get_mut(slot) {
                *flag = Some(kept);
            }
            t.vacated.retain(|v| usize::from(*v) != slot);
        }
        Ok(RtMsg::DevicePut {
            track,
            put: Put {
                slot: device.0.into(),
                value,
                grown,
            },
        })
    }

    /// What a `DeviceMove` needs (#800): `from` holds an audio effect (a MIDI effect's output
    /// is sized from its place, #219; an instrument plays first after the MIDI effects), `to`
    /// is free, and the row is grown when `to` is
    /// beyond it (allocated fallibly before anything changes). Commits the move of the shadow.
    /// `None` when `from` is `to`: nothing to move.
    fn prepare_move(
        &mut self,
        track: TrackSlot,
        from: DeviceSlot,
        to: DeviceSlot,
    ) -> Result<Option<RtMsg>, MsgError> {
        self.existing_device(track, from)?;
        let shadow = self.shadow.chain(track).ok_or(MsgError::NoSuchTarget)?;
        let midi = |slot: DeviceSlot| {
            shadow
                .devices
                .get(slot.0 as usize)
                .and_then(Option::as_ref)
                .is_some_and(|d| d.descriptor.role == DeviceRole::MidiEffect)
        };
        if from == to {
            return Ok(None);
        }
        // A MIDI effect is sized from its place; a move goes to a free slot.
        let taken = shadow
            .devices
            .get(to.0 as usize)
            .is_some_and(Option::is_some);
        // An instrument never moves: it plays after the MIDI effects, first of its band.
        let instrument = shadow
            .devices
            .get(from.0 as usize)
            .and_then(Option::as_ref)
            .is_some_and(|d| d.descriptor.role == DeviceRole::Instrument);
        if midi(from) || instrument || taken {
            return Err(MsgError::BadPayload {
                tag: Tag::DeviceMove as u16,
            });
        }
        let capacity = shadow.devices.len();
        let grown = grow_for(capacity, to.0 as usize, limits::MAX_DEVICES_PER_TRACK)?;
        let mut flags = None;
        if let Some(g) = &grown {
            flags = Some(try_vec(g.capacity(), None)?);
        }
        // Into the slot a device with a line left (#761): the same device built again, for
        // `apply` to put there instead when the leaving one still holds the slot's timing. A
        // device without a line moving toward the head needs none (#838): it was behind the
        // one that holds the slot, and moves there behind it, its line giving it the slot's
        // old timing until the slot switches. One moving toward the tail was in front of it.
        let mut spare = None;
        // When `apply` takes the spare, the moved instance leaves `from`, and one with a line
        // then holds `from` in turn: a move into `from` needs its own spare.
        let mut vacates = false;
        if !track.is_master()
            && shadow.vacated.contains(&to.0)
            && let Some(kept) = shadow.devices.get(from.0 as usize).and_then(Option::as_ref)
            && (kept.lined || from.0 < to.0)
        {
            let (mut value, _) = self.build_device(
                &self.setup,
                track,
                kept.kind,
                TRACK_INPUT_EVENTS,
                midi_room(0),
                kept.params.iter().copied(),
            )?;
            value.enabled = kept.enabled;
            value.device.set_sidechain(kept.key);
            vacates = kept.lined;
            spare = Some(value);
        }
        // Commit.
        if let Some(t) = self.shadow.chain_mut(track) {
            if let Some(mut flags) = flags {
                for (to, from) in flags.iter_mut().zip(t.devices.iter_mut()) {
                    *to = from.take();
                }
                t.devices = flags;
            }
            t.devices.swap(from.0 as usize, to.0 as usize);
            t.vacated.retain(|v| *v != to.0);
            if vacates && !t.vacated.contains(&from.0) && t.vacated.len() < VACATED_ROOM {
                t.vacated.push(from.0);
            }
        }
        Ok(Some(RtMsg::DeviceMove {
            track,
            from,
            to,
            grown,
            spare,
        }))
    }

    /// Builds a device of `kind` for `setup` with `params`, reset, its MIDI output sized
    /// from `input_events` and at most `room` events, enabled: the device of a `DeviceInsert`,
    /// or one built again at a new sample rate (#236). Allocates fallibly, changes nothing.
    fn build_device(
        &self,
        setup: &DeviceSetup,
        track: TrackSlot,
        kind: DeviceKind,
        input_events: usize,
        room: usize,
        params: impl Iterator<Item = (ParamId, f32)>,
    ) -> Result<(Box<DeviceEntry>, &'static DeviceDescriptor), MsgError> {
        let factory = (self.factories)(kind).ok_or(MsgError::UnknownDevice(kind))?;
        let mut built = factory(setup)?;
        for (id, value) in params {
            built.set_param(id, value);
        }
        built.reset();
        // A device with a latency gets its bypass line (#749, `crate::graph` > Latency).
        let built = crate::latency::Latent::wrap(built)?;
        let descriptor = built.descriptor();
        // The master's chain holds effects only (#364): nothing feeds an instrument or a
        // MIDI effect there, and the graph runs the chain without notes.
        if track.is_master() && descriptor.role != DeviceRole::Effect {
            return Err(MsgError::NoSuchTarget);
        }
        let events_out = match (descriptor.role, descriptor.midi_output) {
            (DeviceRole::MidiEffect, Some(bounds)) => Some(EventBuffer::try_with_capacity(
                bounds.capacity(input_events).min(room),
            )?),
            _ => None,
        };
        let value = try_box(DeviceEntry::new(built, events_out))?;
        Ok((value, descriptor))
    }

    /// The sample rate the devices are built for.
    pub fn sample_rate(&self) -> f32 {
        self.setup.sample_rate
    }

    /// Changes the sample rate (#236), off the audio thread, keeping the playhead: every
    /// device of every track and of the master is built again for `rate` with the
    /// parameters it was given and its enabled state, then the audio side receives the new
    /// rate (`Engine::set_sample_rate`: clock, metronome, limiter, fades) followed by each
    /// device on its own slot (a `DevicePut`, the path of an insert on an occupied slot:
    /// on a heard chain the old device fades out as the new one fades in (#233), an
    /// instrument's notes are released, and every device restarts
    /// clean: effect tails, envelopes and filter states start again). The automation lanes
    /// give a rebuilt device their values again (AM-2); a lane already removed does not,
    /// so the device takes the value the project holds, as a resync gives. A call at the
    /// current rate does nothing.
    ///
    /// Atomic: every device is built before anything changes, so an `OutOfMemory`, an
    /// `EngineBusy` when the queue has no room for `1 +` the devices, or a `LimitExceeded`
    /// for a rate outside 8 kHz to `MAX_SAMPLE_RATE`, leaves the prepare side as it was and
    /// sends nothing: the engine keeps its old rate, and the host calls again (once the
    /// engine drained, or the memory is back) until it goes through. A project with more
    /// devices than the prepare side's queue holds (`PENDING_QUEUE_CAPACITY − 1`, 4 095)
    /// cannot change rate this way. The
    /// engine applies at most `MAX_APPLY_PER_BLOCK` messages a block: a device whose put
    /// lands a few blocks later runs at its old rate until then.
    pub fn set_sample_rate(&mut self, rate: SampleRate) -> Result<(), MsgError> {
        // The devices build for 8 kHz to `MAX_SAMPLE_RATE` (below, they fall back to 48 kHz;
        // above, their lines are capped): a rate outside would leave them out of tune.
        let hz = rate.hz();
        let max = crate::device::MAX_SAMPLE_RATE as u32;
        if hz < MIN_DEVICE_RATE {
            return Err(MsgError::LimitExceeded {
                what: "sample rate below the lowest (8 000 Hz)",
                limit: u64::from(MIN_DEVICE_RATE),
                requested: u64::from(hz),
            });
        }
        if hz > max {
            return Err(MsgError::LimitExceeded {
                what: "sample rate above the highest (192 000 Hz)",
                limit: u64::from(max),
                requested: u64::from(hz),
            });
        }
        // The same rate: nothing to build again (a rebuild would release notes and restart
        // every effect for nothing).
        if hz as f32 == self.setup.sample_rate {
            return Ok(());
        }
        self.flush();
        // Every chain, tracks in slot order then the master (no allocation: an infallible
        // one here would abort on a refusal).
        let tracks = self.shadow.tracks.len();
        let chains = || {
            (0..tracks)
                .map(|i| TrackSlot(i as u32))
                .chain(core::iter::once(TrackSlot::MASTER))
        };
        let count: usize = chains()
            .filter_map(|t| self.shadow.chain(t))
            .map(|t| t.devices.iter().flatten().count())
            .sum();
        if self.pending.len() + 1 + count > self.pending_capacity {
            return Err(MsgError::EngineBusy);
        }
        let setup = DeviceSetup {
            sample_rate: rate.hz() as f32,
            ..self.setup
        };
        let mut msgs = Vec::new();
        msgs.try_reserve_exact(1 + count)
            .map_err(|_| oom::<RtMsg>(1 + count))?;
        msgs.push(RtMsg::SetSampleRate(rate));
        for track in chains() {
            let Some(chain) = self.shadow.chain(track) else {
                continue;
            };
            let mut input_events = TRACK_INPUT_EVENTS;
            let mut used = 0;
            for (slot, kept) in chain.devices.iter().enumerate() {
                let Some(kept) = kept else { continue };
                let (mut value, _) = self.build_device(
                    &setup,
                    track,
                    kept.kind,
                    input_events,
                    midi_room(used),
                    kept.params.iter().copied(),
                )?;
                value.enabled = kept.enabled;
                value.device.set_sidechain(kept.key);
                input_events = input_events.max(kept.midi_out);
                used += kept.midi_out;
                msgs.push(RtMsg::DevicePut {
                    track,
                    put: Put {
                        slot: slot as u32,
                        value,
                        grown: None,
                    },
                });
            }
        }
        // Commit: the room was checked, the queue was reserved at its capacity.
        self.setup = setup;
        for msg in msgs {
            self.send(msg);
        }
        Ok(())
    }

    /// Allocates what a clip put needs (its box, the growth of the clip table, the room
    /// of the shadow's flags), changing nothing.
    #[allow(clippy::type_complexity)]
    fn prepare_clip(
        &mut self,
        clip: ClipSlot,
        value: Clip,
    ) -> Result<(Box<Clip>, Option<Box<PagedGrowth<Box<Clip>>>>), MsgError> {
        let value = try_box(value)?;
        let growth = self.shadow.clips.growth(clip.0, limits::MAX_CLIPS)?;
        self.shadow.clips.reserve(&growth)?;
        Ok((value, growth))
    }

    /// Commits a clip put prepared by [`Preparer::prepare_clip`]: no allocation.
    fn finish_clip(
        &mut self,
        clip: ClipSlot,
        value: Box<Clip>,
        growth: Option<Box<PagedGrowth<Box<Clip>>>>,
    ) -> RtMsg {
        self.shadow.clips.commit(clip.0, &growth);
        RtMsg::ClipPut(PagedPut {
            slot: clip.0,
            value,
            growth,
        })
    }
}

/// The sounding notes of a replaced or removed clip that no table ends any more, on the
/// stack: the track ends each by its own note-off (CL-3, [`crate::graph::ORPHAN_ROOM`]);
/// beyond that it releases all its notes.
struct Ending {
    notes: [(crate::device::VoiceId, u8); crate::graph::ORPHAN_ROOM],
    len: usize,
    /// More notes than the room: the caller falls back on a release of the track.
    overflow: bool,
}

impl Default for Ending {
    fn default() -> Self {
        Ending {
            notes: [(crate::device::VoiceId::default(), 0); crate::graph::ORPHAN_ROOM],
            len: 0,
            overflow: false,
        }
    }
}

impl Ending {
    /// `false` once a note is beyond the room (`overflow`): the walk of the caller stops.
    fn push(&mut self, note: crate::clip_player::Orphan) -> bool {
        match self.notes.get_mut(self.len) {
            Some(slot) => {
                *slot = note;
                self.len += 1;
            }
            None => self.overflow = true,
        }
        !self.overflow
    }

    /// Like [`Ending::push`], except that a note already given (same voice and key) is
    /// not given twice: the notes of a clip held by both of the player's cursors have the
    /// same voice under both unless one of them carried them.
    fn push_new(&mut self, note: crate::clip_player::Orphan) -> bool {
        if self.notes.iter().take(self.len).any(|&n| n == note) {
            return !self.overflow;
        }
        self.push(note)
    }

    /// Gives the notes of `old` that its cursors held to this list. With `shared` (the grid
    /// and the arrangement both hold notes of the clip, [`crate::clip_player::Swap`]) a note
    /// may have been delivered by either: it is ended under the voice of each cursor, which
    /// is the same voice unless one of them carried it (#443). `false` when there are more
    /// than the room.
    fn collect_held(
        &mut self,
        old: &ClipNotes,
        shared: bool,
        voices: &crate::events::Aliases,
        arrangement_voices: &crate::events::Aliases,
    ) -> bool {
        if !shared {
            return old.held_voices(voices, |o| self.push(o));
        }
        old.held_voices(voices, |o| self.push_new(o))
            && old.held_voices(arrangement_voices, |o| self.push_new(o))
    }

    /// Gives the notes to the track to end; `false` (nothing given) when they are more than
    /// it can take.
    fn hand_to(&self, graph: &mut crate::graph::TrackGraph) -> bool {
        if self.overflow || self.len > graph.orphan_room() {
            return false;
        }
        for &(voice, key) in self.notes.iter().take(self.len) {
            graph.end_note(voice, key);
        }
        true
    }
}

/// The clip in `slot`, which `track` plays, was replaced (`old` is its table if it held
/// notes, `both_notes` that the new one does): the notes it holds go on or are ended
/// (CL-3, module doc of [`crate::clip_player`]). Never allocates.
fn swap_notes(
    state: &mut State,
    track: TrackSlot,
    slot: ClipSlot,
    both_notes: bool,
    old: Option<&ClipNotes>,
) {
    // Too many sounding notes to look at: nothing is carried, the track releases all.
    let too_many =
        old.is_some_and(|o| o.held_count() as usize > crate::clip_player::MAX_HELD_NOTES);
    // The voices of the notes held, before the cursor starts over or goes on (the
    // arrangement's too, for a clip both cursors hold).
    let Some((voices, arrangement_voices)) = state.track_mut(track).map(|t| {
        (
            t.player.voices_of(slot),
            t.player.arrangement_voices_of(slot),
        )
    }) else {
        return;
    };
    let Some(swap) = state
        .track_mut(track)
        .map(|t| t.player.clip_changed(slot, false, both_notes && !too_many))
    else {
        return;
    };
    let mut ending = Ending::default();
    let mut carrying = false;
    if let Some(old) = old
        && !too_many
    {
        if swap.kept
            && let Some(new) = state.clips.get_mut(slot.0)
            && let ClipContent::Notes(new) = &mut new.content
            && let Some(t) = state
                .tracks
                .as_mut_slice()
                .get_mut(track.0 as usize)
                .and_then(|t| t.as_deref_mut())
        {
            let cursor = t.player.carrier(swap);
            let carried =
                new.carry_held_from(old, &voices, cursor.aliases_mut(), |o| ending.push(o));
            cursor.set_carried(carried);
            carrying = true;
        } else if swap.release {
            ending.collect_held(old, swap.shared, &voices, &arrangement_voices);
        }
    }
    let Some(t) = state.track_mut(track) else {
        return;
    };
    if !(swap.kept || swap.release) {
        return;
    }
    if (swap.release && too_many) || !ending.hand_to(&mut t.graph) {
        // Too many notes to end one by one (a limit the memory budget accepts,
        // `limits_fit_under_the_wasm32_cap`): the cursor starts over, nothing is carried,
        // the track releases all its notes, those played live included.
        if carrying {
            *t.player.carrier(swap) = crate::events::Cursor::default();
            if let Some(new) = state.clips.get_mut(slot.0)
                && let ClipContent::Notes(new) = &mut new.content
            {
                new.clear_held();
            }
        }
        if let Some(t) = state.track_mut(track) {
            t.graph.release_notes();
        }
    }
}

/// The track whose player plays the clip in `slot`, when its `on_track` says so and the
/// track agrees (a slot reused by another track is never named).
fn playing_track(state: &State, slot: ClipSlot) -> Option<TrackSlot> {
    let t = state.clips.get(slot.0)?.on_track?;
    let track = state.tracks.as_slice().get(t.0 as usize)?.as_deref()?;
    (track.player.holding_clip() == Some(slot)).then_some(t)
}

/// A track that leaves its slot gives back the clip its player was playing (CL-2), so that
/// another track may launch it. No allocation.
fn give_back_clip(clips: &mut Paged<Box<Clip>>, slot: TrackSlot, track: &Track) {
    if let Some(c) = track.player.holding_clip()
        && let Some(clip) = clips.get_mut(c.0)
        && clip.on_track == Some(slot)
    {
        clip.on_track = None;
    }
}

/// The live event of a live note, `None` for any other message.
fn live_event(msg: &ControlMsg) -> Option<LiveEvent> {
    match *msg {
        ControlMsg::NoteOn {
            track,
            pitch,
            velocity,
            at,
        } => Some(LiveEvent::NoteOn {
            track,
            pitch,
            velocity,
            at,
        }),
        ControlMsg::NoteOff { track, pitch, at } => Some(LiveEvent::NoteOff { track, pitch, at }),
        ControlMsg::AllNotesOff { track } => Some(LiveEvent::AllNotesOff { track }),
        _ => None,
    }
}

/// Whether this chunk completes its upload, as [`stage`] would decide it.
fn completes<T>(
    map: &HashMap<u32, Stage<T>>,
    slot: u32,
    first: u32,
    total: u32,
    len: usize,
) -> bool {
    let staged = match map.get(&slot) {
        Some(s) if s.items.len() as u64 == u64::from(first) && s.total == total => s.items.len(),
        _ if first == 0 => 0,
        _ => return false,
    };
    (staged as u64).saturating_add(len as u64) == u64::from(total)
}

/// Stages one chunk of an upload into `map[slot]` (module doc of `crate::msg`): appended
/// when `first` is the staged length and `total` the staged total; otherwise the staging
/// restarts from this chunk when it is a first chunk, or is dropped, and the chunk counts
/// as rejected. Returns the whole list once `first + len == total`. A refused allocation
/// leaves `map` as it was.
fn stage<T, I>(
    map: &mut HashMap<u32, Stage<T>>,
    slot: u32,
    first: u32,
    total: u32,
    chunk: I,
    rejected: &mut u32,
) -> Result<Option<Vec<T>>, MsgError>
where
    I: IntoIterator<Item = T>,
    I::IntoIter: ExactSizeIterator,
{
    let chunk = chunk.into_iter();
    let continues = map
        .get(&slot)
        .is_some_and(|s| s.items.len() as u64 == u64::from(first) && s.total == total);
    if !continues {
        let had_staging = map.contains_key(&slot);
        if first != 0 {
            // Out of order, duplicated, a changed total, or no staging to continue.
            map.remove(&slot);
            *rejected = rejected.saturating_add(1);
            return Ok(None);
        }
        let mut items = Vec::new();
        items
            .try_reserve_exact(total as usize)
            .map_err(|_| oom::<T>(total as usize))?;
        map.try_reserve(1).map_err(|_| oom::<Stage<T>>(1))?;
        if had_staging {
            *rejected = rejected.saturating_add(1);
        }
        map.insert(slot, Stage { total, items });
    }
    let Some(stage) = map.get_mut(&slot) else {
        return Ok(None);
    };
    // `check_limits` proved `first + len <= total`, and the staging holds `first` items of
    // a reservation of `total`: this extends within the reserved capacity.
    if stage.items.len() + chunk.len() > stage.total as usize {
        map.remove(&slot);
        *rejected = rejected.saturating_add(1);
        return Ok(None);
    }
    stage.items.extend(chunk);
    if stage.items.len() == stage.total as usize {
        Ok(map.remove(&slot).map(|s| s.items))
    } else {
        Ok(None)
    }
}

// ---------------------------------------------------------------- the audio side

/// The audio side of the channel (module doc): owns the [`State`] and applies the rt
/// messages at the start of each block. Nothing here allocates, frees, locks or panics.
pub struct Engine {
    state: Box<State>,
    graph: Graph,
    /// The segments of the block being rendered, taken from the clock once.
    segments: Table<Segment>,
    transport: Transport,
    clicker: Clicker,
    rt: Consumer<RtMsg>,
    garbage: Producer<Garbage>,
    live: Consumer<LiveEvent>,
    overflow: Arc<LiveOverflow>,
    overflow_seen: u32,
    live_block: Table<LiveEvent>,
    release_live: bool,
    /// The host's frame minus the engine's sample, at the start of the next block (#499,
    /// [`Engine::set_host_frame`]): 0 until a host gives its clock.
    host_origin: i64,
    applied: u64,
    skipped: u32,
    leaked: u32,
    /// The cut an `AllSoundOff` started, if one is running (see [`Cut`]).
    cut: Option<Cut>,
    /// The output protection (#402): the last stage of every rendered slice.
    limiter: Limiter,
    /// MIDI recording (RE-2): the notes played on the armed tracks while recording.
    recorder: Recorder,
    /// The voices' requests to the disk planner (AU-3).
    disk_tx: crate::audio_source::RequestTx,
    /// What the disk planner and the voices report.
    disk_stats: Arc<crate::audio_source::DiskStats>,
    /// Frames of the left channel still to turn non-finite before the output protection
    /// ([`Engine::poison_next_frames`], #667). Test builds only: a shipped engine has no way
    /// to make a non-finite sample on purpose.
    #[cfg(feature = "testing")]
    poison: u32,
}

/// An `AllSoundOff` in progress: the output fades out linearly over one graph fade, then
/// every device is reset and the output resumes. `done` counts the frames faded so far.
#[derive(Clone, Copy, Debug)]
struct Cut {
    done: u32,
}

/// The rate an engine is built for: the setup's, rounded, or 48 kHz when it is not usable.
fn rate_of(setup: &DeviceSetup) -> SampleRate {
    let hz = setup.sample_rate.round();
    if hz.is_finite() && (1.0..=u32::MAX as f32).contains(&hz) {
        SampleRate::new(hz as u32).unwrap_or(SampleRate::HZ_48000)
    } else {
        SampleRate::HZ_48000
    }
}

impl core::fmt::Debug for Engine {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.debug_struct("Engine")
            .field("applied", &self.applied)
            .field("skipped", &self.skipped)
            .finish_non_exhaustive()
    }
}

/// Puts `put` in `table` (growing it first when it carries a larger table) and returns
/// what is left over: the old table, the replaced value, or the value itself when its slot
/// is beyond the table (`true`: a contract violation, counted as skipped).
fn put_slot<T>(table: &mut Slots<T>, put: Put<T>) -> (Spare<T>, bool) {
    let Put { slot, value, grown } = put;
    let mut spare = Spare::NONE;
    let mut violation = false;
    if let Some(mut next) = grown {
        if next.capacity() > table.capacity() {
            next.take_slots_from(table);
            spare.table = Some(core::mem::replace(table, next));
        } else {
            // A "larger" table that is not: moving into it would lose live entries.
            spare.table = Some(next);
            violation = true;
        }
    }
    match table.as_mut_slice().get_mut(slot as usize) {
        Some(entry) => spare.item = entry.replace(value),
        None => {
            spare.item = Some(value);
            violation = true;
        }
    }
    (spare, violation)
}

/// Takes the value out of slot `slot` (`None` when empty); `Err` when the slot is beyond
/// the table (a contract violation, counted as skipped).
fn take_slot<T>(table: &mut Slots<T>, slot: u32) -> Result<Option<T>, ()> {
    match table.as_mut_slice().get_mut(slot as usize) {
        Some(entry) => Ok(entry.take()),
        None => Err(()),
    }
}

impl Engine {
    /// The state the audio side renders from.
    pub fn state(&self) -> &State {
        &self.state
    }

    /// The state, for the render (MO-3) that mutates its devices.
    pub fn state_mut(&mut self) -> &mut State {
        &mut self.state
    }

    /// The state to mutate and the request queue of the voices (AU-3): what a voice needs to
    /// start and read ([`crate::audio_source::Voice`]).
    pub fn streams(
        &mut self,
    ) -> (
        &mut State,
        &mut crate::audio_source::RequestTx,
        &crate::audio_source::DiskStats,
    ) {
        (&mut self.state, &mut self.disk_tx, &self.disk_stats)
    }

    /// What the disk planner and the voices report (AU-3).
    pub fn disk_stats(&self) -> &Arc<crate::audio_source::DiskStats> {
        &self.disk_stats
    }

    /// The graph that renders the state (MO-3).
    pub fn graph(&self) -> &Graph {
        &self.graph
    }

    /// Reads every chain's latency now, as the next block will ([`Graph::latency`], each
    /// track's [`crate::graph::TrackGraph::latency`]), for the offline render that aligns its
    /// file on them before rendering (#755). Changes nothing the render reads: the next block
    /// measures them again. No allocation.
    pub(crate) fn measure_latency(&mut self) {
        self.graph.measure_latency(&mut self.state);
    }

    /// Renders the graph ([`crate::graph`]) into `left` and `right` (their common length),
    /// with the live events [`Engine::begin_block`] took: the first render of at least one
    /// frame delivers them, later ones until the next `begin_block` render without them (a
    /// note is never played twice). No allocation, no free, no lock, no panic.
    ///
    /// The render is cut in blocks of at most the setup's `max_block_frames`; each is one
    /// block of the musical clock (TR-1): the orders `begin_block` applied take effect at
    /// the start of the first, the clock cuts the block in segments at its loop wraps, the
    /// graph renders the tracks over them (the timed events of MO-4, [`crate::events`]),
    /// then the metronome (TR-2) is added to the output, after the master, and last the output
    /// protection ([`crate::limiter`], #402), after the output's meter.
    pub fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        let total = left.len().min(right.len());
        let mut start = 0;
        while start < total {
            let frames = (total - start).min(self.graph.max_frames().max(1));
            let end = start + frames;
            let first = start == 0;
            self.start_clock(frames);
            self.segments.clear();
            while let Some(segment) = self.transport.next_segment() {
                // Room for every segment of the block (`channel`): never refused.
                if self.segments.push(segment).is_err() {
                    break;
                }
            }
            let clock = BlockClock {
                running: self.transport.is_running(),
                segments: self.segments.as_slice(),
                position: self.transport.position(),
                frame: self.transport.total_samples(),
                cues: self.transport.cues(),
            };
            let live: &[LiveEvent] = if first {
                self.live_block.as_slice()
            } else {
                &[]
            };
            // The chains' latencies for this block, which the recorder and the graph share (#749).
            self.graph.measure_latency(&mut self.state);
            // Recording (RE-2): the clock of the start of the block and its live events.
            self.recorder.block(
                &self.state,
                RecordClock {
                    running: self.transport.is_running(),
                    recording: self.state.playback.recording,
                    position: self.transport.position(),
                    sample: self.transport.total_samples(),
                    samples_per_tick: self.transport.samples_per_tick(),
                    frames,
                    anchors: self.transport.anchors(),
                    rate: f64::from(self.transport.sample_rate().hz()),
                    // The take lands where it was heard: the output plays the device latency
                    // later than the playhead (#749).
                    shift_us: self
                        .state
                        .playback
                        .record_shift_us
                        .saturating_add(latency_us(
                            self.graph.latency(),
                            self.transport.sample_rate().hz(),
                        )),
                    looping: self.transport.armed_loop(),
                },
                live,
                first && self.release_live,
            );
            // The count-in clicks whatever the metronome's setting (spec of recording, § 5),
            // up to the cue only; after it the metronome follows its own setting.
            let mut metronome = self.state.metronome;
            let click_until = match self.recorder.counting_in() {
                Some(cue) if !metronome.enabled => {
                    metronome.enabled = true;
                    Some(cue)
                }
                _ => None,
            };
            self.graph.block(
                &mut self.state,
                &clock,
                live,
                first && self.release_live,
                (&mut self.disk_tx, &self.disk_stats),
                &mut left[start..end],
                &mut right[start..end],
            );
            // The clicks are delayed with the music (#749); a metronome off whose line holds
            // nothing more costs nothing (the clicker only silences itself).
            let delayed = metronome.enabled || self.graph.clicks_busy();
            {
                let (click_left, click_right): (&mut [f32], &mut [f32]) = if delayed {
                    self.graph.click_buffers(frames)
                } else {
                    (&mut left[start..end], &mut right[start..end])
                };
                self.clicker.render(
                    &metronome,
                    self.state.meter(),
                    self.segments.as_slice(),
                    click_until,
                    click_left,
                    click_right,
                );
            }
            if delayed {
                self.graph
                    .add_clicks(&mut left[start..end], &mut right[start..end]);
            }
            let cut_done = self.apply_cut(&mut left[start..end], &mut right[start..end]);
            // The output's meter: what leaves the engine, the metronome included.
            self.graph
                .meter_output(&left[start..end], &right[start..end]);
            #[cfg(feature = "testing")]
            self.apply_poison(&mut left[start..end]);
            // The output protection (#402), after the meter: the meter shows the level
            // before it, the speakers and the export get the protected signal.
            self.limiter
                .process(&mut left[start..end], &mut right[start..end]);
            self.transport.end_block();
            if cut_done {
                self.reset_devices();
            }
            start = end;
        }
        if total > 0 {
            self.live_block.clear();
            self.release_live = false;
        }
    }

    /// Applies the running cut (if any) to one rendered segment: a linear fade to zero over
    /// [`Graph::fade`] frames, then silence for the rest of the segment. Returns whether
    /// the fade ended in this segment, so that the devices are reset before the next one.
    /// No allocation.
    fn apply_cut(&mut self, left: &mut [f32], right: &mut [f32]) -> bool {
        let Some(mut cut) = self.cut else {
            return false;
        };
        let total = self.graph.fade().max(1);
        let mut ended = false;
        for (l, r) in left.iter_mut().zip(right.iter_mut()) {
            if cut.done >= total {
                ended = true;
                *l = 0.0;
                *r = 0.0;
            } else {
                let gain = 1.0 - cut.done as f32 / total as f32;
                *l *= gain;
                *r *= gain;
                cut.done += 1;
            }
        }
        // A fade that ends on the last frame of the segment is over too: the next frame
        // would be silent.
        if cut.done >= total {
            ended = true;
        }
        self.cut = if ended { None } else { Some(cut) };
        ended
    }

    /// Resets every device of every track: voices die, tails (delay lines) are hidden.
    /// Constant time per device ([`Device::reset`]), no allocation.
    ///
    /// The track's `release_notes` here is the whole point, not a limit: this is the end of
    /// an `AllSoundOff` (the panic cut), which silences everything, notes played live
    /// included, and [`Device::reset`] has just killed every voice anyway (#443).
    fn reset_devices(&mut self) {
        // The silence a cut leaves does not carry the gain of the overs before it.
        self.limiter.reset();
        // Nothing delayed before the cut comes back after it (#749).
        self.graph.clear_latency();
        // The output is already silent: every device fade ends where it goes (#233), and the
        // outgoing devices leave at the next block.
        for track in self.state.tracks.as_mut_slice().iter_mut().flatten() {
            for entry in track.devices.as_mut_slice().iter_mut().flatten() {
                entry.device.reset();
                entry.fade = entry.target();
                clear_bypass(entry);
            }
            track.graph.outgoing().end();
            // A slot's switch under way is over: nothing it would pause or catch up sounds.
            track.graph.end_switch();
            track.graph.release_notes();
            // The audio clips start again at the next block, from where they are (AU-4).
            track.audio.reset();
        }
        for entry in self
            .state
            .master_devices
            .as_mut_slice()
            .iter_mut()
            .flatten()
        {
            entry.device.reset();
            entry.fade = entry.target();
            clear_bypass(entry);
        }
        self.graph.master_outgoing().end();
    }

    /// The current gain of the output protection ([`crate::limiter`], #402): `1.0` at rest,
    /// less than `1.0` while limiting. For tests only: the limiter has no observable effect
    /// beyond the output samples it shapes.
    pub fn limiter_gain(&self) -> f32 {
        self.limiter.gain()
    }

    /// The peak gain reduction of the output protection since [`Engine::reset_limiter_reduction`],
    /// in `[0, 1]` (`0.0` = never engaged). An offline export reads it to tell the user the mix
    /// was pushed into the limiter (#402).
    pub fn limiter_reduction(&self) -> f32 {
        self.limiter.max_reduction()
    }

    /// Clears the output protection's peak gain reduction. An offline render calls it before a
    /// pass so the reported reduction covers that pass only.
    pub fn reset_limiter_reduction(&mut self) {
        self.limiter.reset_max_reduction();
    }

    /// How many stereo frames the protection turned to silence because a sample was non-finite,
    /// since [`Engine::reset_limiter_silenced`] (frames, not samples). `0` on a clean render; a
    /// render asserts it is `0` to still catch a NaN/blow-up on a path the engine-level
    /// `assert_finite` can no longer see (the limiter is last, so it has already silenced it; #402).
    pub fn limiter_silenced(&self) -> u64 {
        self.limiter.silenced()
    }

    /// Clears the protection's silenced-frame counter, before a render pass.
    pub fn reset_limiter_silenced(&mut self) {
        self.limiter.reset_silenced();
    }

    /// Makes the next `frames` frames of the left channel non-finite (NaN) just before the
    /// output protection, as a broken device would (#667): the protection silences them and
    /// counts them ([`Engine::limiter_silenced`]), which the report carries. Test builds only.
    #[cfg(feature = "testing")]
    pub fn poison_next_frames(&mut self, frames: u32) {
        self.poison = self.poison.saturating_add(frames);
    }

    /// Writes the armed NaNs into the start of `left` (one slice of a block). No allocation.
    #[cfg(feature = "testing")]
    fn apply_poison(&mut self, left: &mut [f32]) {
        let n = (self.poison as usize).min(left.len());
        for s in &mut left[..n] {
            *s = f32::NAN;
        }
        self.poison -= n as u32;
    }

    /// The musical clock (TR-1), as of the start of the next block.
    pub fn clock(&self) -> &Transport {
        &self.transport
    }

    /// The host's frame of the start of the next block, where the playhead of a report sits (#733): the
    /// last [`Engine::set_host_frame`] origin carried to the engine's sample counter. A host that never
    /// gave its clock has the engine's counter. Saturates, never panics. No allocation.
    pub fn host_frame_at_playhead(&self) -> u64 {
        let frame = i128::from(self.host_origin) + i128::from(self.transport.total_samples());
        u64::try_from(frame).unwrap_or(0)
    }

    /// Writes the transport part of a report: its state and the playhead (the start of
    /// the next block). No allocation.
    pub fn report_transport(&self, feedback: &mut Feedback) {
        feedback.transport = self.transport.state();
        feedback.playhead_tick = self.transport.playhead_tick();
        feedback.playhead_frame = self.transport.playhead_frame();
        feedback.host_frame = self.host_frame_at_playhead();
    }

    /// The grid cells that are not idle, for the report ([`crate::launcher::active_clips`]):
    /// at most two per track. No allocation.
    pub fn active_clips(&self, push: impl FnMut(ActiveClip)) {
        let running = self.transport.state() != TransportState::Stopped;
        launcher::active_clips(&self.state, running, push);
    }

    /// The readouts of the enabled devices ([`Device::readout`], #686, then
    /// [`Device::readout_level`] and [`Device::readout_peak`] when the device has them) after
    /// the last rendered block, for the report: by track slot, then device slot, the master's
    /// chain last ([`TrackSlot::MASTER`]). A parameter id above `u16::MAX` or a non-finite value
    /// is left out. No allocation.
    pub fn device_readouts(&self, mut push: impl FnMut(DeviceReadout)) {
        let mut chain = |track: TrackSlot, devices: &Slots<Box<DeviceEntry>>| {
            for (slot, entry) in devices.as_slice().iter().enumerate() {
                let Some(entry) = entry.as_deref().filter(|e| e.enabled) else {
                    continue;
                };
                for (param, value) in [
                    entry.device.readout(),
                    entry.device.readout_level(),
                    entry.device.readout_peak(),
                ]
                .into_iter()
                .flatten()
                {
                    if param.0 <= u32::from(u16::MAX)
                        && value.is_finite()
                        && slot <= usize::from(u16::MAX)
                    {
                        push(DeviceReadout {
                            track,
                            device: DeviceSlot(slot as u16),
                            param,
                            value,
                        });
                    }
                }
            }
        };
        for (slot, track) in self.state.tracks.as_slice().iter().enumerate() {
            if let Some(track) = track.as_deref() {
                chain(TrackSlot(slot as u32), &track.devices);
            }
        }
        chain(TrackSlot::MASTER, &self.state.master_devices);
    }

    /// Calls `f` with each enabled device of every track's chain, in track then device slot
    /// order, then of the master's chain ([`TrackSlot::MASTER`]): its track slot, its device
    /// slot, its entry. For the spectrum analysis (#156, [`crate::analysis`]). No allocation.
    pub fn enabled_devices(&self, mut f: impl FnMut(TrackSlot, DeviceSlot, &DeviceEntry)) {
        let tracks = self.state.tracks.as_slice();
        let chains = tracks
            .iter()
            .enumerate()
            .filter_map(|(i, t)| t.as_deref().map(|t| (TrackSlot(i as u32), &t.devices)))
            .chain(core::iter::once((
                TrackSlot::MASTER,
                &self.state.master_devices,
            )));
        for (track, chain) in chains {
            for (d, entry) in chain.as_slice().iter().enumerate() {
                if let Some(entry) = entry.as_deref()
                    && entry.enabled
                {
                    f(track, DeviceSlot(d as u16), entry);
                }
            }
        }
    }

    /// Voices sounding in the tracks' devices after the last rendered block (MO-5).
    pub fn voices(&self) -> u32 {
        self.graph.voices()
    }

    /// Takes the meters of the period of `frames` frames (MO-5): one per track slot, in
    /// `out` (zeros for an empty slot; a track beyond `out` is not reported), and returns
    /// the number of slots written (up to the last track) and the output's meter after the
    /// master. Starts a new period. No allocation.
    pub fn take_meters(&mut self, frames: u32, out: &mut [TrackMeter]) -> (usize, TrackMeter) {
        self.graph.take_meters(&mut self.state, frames, out)
    }

    /// Changes the sample rate of the engine's own processing (clock, metronome, limiter,
    /// graph fades) and keeps the playhead. No allocation. The devices are not touched: a
    /// host changes the rate with `Preparer::set_sample_rate` (#236), which builds every
    /// device again for the new rate off the audio thread and sends this change first
    /// (`RtMsg::SetSampleRate`), then the devices.
    pub fn set_sample_rate(&mut self, rate: SampleRate) {
        self.transport.set_sample_rate(rate);
        self.clicker.set_sample_rate(rate);
        self.limiter.set_sample_rate(rate);
        self.graph.set_sample_rate(rate.hz() as f32);
    }

    /// Starts the clock block of one render: a count-in first, then the clock reads the
    /// orders.
    fn start_clock(&mut self, frames: usize) {
        let state = &mut *self.state;
        let m = state.metronome;
        let p = &state.playback;
        // A recording started from a stopped clock begins `count_in_bars` early (the spec
        // of recording, § 5: whatever the metronome's setting): the playhead runs through
        // the bars before the cue, clicking, and the recorder waits for the cue.
        let counted =
            if p.playing && p.recording && m.count_in_bars > 0 && !self.transport.is_running() {
                // A cue at or past the end of the loop plays on past it (TR-1): a pre-roll
                // that starts inside the loop would wrap and never reach the cue.
                p.cue
                    .filter(|cue| p.loop_region.is_none_or(|r| cue.0 < r.end().0))
            } else {
                None
            };
        if let Some(cue) = counted {
            // Whole bars of the meter back, at the cue's place in its bar (#990).
            let bars = u32::from(m.count_in_bars.min(MAX_COUNT_IN_BARS));
            state.playback.cue = Some(state.meter().bars_back(cue, bars));
            self.recorder.count_in(cue);
        }
        self.transport.begin_block(state, frames);
    }

    /// A whole block of the audio side: [`Engine::begin_block`], then [`Engine::render`].
    /// A block of zero frames is no block: nothing is applied nor taken from the live
    /// queue, so no note-off is lost.
    pub fn process(&mut self, left: &mut [f32], right: &mut [f32]) {
        if left.is_empty() || right.is_empty() {
            return;
        }
        self.begin_block();
        self.render(left, right);
    }

    /// Rt messages applied so far.
    pub fn applied(&self) -> u64 {
        self.applied
    }

    /// Rt messages that named a slot beyond its table or a missing track: contract
    /// violations, skipped (their content went to the garbage).
    pub fn skipped(&self) -> u32 {
        self.skipped
    }

    /// Garbage items that found the garbage ring full (never, by the invariant of
    /// `crate::msg`) and were leaked rather than freed on the audio thread.
    pub fn leaked(&self) -> u32 {
        self.leaked
    }

    /// The recorder (RE-2): the take in progress and its last notes, for the report.
    pub fn recorder(&self) -> &Recorder {
        &self.recorder
    }

    /// The live events taken at the start of this block, in their order.
    pub fn live_events(&self) -> &[LiveEvent] {
        self.live_block.as_slice()
    }

    /// Whether every live note must be released in this block, after [`Engine::live_events`]:
    /// live events were lost since the last block (the live queue overflowed).
    pub fn release_live(&self) -> bool {
        self.release_live
    }

    /// The start of a block: applies up to [`limits::MAX_APPLY_PER_BLOCK`] rt messages
    /// (the rest wait for the next block), takes the live events, then reads the overflow
    /// counter (module doc of `crate::msg`, live input).
    pub fn begin_block(&mut self) {
        for _ in 0..limits::MAX_APPLY_PER_BLOCK {
            let Ok(msg) = self.rt.pop() else { break };
            self.apply(msg);
        }
        self.live_block.clear();
        while !self.live_block.is_full() {
            let Ok(event) = self.live.pop() else { break };
            // Room was checked just above: the push cannot fail.
            let _ = self.live_block.push(self.to_engine_time(event));
        }
        let total = self.overflow.total();
        self.release_live = total != self.overflow_seen;
        self.overflow_seen = total;
    }

    /// Tells the engine the host's frame of the first sample of the next block (#499): the
    /// web worklet passes the audio context's `currentFrame` before each block. A live note's
    /// stamp is a host frame; the engine turns it into its own sample counter with this. A
    /// host that never calls it has the engine's sample counter as its clock.
    pub fn set_host_frame(&mut self, frame: u64) {
        let origin = i128::from(frame) - i128::from(self.transport.total_samples());
        self.host_origin = origin.clamp(i128::from(i64::MIN), i128::from(i64::MAX)) as i64;
    }

    /// A live event with its stamp turned from a host frame into an engine sample (`None`
    /// when it falls before the engine's first sample).
    fn to_engine_time(&self, event: LiveEvent) -> LiveEvent {
        let origin = i128::from(self.host_origin);
        let convert = |at: Option<u64>| at.and_then(|h| u64::try_from(i128::from(h) - origin).ok());
        match event {
            LiveEvent::NoteOn {
                track,
                pitch,
                velocity,
                at,
            } => LiveEvent::NoteOn {
                track,
                pitch,
                velocity,
                at: convert(at),
            },
            LiveEvent::NoteOff { track, pitch, at } => LiveEvent::NoteOff {
                track,
                pitch,
                at: convert(at),
            },
            other => other,
        }
    }

    /// `Engine::apply` of the spec: applies one rt message on the audio path. No
    /// allocation, no free (what it replaces goes to the garbage ring), no panic (a slot
    /// that does not exist is skipped and counted).
    pub fn apply(&mut self, msg: RtMsg) {
        self.applied += 1;
        // Which tracks exist, or which devices sit in a chain, may change: the graph plans
        // its sources again before the next block (#952, [`crate::graph`] > Sidechain).
        if matches!(
            msg,
            RtMsg::Reset(_)
                | RtMsg::TrackPut(_)
                | RtMsg::TrackRemove(_)
                | RtMsg::DevicePut { .. }
                | RtMsg::DeviceRemove { .. }
                | RtMsg::DeviceMove { .. }
                | RtMsg::DeviceSidechain { .. }
        ) {
            self.graph.routing_changed();
        }
        let state = &mut *self.state;
        let mut skipped = false;
        let garbage = match msg {
            RtMsg::Reset(next) => {
                let mut old = core::mem::replace(&mut self.state, next);
                // The old project's tracks fade out (at most `MAX_TRACKS` boxes moved).
                for entry in old.tracks.as_mut_slice() {
                    if let Some(track) = entry.take() {
                        self.graph.retire(track);
                    }
                }
                // The master's strip takes the new state's faders back.
                self.graph.reset_master();
                // The old master chain is swapped at once (its devices are in the garbage
                // item): the devices that left it and still fade out go with it, rather than
                // running inside the new project's chain (#233).
                self.graph.master_outgoing().end();
                // The limiter is not reset on a project swap: the retiring tracks keep
                // fading through the same limiter, so a project opened while the previous
                // one was hot does not produce a gain jump. The release (80 ms) decays the
                // deficit naturally; the new project's overs are caught on the first sample.
                Some(Garbage::State(old))
            }
            RtMsg::SetSampleRate(rate) => {
                self.set_sample_rate(rate);
                None
            }
            RtMsg::SetTransport {
                tempo,
                signature,
                launch_quantize,
            } => {
                state.transport = TransportSettings {
                    tempo,
                    signature,
                    launch_quantize,
                };
                None
            }
            RtMsg::SetScale(scale) => {
                state.scale = scale;
                None
            }
            RtMsg::SetSignatureChanges(table) => {
                // The old table is the one garbage item of this message.
                Some(Garbage::SignatureChanges(core::mem::replace(
                    &mut state.signature_changes,
                    table,
                )))
            }
            RtMsg::SetKeyChanges(map) => {
                // The old table is the one garbage item of this message.
                Some(Garbage::KeyChanges(core::mem::replace(
                    &mut state.key_changes,
                    map,
                )))
            }
            RtMsg::SetMetronome {
                enabled,
                volume,
                count_in_bars,
            } => {
                state.metronome = Metronome {
                    enabled,
                    volume,
                    count_in_bars,
                };
                None
            }
            RtMsg::SetMaster { gain, pan, mute } => {
                // A gesture on the master's fader or pan holds the lane that drives it (#378),
                // as one on a track's does; the mute holds neither.
                let moved_gain = state.master.gain.to_bits() != gain.to_bits();
                let moved_pan = state.master.pan.to_bits() != pan.to_bits();
                state.master = Master { gain, pan, mute };
                hold_lanes(state, &self.graph, TrackSlot::MASTER, |target| {
                    (moved_gain && target == AutomationTarget::MixerGain)
                        || (moved_pan && target == AutomationTarget::MixerPan)
                });
                None
            }
            RtMsg::TrackPut(put) => {
                let slot = put.slot as usize;
                let (mut spare, out) = put_slot(&mut state.tracks, put);
                skipped = out;
                // Inside the table the put happened and the spare item is the track it
                // replaced, which was playing: it fades out. Beyond, it is the new track,
                // never heard: garbage.
                if slot < state.tracks.capacity()
                    && let Some(old) = spare.item.take()
                {
                    give_back_clip(&mut state.clips, TrackSlot(slot as u32), &old);
                    self.graph.retire(old);
                }
                Some(Garbage::Tracks(spare))
            }
            RtMsg::TrackRemove(track) => match take_slot(&mut state.tracks, track.0) {
                Ok(old) => {
                    // A removed track is no longer the live input's target; a track created
                    // later in the slot starts unselected.
                    if state.selected == Some(track) {
                        state.selected = None;
                    }
                    // It fades out, then comes back through the retire ring.
                    if let Some(old) = old {
                        give_back_clip(&mut state.clips, track, &old);
                        self.graph.retire(old);
                    }
                    None
                }
                Err(()) => {
                    skipped = true;
                    None
                }
            },
            RtMsg::TrackSetMix {
                track,
                gain,
                pan,
                mute,
            } => {
                match state.track_mut(track) {
                    Some(t) => {
                        // A gesture on the fader or the pan holds the lane that drives it
                        // (AM-2); one on the mute holds neither.
                        let moved_gain = t.gain.to_bits() != gain.to_bits();
                        let moved_pan = t.pan.to_bits() != pan.to_bits();
                        t.gain = gain;
                        t.pan = pan;
                        t.mute = mute;
                        hold_lanes(state, &self.graph, track, |target| {
                            (moved_gain && target == AutomationTarget::MixerGain)
                                || (moved_pan && target == AutomationTarget::MixerPan)
                        });
                    }
                    None => skipped = true,
                }
                None
            }
            RtMsg::HoldMix { track, gain, pan } => {
                // A gesture that left the value as it was (#417): take the fader's own value
                // again (the project's, so a strip that missed a message is corrected), hold the
                // lanes of the fields it names and give those fields back to the fader by the
                // usual ramp. The mute is not in the message.
                let held = |target| {
                    (gain.is_some() && target == AutomationTarget::MixerGain)
                        || (pan.is_some() && target == AutomationTarget::MixerPan)
                };
                if track.is_master() {
                    if let Some(g) = gain {
                        state.master.gain = g;
                        self.graph.forget_master_gain();
                    }
                    if let Some(p) = pan {
                        state.master.pan = p;
                        self.graph.forget_master_pan();
                    }
                    hold_lanes(state, &self.graph, track, held);
                } else {
                    match state.track_mut(track) {
                        Some(t) => {
                            if let Some(g) = gain {
                                t.gain = g;
                                t.graph.forget_gain();
                            }
                            if let Some(p) = pan {
                                t.pan = p;
                                t.graph.forget_pan();
                            }
                            hold_lanes(state, &self.graph, track, held);
                        }
                        None => skipped = true,
                    }
                }
                None
            }
            RtMsg::TrackSetSolo { track, solo } => {
                match state.track_mut(track) {
                    Some(t) => t.solo = solo,
                    None => skipped = true,
                }
                None
            }
            RtMsg::TrackArm { track, armed } => {
                match state.track_mut(track) {
                    Some(t) => t.armed = armed,
                    None => skipped = true,
                }
                None
            }
            RtMsg::TrackSetMonitor { track, monitor } => {
                match state.track_mut(track) {
                    Some(t) => t.monitor = monitor,
                    None => skipped = true,
                }
                None
            }
            RtMsg::SelectTrack { track } => {
                state.selected = track;
                None
            }
            RtMsg::DevicePut { track, put } => {
                let audible = chain_audible(state, &mut self.graph, track);
                match state.chain_mut(track) {
                    Some(chain) => {
                        let device = DeviceSlot(put.slot as u16);
                        let midi = takes_notes(&put.value);
                        let slot = put.slot as usize;
                        let (mut spare, out) = put_slot(chain, put);
                        // Inside the table (grown by the put if need be) the device is in
                        // its slot and the spare item is the one it replaced; beyond, the
                        // spare item is the new device, never heard.
                        let placed = slot < chain.capacity();
                        skipped = out;
                        if (midi || (placed && spare.item.as_deref().is_some_and(takes_notes)))
                            && let Some(t) = state.track_mut(track)
                        {
                            t.graph.release_notes();
                        }
                        if placed {
                            // The new device fades in on a heard chain; the one it replaces
                            // fades out at its slot (#233).
                            let mut took = false;
                            if let Some(entry) = device_mut(state, track, device) {
                                entry.fade = if audible && fades(entry) { 0.0 } else { 1.0 };
                                // A device put in the place of one with the same line takes its
                                // line: the slot keeps its timing (#749). It takes the strip's
                                // levels that wait for its sound too, and the old one leaves
                                // without them: the timing stays in the chain, an outgoing
                                // strip line would delay the strip a second time (#758). So
                                // with the values of the next devices that wait (#765).
                                if let Some(old) = spare.item.as_deref_mut()
                                    && let Some(from) = old.device.bypass()
                                    && let Some(to) = entry.device.bypass()
                                    && to.line.copy_from(&from.line)
                                    && to.strip.copy_from(&from.strip)
                                {
                                    from.strip.restart(0);
                                    core::mem::swap(&mut to.events, &mut from.events);
                                    took = true;
                                }
                            }
                            // The values meant for the device it replaced are forgotten; the
                            // ones its line still delays go on without its latency (#765).
                            leave_slot(
                                state,
                                &mut self.graph,
                                track,
                                device,
                                spare.item.as_deref_mut(),
                            );
                            if let Some(old) = spare.item.take() {
                                spare.item = send_off(
                                    state,
                                    &mut self.graph,
                                    track,
                                    device,
                                    old,
                                    (audible, !took),
                                    false,
                                );
                            }
                        }
                        resend_lanes(state, &self.graph, track, device);
                        Some(Garbage::Devices(spare))
                    }
                    None => {
                        skipped = true;
                        Some(Garbage::Devices(Spare {
                            table: put.grown,
                            item: Some(put.value),
                        }))
                    }
                }
            }
            RtMsg::DeviceRemove { track, device } => {
                let audible = chain_audible(state, &mut self.graph, track);
                match state.chain_mut(track).map(|chain| {
                    let old = take_slot(chain, device.0.into());
                    let release = matches!(&old, Ok(Some(entry)) if takes_notes(entry));
                    (old, release)
                }) {
                    Some((Ok(old), release)) => {
                        if release && let Some(t) = state.track_mut(track) {
                            t.graph.release_notes();
                        }
                        let mut old = old;
                        leave_slot(state, &mut self.graph, track, device, old.as_deref_mut());
                        // A heard device fades out at its slot (#233), then comes back
                        // through the retire ring.
                        let item = old.and_then(|old| {
                            send_off(
                                state,
                                &mut self.graph,
                                track,
                                device,
                                old,
                                (audible, true),
                                true,
                            )
                        });
                        Some(Garbage::Devices(Spare { table: None, item }))
                    }
                    _ => {
                        skipped = true;
                        None
                    }
                }
            }
            RtMsg::DeviceMove {
                track,
                from,
                to,
                grown,
                spare: rebuilt,
            } => {
                // A device with a line that left `to` still holds the slot's timing (#761): when
                // the moved one has a line too, the device built again by `prepare` goes there
                // instead, held then faded in, and the moved one leaves from `from` (as before
                // #800); so does one moving toward the tail. One without a line moving toward
                // the head has no spare: it moves behind the holder (#838).
                let held = rebuilt.is_some()
                    && !track.is_master()
                    && state
                        .track_mut(track)
                        .is_some_and(|t| t.graph.outgoing().holder_at(usize::from(to.0)).is_some());
                let audible = chain_audible(state, &mut self.graph, track);
                match state.chain_mut(track) {
                    Some(chain) => {
                        let mut spare = Spare::NONE;
                        if let Some(mut next) = grown {
                            if next.capacity() > chain.capacity() {
                                next.take_slots_from(chain);
                                spare.table = Some(core::mem::replace(chain, next));
                            } else {
                                spare.table = Some(next);
                                skipped = true;
                            }
                        }
                        let (a, b) = (usize::from(from.0), usize::from(to.0));
                        let slots = chain.as_mut_slice();
                        let fits =
                            matches!((slots.get(a), slots.get(b)), (Some(Some(_)), Some(None)));
                        skipped |= !fits;
                        if fits
                            && held
                            && let Some(mut new) = rebuilt
                        {
                            new.fade = if audible && fades(&new) { 0.0 } else { 1.0 };
                            let mut old = slots[a].take();
                            slots[b] = Some(new);
                            leave_slot(state, &mut self.graph, track, from, old.as_deref_mut());
                            spare.item = old.and_then(|old| {
                                send_off(
                                    state,
                                    &mut self.graph,
                                    track,
                                    from,
                                    old,
                                    (audible, true),
                                    true,
                                )
                            });
                            resend_lanes(state, &self.graph, track, to);
                        } else {
                            // The spare, not needed, goes back.
                            spare.item = rebuilt;
                            if fits {
                                // The instance changes slots, nothing else (#800): no device is
                                // built, dropped, faded, or loses its notes.
                                slots.swap(a, b);
                                // The devices fading out around it keep their place in the chain
                                // it left (graph module doc > Device fades): one removed at `to`
                                // was after it when it moves toward the tail; the ones it
                                // replaced follow it, and the removed ones in front of it too
                                // when it moves toward the head.
                                let list = if track.is_master() {
                                    Some(self.graph.master_outgoing())
                                } else {
                                    state.track_mut(track).map(|t| t.graph.outgoing())
                                };
                                if let Some(list) = list {
                                    let tailward = from.0 < to.0;
                                    if tailward {
                                        list.shift_after(to.0);
                                    }
                                    list.follow(from.0, to.0, tailward);
                                    // Toward the head, it was behind the devices removed with
                                    // a line from `to`: it stays behind them (#838).
                                    if !tailward {
                                        list.put_in_front(to.0);
                                    }
                                }
                                // Its lines go with it (they live in its `Latent`); the values
                                // waiting for it in the lines before it follow it (#765).
                                if let Some(chain) = state.chain_mut(track) {
                                    crate::graph::retarget_values(chain.as_mut_slice(), from, to);
                                }
                                if track.is_master() {
                                    self.graph.master_events().retarget(from, to);
                                }
                            }
                        }
                        Some(Garbage::Devices(spare))
                    }
                    None => {
                        skipped = true;
                        Some(Garbage::Devices(Spare {
                            table: grown,
                            item: rebuilt,
                        }))
                    }
                }
            }
            RtMsg::DeviceSetEnabled {
                track,
                device,
                enabled,
            } => {
                let mut release = false;
                let audible = chain_audible(state, &mut self.graph, track);
                match device_mut(state, track, device) {
                    Some(entry) => {
                        let changed = entry.enabled != enabled;
                        release = changed && takes_notes(entry);
                        if changed {
                            switch(entry, enabled, audible);
                        }
                    }
                    None => skipped = true,
                }
                resend_lanes(state, &self.graph, track, device);
                if release && let Some(t) = state.track_mut(track) {
                    t.graph.release_notes();
                }
                None
            }
            RtMsg::DeviceSidechain { track, device, key } => {
                match device_mut(state, track, device) {
                    Some(entry) => entry.device.set_sidechain(key),
                    None => skipped = true,
                }
                None
            }
            RtMsg::ParamSet {
                track,
                device,
                param,
                value,
            } => {
                match device_mut(state, track, device) {
                    Some(entry) => {
                        entry.device.set_param(param, value);
                        // A gesture holds the lane that drives this parameter (AM-2): none of
                        // its values that wait for the sound lands after it (#765).
                        let target = AutomationTarget::DeviceParam { device, param };
                        hold_lanes(state, &self.graph, track, |t| t == target);
                        forget_values(state, &mut self.graph, track, device, Some(param));
                    }
                    None => skipped = true,
                }
                None
            }
            RtMsg::ClipPut(mut put) => {
                let slot = ClipSlot(put.slot);
                // A clip replaced while it plays: the player goes on in the new table
                // (CL-3). The notes it holds go on sounding when the new table has them
                // (wherever they sit); the others are ended by the track.
                let player = playing_track(state, slot);
                put.value.on_track = player;
                let both_notes = matches!(&put.value.content, ClipContent::Notes(_))
                    && matches!(
                        state.clips.get(slot.0).map(|c| &c.content),
                        Some(ClipContent::Notes(_))
                    );
                let (spare, out) = state.clips.put(put);
                skipped = out;
                if !out && let Some(track) = player {
                    let old = spare.item.as_deref().and_then(|c| match &c.content {
                        ClipContent::Notes(old) => Some(old),
                        _ => None,
                    });
                    swap_notes(state, track, slot, both_notes, old);
                }
                Some(Garbage::Clips(spare))
            }
            RtMsg::ClipRemove(clip) => match state.clips.take(clip.0) {
                Ok(old) => {
                    if let Some(c) = &old
                        && let Some(t) = c.on_track.and_then(|t| state.track_mut(t))
                    {
                        // The voices of the notes held, before the cursor starts over.
                        let voices = t.player.voices_of(clip);
                        let arrangement_voices = t.player.arrangement_voices_of(clip);
                        let swap = t.player.clip_changed(clip, true, false);
                        if swap.release
                            && let ClipContent::Notes(notes) = &c.content
                        {
                            // The notes it held are ended by the track, one by one (all of
                            // its notes released when there are too many).
                            let mut ending = Ending::default();
                            let too_many =
                                notes.held_count() as usize > crate::clip_player::MAX_HELD_NOTES;
                            if !too_many {
                                ending.collect_held(
                                    notes,
                                    swap.shared,
                                    &voices,
                                    &arrangement_voices,
                                );
                            }
                            if too_many || !ending.hand_to(&mut t.graph) {
                                t.graph.release_notes();
                            }
                        }
                    }
                    Some(Garbage::Clips(PagedSpare {
                        growth: None,
                        item: old,
                    }))
                }
                Err(()) => {
                    skipped = true;
                    None
                }
            },
            RtMsg::SourcePut(put) => {
                let (spare, out) = put_slot(&mut state.sources, put);
                skipped = out;
                Some(Garbage::Sources(spare))
            }
            RtMsg::SourceRemove(source) => match take_slot(&mut state.sources, source.0) {
                Ok(old) => Some(Garbage::Sources(Spare {
                    table: None,
                    item: old,
                })),
                Err(()) => {
                    skipped = true;
                    None
                }
            },
            RtMsg::SegmentPut {
                source,
                index,
                segment,
            } => {
                let place = state
                    .sources
                    .as_mut_slice()
                    .get_mut(source.0 as usize)
                    .and_then(|s| s.as_deref_mut())
                    .and_then(|s| s.segments.get_mut(index as usize));
                match place {
                    Some(place) => Some(Garbage::Segment(core::mem::replace(place, segment))),
                    None => {
                        skipped = true;
                        Some(Garbage::Segment(segment))
                    }
                }
            }
            RtMsg::StreamAttach {
                track,
                instance,
                port,
                ring,
            } => {
                let place = state
                    .track_mut(track)
                    .filter(|t| t.instance == instance)
                    .and_then(|t| t.ports.get_mut(port as usize));
                match place {
                    Some(place) => Some(Garbage::Ring(core::mem::replace(&mut place.ring, ring))),
                    None => {
                        skipped = true;
                        Some(Garbage::Ring(ring))
                    }
                }
            }
            RtMsg::PlacementsSet { track, placements } => match state.track_mut(track) {
                Some(t) => Some(Garbage::Placements(core::mem::replace(
                    &mut t.placements,
                    placements,
                ))),
                None => {
                    skipped = true;
                    Some(Garbage::Placements(placements))
                }
            },
            RtMsg::LanePut(mut put) => {
                // A new upload of the same lane goes on where the old one was (its
                // gesture); a strip that loses a lane goes back to its fader.
                let lost = match state.lanes.get(put.slot) {
                    Some(old) if old.track == put.value.track && old.target == put.value.target => {
                        put.value.run.inherit(&old.run);
                        None
                    }
                    Some(old) => Some((old.track, old.target)),
                    None => None,
                };
                let (spare, out) = state.lanes.put(put);
                skipped = out;
                if !out && let Some((track, target)) = lost {
                    forget_lane(state, &mut self.graph, track, target);
                }
                Some(Garbage::Lanes(spare))
            }
            RtMsg::LaneRemove(lane) => match state.lanes.take(lane.0) {
                Ok(old) => {
                    if let Some(old) = &old {
                        forget_lane(state, &mut self.graph, old.track, old.target);
                    }
                    Some(Garbage::Lanes(PagedSpare {
                        growth: None,
                        item: old,
                    }))
                }
                Err(()) => {
                    skipped = true;
                    None
                }
            },
            RtMsg::SceneSet {
                track,
                scene,
                clip,
                grown,
            } => match state.track_mut(track) {
                Some(t) => {
                    let mut old = None;
                    if let Some(mut next) = grown {
                        if next.capacity() > t.scenes.capacity() {
                            next.take_slots_from(&mut t.scenes);
                            old = Some(core::mem::replace(&mut t.scenes, next));
                        } else {
                            old = Some(next);
                            skipped = true;
                        }
                    }
                    match t.scenes.as_mut_slice().get_mut(scene.0 as usize) {
                        Some(entry) => {
                            *entry = clip;
                            if let Some(clip) = clip {
                                // A clip that plays is reported in the cell it sits in now.
                                t.player.moved(clip, scene);
                            }
                        }
                        None => skipped = true,
                    }
                    old.map(Garbage::Scenes)
                }
                None => {
                    skipped = true;
                    grown.map(Garbage::Scenes)
                }
            },
            RtMsg::Transport(order) => {
                let p = &mut state.playback;
                match order {
                    TransportMsg::Play { from } => {
                        p.playing = true;
                        p.cue = Some(from);
                    }
                    TransportMsg::Stop => p.playing = false,
                    TransportMsg::Seek { tick } => p.cue = Some(tick),
                    TransportMsg::SetLoop { region } => p.loop_region = region,
                    TransportMsg::SetRecording {
                        recording,
                        shift_us,
                    } => {
                        p.recording = recording;
                        if recording {
                            p.record_shift_us = shift_us;
                        }
                    }
                }
                None
            }
            RtMsg::AllSoundOff => {
                // A cut already running is not restarted (a double order fades once).
                if self.cut.is_none() {
                    self.cut = Some(Cut { done: 0 });
                }
                None
            }
            RtMsg::Launch(order) => {
                match order {
                    LaunchMsg::Clip { track, scene } => match state.track_mut(track) {
                        Some(t) => t.launch = Some(LaunchRequest::Clip(scene)),
                        None => skipped = true,
                    },
                    LaunchMsg::StopTrack { track } => match state.track_mut(track) {
                        Some(t) => t.launch = Some(LaunchRequest::Stop),
                        None => skipped = true,
                    },
                    LaunchMsg::Scene { scene } => launcher::launch_scene(state, scene),
                    LaunchMsg::StopAll => launcher::stop_all(state),
                    LaunchMsg::BackToArrangement => launcher::back_to_arrangement(state),
                    LaunchMsg::BackTrackToArrangement { track } => match state.track_mut(track) {
                        Some(t) => launcher::back_track(t),
                        None => skipped = true,
                    },
                }
                None
            }
        };
        if skipped {
            self.skipped = self.skipped.saturating_add(1);
        }
        if let Some(garbage) = garbage
            && !garbage_is_empty(&garbage)
            && let Err(PushError::Full(lost)) = self.garbage.push(garbage)
        {
            // Never happens (the invariant of `crate::msg`); if it did, leak rather than
            // free on the audio thread.
            core::mem::forget(lost);
            self.leaked = self.leaked.saturating_add(1);
        }
    }
}

/// The lanes of `track`, through the list the last block linked (AM-2,
/// [`crate::automation`]).
fn lanes_of<'a>(state: &'a mut State, graph: &Graph, track: TrackSlot) -> Option<TrackLanes<'a>> {
    let head = if track.is_master() {
        graph.master_lanes.head
    } else {
        state.track(track).map(|t| t.graph.lanes)?
    };
    Some(TrackLanes {
        table: &mut state.lanes,
        head,
    })
}

/// A manual gesture on `track` holds its lanes whose target `matches`.
fn hold_lanes(
    state: &mut State,
    graph: &Graph,
    track: TrackSlot,
    matches: impl Fn(AutomationTarget) -> bool,
) {
    if let Some(mut lanes) = lanes_of(state, graph, track) {
        lanes.hold(track, matches);
    }
}

/// The device in slot `device` of `track` changed (replaced, switched on or off): its lanes
/// send their value again.
fn resend_lanes(state: &mut State, graph: &Graph, track: TrackSlot, device: DeviceSlot) {
    if let Some(mut lanes) = lanes_of(state, graph, track) {
        lanes.resend(track, device);
    }
}

/// A lane of `track` on `target` is gone: a mixer lane gives the strip's field back to the
/// fader (AM-2); a device keeps the lane's last value.
fn forget_lane(state: &mut State, graph: &mut Graph, track: TrackSlot, target: AutomationTarget) {
    if track.is_master() {
        match target {
            AutomationTarget::MixerGain => graph.forget_master_gain(),
            AutomationTarget::MixerPan => graph.forget_master_pan(),
            AutomationTarget::DeviceParam { .. } => {}
        }
        return;
    }
    let Some(t) = state.track_mut(track) else {
        return;
    };
    match target {
        AutomationTarget::MixerGain => t.graph.forget_gain(),
        AutomationTarget::MixerPan => t.graph.forget_pan(),
        AutomationTarget::DeviceParam { .. } => {}
    }
}

/// The MIDI output a chain's effects share, in events (#219): each effect takes what its bounds
/// ask ([`crate::device::MidiOutput::capacity`], at most [`crate::device::MAX_MIDI_OUTPUT_EVENTS`])
/// within what the effects before it left, and never less than [`MIN_MIDI_OUTPUT_EVENTS`]. So a
/// chain of effects that multiply their notes takes at most this budget plus that floor for each
/// effect (`MAX_MIDI_EFFECTS_PER_TRACK` in the project), whatever their number; past it, the output
/// buffer's safety net ends the notes.
pub const CHAIN_MIDI_OUTPUT_EVENTS: usize = 2 * crate::device::MAX_MIDI_OUTPUT_EVENTS;

/// The least output an effect of a chain gets, its budget spent or not.
pub const MIN_MIDI_OUTPUT_EVENTS: usize = 4096;

/// The room a MIDI effect's output gets when the effects before it in the chain took `used`.
pub fn midi_room(used: usize) -> usize {
    CHAIN_MIDI_OUTPUT_EVENTS
        .saturating_sub(used)
        .max(MIN_MIDI_OUTPUT_EVENTS)
}

/// Whether a chain entry receives notes (a MIDI effect or an instrument): changing one
/// (insert, remove, enable, disable) switches the instrument's note stream, or skips the
/// note-offs a bypassed one would have needed, so the graph releases the track's notes at
/// its next block (MO-3). An audio effect receives no notes: changing it releases nothing.
fn takes_notes(entry: &DeviceEntry) -> bool {
    entry.device.descriptor().role != DeviceRole::Effect
}

/// Whether a change of the device fades (#233): an instrument's or an audio effect's does; a
/// MIDI effect has no sound of its own (its change releases the instrument's notes).
fn fades(entry: &DeviceEntry) -> bool {
    entry.device.descriptor().role != DeviceRole::MidiEffect
}

/// Whether the chain of `track` (the master's for the master) is heard: its strip is not at
/// silence, its delayed levels included (#758). A change of a chain nobody hears (a track not
/// yet faded in, a muted one) applies at once (#233).
fn chain_audible(state: &mut State, graph: &mut Graph, track: TrackSlot) -> bool {
    graph.strip_heard(state, track)
}

/// Switches a device on or off (#233). On a heard chain an instrument or an audio effect
/// fades toward its new state; otherwise it is there at once. An audio effect switched on
/// starts clean, so a tail (an echo) never comes back from before the switch, unless it is
/// still heard fading out (its tail goes on); one switched off is cleared once silent (at
/// once, or by the graph at the end of its fade). A MIDI effect does not fade and is cleared
/// on every switch, on or off (#219).
fn switch(entry: &mut DeviceEntry, enabled: bool, audible: bool) {
    let heard = entry.fade > 0.0;
    entry.enabled = enabled;
    let fading = audible && fades(entry);
    if !fading {
        entry.fade = entry.target();
    }
    let clear = if enabled { !(fading && heard) } else { !fading };
    // A MIDI effect is cleared too (#219): while it is off the chain skips it, so it never
    // sees the release its switch sends the instrument; a note it held or a strum note it
    // had pending would start or end against a stream that went on without it.
    if clear && entry.device.descriptor().role != DeviceRole::Instrument {
        entry.device.reset();
    }
}

/// Where a device that left slot `slot` goes (#233): on a heard chain, an instrument or an
/// audio effect still heard joins the chain's outgoing list and fades out there (moving a
/// `Box`: no allocation); otherwise, or when the list is full ([`crate::graph::OUTGOING_ROOM`]),
/// it is returned for the garbage.
fn send_off(
    state: &mut State,
    graph: &mut Graph,
    track: TrackSlot,
    slot: DeviceSlot,
    mut old: Box<DeviceEntry>,
    (audible, alone): (bool, bool),
    series: bool,
) -> Option<Box<DeviceEntry>> {
    // A device with a bypass line (#749) leaves with what its slot gave: its line, blended
    // with its own output by its fade (`mix`), faded out as a whole, so the chain's timing
    // never jumps by its latency. One that gave nothing delayed (no tap, silent) leaves at once.
    let fade = old.fade;
    let latent = match old.device.bypass() {
        Some(b) => {
            let keep = fade > 0.0 || b.line.tap() > 0 || b.line.crossfading();
            b.mix = fade;
            // On a track, where no device took its line, it holds the slot's timing until the
            // graph switches it (#761): its own output fades into its line, then the slot's
            // timing and the track's delay move at the same frame.
            b.hold = alone && !track.is_master();
            b.glide = false;
            Some(keep)
        }
        None => None,
    };
    let heard = match latent {
        Some(keep) => keep,
        None => fade > 0.0,
    };
    if !audible || !fades(&old) || !heard {
        return Some(old);
    }
    if latent.is_some() {
        old.fade = 1.0;
    }
    let list: &mut Outgoing = if track.is_master() {
        graph.master_outgoing()
    } else {
        match state.track_mut(track) {
            Some(t) => t.graph.outgoing(),
            None => return Some(old),
        }
    };
    old.enabled = false;
    old.slot = slot.0;
    // A device with a line leaves through it, in parallel (#749); one without, removed, in
    // series (#800).
    old.leave = match (series, latent.is_some()) {
        (false, _) => Leave::Parallel,
        (true, false) => Leave::Series,
        (true, true) => Leave::Lined,
    };
    list.push(old).err()
}

/// Forgets the values waiting in the event lines of `track`'s chain (and the master's own
/// line, for the master) for `device` (its parameter `param` only, when given), #765.
fn forget_values(
    state: &mut State,
    graph: &mut Graph,
    track: TrackSlot,
    device: DeviceSlot,
    param: Option<ParamId>,
) {
    if let Some(chain) = state.chain_mut(track) {
        crate::graph::forget_values(chain.as_mut_slice(), device, param);
    }
    if track.is_master() {
        graph.master_events().forget(device, param);
    }
}

/// A device left slot `device` of `track`'s chain (removed, or replaced by `old`'s successor),
/// #765: the values that waited for it are forgotten, and the values its own event line still
/// delays (`old` being a device with a latency) go on toward their devices.
fn leave_slot(
    state: &mut State,
    graph: &mut Graph,
    track: TrackSlot,
    device: DeviceSlot,
    old: Option<&mut DeviceEntry>,
) {
    let mut lost = crate::latency::Lost::default();
    if let Some(old) = old
        && let Some(chain) = state.chain_mut(track)
    {
        lost = crate::graph::hand_on(old, chain.as_mut_slice(), device.0 as usize);
    }
    forget_values(state, graph, track, device, None);
    // A value a full line refused went to its device at once: older ones of it may still
    // wait, so its lanes send their value again.
    for slot in lost.slots() {
        resend_lanes(state, graph, track, slot);
    }
}

/// Hides what a device's bypass line holds and starts its warm-up again (#749): the panic cut.
fn clear_bypass(entry: &mut DeviceEntry) {
    let off = entry.fade <= 0.0;
    if let Some(b) = entry.device.bypass() {
        b.line.clear();
        b.off = off;
        b.warm = 0;
    }
}

/// `frames` at `rate` hertz in whole microseconds, saturating (0 at a rate of 0).
fn latency_us(frames: u32, rate: u32) -> i32 {
    if rate == 0 {
        return 0;
    }
    let us = (u64::from(frames) * 1_000_000 + u64::from(rate) / 2) / u64::from(rate);
    us.min(i32::MAX as u64) as i32
}

fn device_mut(state: &mut State, track: TrackSlot, device: DeviceSlot) -> Option<&mut DeviceEntry> {
    state
        .chain_mut(track)?
        .as_mut_slice()
        .get_mut(device.0 as usize)?
        .as_deref_mut()
}

fn garbage_is_empty(garbage: &Garbage) -> bool {
    match garbage {
        Garbage::Tracks(s) => s.is_empty(),
        Garbage::Devices(s) => s.is_empty(),
        Garbage::Clips(s) => s.is_empty(),
        Garbage::Lanes(s) => s.is_empty(),
        Garbage::Sources(s) => s.is_empty(),
        Garbage::Segment(s) => s.is_none(),
        Garbage::Ring(r) => r.is_none(),
        Garbage::KeyChanges(k) => k.is_none(),
        Garbage::SignatureChanges(s) => s.is_none(),
        Garbage::State(_) | Garbage::Placements(_) | Garbage::Scenes(_) => false,
    }
}

#[cfg(feature = "testing")]
pub mod cycle;
