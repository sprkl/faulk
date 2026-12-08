//! The track graph (MO-3, `docs/specs/02-decoupage-mvp.md` § 2.3 and § 2.5): renders the
//! tracks of the engine [`State`], each through its chain of devices, and sums them into
//! the master.
//!
//! # A block
//!
//! [`crate::engine::Engine::render`] renders one block after `begin_block` applied the rt
//! messages, with the segments the clock cut it in ([`BlockClock`]):
//!
//! 1. every track, in slot order (the tracks other tracks listen to first, below > Sidechain):
//!    a track with no enabled device is **empty** and costs a
//!    slot visit, nothing else (no buffer cleared, no mixing). Otherwise the track's scratch
//!    is cleared, its live notes are routed to it (offset 0 of the block: a live event
//!    carries no time), its schedule, or its launched clip ([`crate::clip_player`], CL-2), is
//!    read ([`crate::events`], MO-4), and its chain runs
//!    once per **sub-block** (a segment of the clock, cut again when the events of the
//!    track fill its sink: a sub-block never crosses a loop wrap), in slot order: a **MIDI effect** turns the current note
//!    stream into its own output, which becomes the stream (only its notes: CT-5); the
//!    **first** enabled **instrument** receives the stream and writes the sound (a second
//!    one is ignored: the project allows one); an **audio effect** transforms the sound in
//!    place; a disabled device is bypassed. The track is then summed into the output with
//!    its mix. The slot order is the chain order: the project keeps CT-5's (MIDI effects,
//!    instrument, effects); a device placed elsewhere runs where it is (an effect before
//!    the instrument transforms silence, a MIDI effect after it feeds nothing).
//!
//!    The voice ids a MIDI effect writes are its own (CT-5): when a MIDI effect or an
//!    instrument is inserted, removed, enabled or disabled, the instrument would never
//!    receive the note-offs of the notes it holds under the old stream (or while it was
//!    bypassed), so the next rendered block of the track starts with an `AllNotesOff`
//!    before its live notes. The ids need no other remapping: the output of a MIDI effect
//!    replaces the stream (two streams are never merged), and the live input and a
//!    schedule use separate ranges ([`crate::events::SCHEDULE_FIRST_VOICE`]);
//! 2. every **retiring** track (below), with a target of silence;
//! 3. the master's chain of effects over the sum (#364): `run_chain` over the whole block, as
//!    a track's chain but with no note stream; then the master's strip. The master's meter
//!    and the export read after the strip, so after the chain.
//!
//! One stereo scratch serves every track, since they render one after another: the
//! buffers of the graph are allocated once, by [`crate::engine::channel`], off the audio
//! path.
//!
//! # Mix
//!
//! The strips (a track's, the master's), their pan law and their timed parameters are the
//! mixer's ([`crate::mixer`], MX-1): a track's level on each channel is
//! `audible × gain × balance(pan)`, `audible` being false when the track is muted or when
//! another track is soloed and this one is not (solo is cumulative: every soloed track
//! plays). The track is mixed into the sum sub-block by sub-block, right after its chain,
//! with the timed gain, pan and mute its schedule addresses to the strip
//! ([`crate::mixer::MIXER_SLOT`]); the master's strip applies over the sum with those of
//! the master's schedule ([`State::set_master_schedule`]).
//!
//! Every change a message makes moves by a linear ramp of [`FADE_SECONDS`] (the smoothing
//! rule of CT-5: a new target starts a new ramp from the current value), the master's too,
//! so that a gain, a pan, a mute or a solo never jumps; a timed gain or pan is exact.
//!
//! # Fades in and out
//!
//! A new track's levels start at 0: it **fades in** over [`FADE_SECONDS`] from its first
//! block, rendered or not: a block in which a track renders nothing (no device sounds, no
//! clip plays or waits: an audio track without a device before its first launch, an empty
//! MIDI track) moves its strip's ramps on as a block of silence would
//! ([`crate::mixer::Mixer::advance`], #759). A track's strip therefore never depends on
//! whether a device kept it rendered, for what messages, faders and lanes set (a timed
//! strip value of a track's schedule, which no host sends yet, is read only while the track
//! renders): one that exists 5 ms before the transport starts (the
//! export's pre-roll, a project already open) starts at its levels, the only fade at the
//! start of its audio clip being the clip player's own, and a mute, solo or fader change made
//! while it renders nothing ramps from when it was made. A track that leaves its slot
//! (`TrackRemove`, a `TrackPut` on an occupied slot, every track of the old state on a
//! `Reset`) is not sent to the garbage by `apply`: it joins the **retiring** list, an intrusive list linked through
//! [`TrackGraph`] (moving a `Box`: no allocation, no bound), and **fades out**: it keeps
//! rendering, with a target of silence, until both its levels are 0 and still. It is then
//! unlinked and pushed on the **retire ring**, which the prepare side drains
//! (`Preparer::collect`) and frees. When that ring is full, the track stays in the list,
//! silent and no longer rendered, and is pushed again at the next block: nothing is lost,
//! nothing is freed on the audio thread.
//!
//! The retire ring is not the garbage ring: the garbage ring's bound (one item per rt
//! message, CT-3) holds what `apply` returns, and a fade that ends in a render is not an rt
//! message.
//!
//! # Device fades
//!
//! A device switched on or off, removed or replaced while its chain is heard fades over
//! [`FADE_SECONDS`] too (#233), so that a chain never jumps. Each instrument and audio effect
//! has a `fade` in `[0, 1]` ([`DeviceEntry::fade`]), moving linearly toward 1 while it is
//! enabled and toward 0 otherwise. A slot where it moves runs as a blend of the signal
//! entering the slot (`dry`) and the device's output: `dry + fade × (wet − dry)`. A settled
//! device costs nothing more: at 1 it runs in place, at 0 it is skipped.
//!
//! - A device fading out (switched off) receives no event: an instrument's voices and an
//!   effect's tail ring down under the fade; at 0 it is reset, so nothing of it comes back
//!   when it is switched on again. Switched on again before 0, it fades back up from where it
//!   is, tail included.
//! - A device that leaves its slot (`DeviceRemove`, a `DevicePut` on an occupied slot) joins
//!   the chain's **outgoing** list ([`Outgoing`], at most [`OUTGOING_ROOM`]) and keeps
//!   running at that slot, with no event. A **replaced** one runs over the same `dry` signal
//!   as its replacement, its difference added with its falling fade: a crossfade, exact for
//!   two devices that give the same output. A **removed** one runs in series **before** the
//!   device now in the slot (#800), the signal moving from its output back to its input with
//!   its falling fade: the devices after it, moved one slot toward the head (`DeviceMove`),
//!   keep receiving its output while it fades, so their input never jumps. A device moved
//!   toward the tail into a slot where a removed one fades out was in front of it: the
//!   removed one moves one slot further, so that it stays after it (it may then fade out one
//!   past the chain's last slot). A device that moves takes the ones it replaced with it, and,
//!   toward the head, the removed ones in front of it. At 0 it goes to the retire ring (a full ring keeps it,
//!   silent, for the next block), as a retiring track does.
//! - A MIDI effect has no sound of its own and does not fade: its change releases the
//!   instrument's notes, which the instruments end with their own release.
//! - A change on a chain nobody hears (its strip's levels both at 0: a track not yet faded
//!   in, a muted track) applies at once.
//!
//! Every device of a slot runs once per sub-block: the removed ones first, in series, then
//! the one in the slot and the replaced ones, on the same input.
//!
//! # Sidechain
//!
//! A device may listen to another track for its detection (#952, the Compressor's detection
//! source): [`crate::sidechain`] plans, at the start of a block after a change of the tracks or
//! of a chain, the tracks listened to (the **sources**, in an order where a source comes after
//! the sources it listens to itself), and the block renders them first, then the other tracks
//! in slot order, each track once. Right after its chain, before its strip, a source's block
//! is copied to its buffer; a device that listens to it receives the frames of its sub-block
//! through [`crate::device::Device::process_keyed`], silence when the source has not rendered
//! in this block (gone, past the buffers, a loop) and in a catch-up. With no source the tracks
//! render in slot order, as before: the same samples to the bit.
//!
//! # Latency
//!
//! A device may delay what it outputs ([`crate::device::Device::latency_frames`]: a
//! look-ahead, #159). The graph keeps every track, the master and the metronome on one timing
//! (#749), with buffers prepared off the audio path ([`crate::latency`]):
//!
//! - **A chain's latency** `L` is the sum of the latencies of the devices the chain runs
//!   (enabled or bypassed: a bypassed device keeps its latency, below), saturating. At the
//!   start of each block the graph reads every track's `L`, takes the largest, `T`, and gives
//!   each track a delay `D = T − L` (at most [`crate::msg::limits::MAX_COMPENSATION_FRAMES`]).
//!   A track at a delay of 0 mixes into the sum as before; another one adds its mixed signal to
//!   the compensation ring `D` frames ahead ([`crate::latency::Compensation`]): one ring of
//!   fixed size for every track, whatever the number of distinct delays. The ring's frames of
//!   the block join the sum before the master's chain.
//! - **A change of `D`** (a latency that changed anywhere, a device inserted or removed) moves
//!   the track from its old delay to the new one ([`crate::latency::Route`]): both are fed,
//!   their gains timed so that they cross over [`FADE_SECONDS`] of *output*, so nothing is cut
//!   and nothing heard twice. A change asked during a move waits for its end. A track nobody
//!   hears (silent strip, or not rendered) takes its new delay at once. A latency that switches
//!   within a block is read at the next one.
//! - **A bypassed device keeps its latency**: a device with a latency is wrapped by `prepare`
//!   with a bypass line ([`crate::latency::Latent`]) the slot feeds with the signal entering it
//!   and reads at the device's latency. That delayed signal is the slot's `dry` in a device
//!   fade and the slot's output once the device is off, so a bypass neither combs nor moves
//!   the track. A device fading in from off (a switch on, an insert) holds its fade at 0 until
//!   it ran its latency, so its own reset line is never heard. On the master's chain, a slot's
//!   timing moves by its line's own crossfade (a bypassed device that leaves fades its line
//!   out, from the delayed signal to the undelayed one); on a track's, it switches (below).
//! - **A slot's switch** (#761): on a track's chain, a slot's timing and the track's delay
//!   move at the same frame, so that the track's timing does not move. At each block the
//!   graph reads two latencies of every track's chain: `P`, its slots' timing as it is (a
//!   device heard gives its latency, one not heard its line's tap, an outgoing device that
//!   holds its slot its line's tap), and `W`, the latencies of the devices it runs. `T` is
//!   the largest of every track's `W` and `P` (and, while a slot's timing shrinks over several
//!   blocks, of the chain's timing before it began, so that `T` moves once), and the delay
//!   goes to `D = T − P`. The first slot whose timing is not its device's latency (a device
//!   inserted, a bypassed device whose latency changed, a holder) switches at the block's
//!   first frame, when the delay does not move: its line's tap jumps
//!   ([`crate::latency::Delay::jump`]) and the delay jumps by the opposite amount
//!   ([`crate::latency::Route::snap`]). A timing longer by `Δ` **pauses** what follows the
//!   slot (the next slots, their strip lines and event lines, the mix and the ring) for `Δ`
//!   frames of the chain: those are frames it already ran, and the delay's old frames fill
//!   that time in the output. A timing shorter by `Δ` makes what follows the slot **catch
//!   up** the frames it never received, read back from the slot's bypass line and strip line
//!   ([`crate::latency::Delay::read_back`]), run through the next slots, their strip lines
//!   and the mix, and added by the delay before the block's frames
//!   ([`crate::latency::Route::add_back`]), at most a block's worth a block (a removal of
//!   more takes several blocks, each exact). So every device after the slot sees its input
//!   unbroken, and a slot whose device is transparent (a Ceiling below its ceiling) leaves
//!   the track's signal the same, to the sample. A device with a latency that leaves a slot
//!   where no device takes its line **holds** the slot's timing: it fades its own output into
//!   its line (its fade, at the old timing), then switches (at once when that line has no
//!   delay: a Compressor without look-ahead, #838). An audio effect without a line moved into
//!   its slot from behind it (toward the head, #838) runs **behind** the removed holder: it
//!   receives the holder's output, the slot's old timing, and the switch treats it as what
//!   follows the slot (it catches up with the next slots), so its input never jumps and its
//!   tail goes on. Any other device put or moved in its slot meanwhile (one with a line,
//!   whose own timing would add to the holder's; one moved toward the tail, which was in
//!   front of it; one put there) runs unheard and fades in once the holder is gone. A device put heard on its
//!   first frame (a chain nobody heard) takes its timing at once. A track nobody hears (or not
//!   rendered) takes every slot's timing at once; the panic cut ends a switch under way.
//!   Limit: the values the switched slot's event line holds for the frames a catch-up runs
//!   land at the next sub-block, up to a block after their sound (values a line drops, there
//!   or in a paused sub-block, are sent again by their lanes).
//!   Fallbacks to the slot's own crossfade, as before: a capped delay (`T − P` beyond
//!   [`crate::msg::limits::MAX_COMPENSATION_FRAMES`]), and a device that takes notes run after
//!   the slot (its notes would not pause). **On the track that holds the longest chain**, a
//!   change moves `T`: every track's delay moves together, one crossfade of [`FADE_SECONDS`]
//!   from the same block (a longer `W` raises `T` at once, the slot switching once its own
//!   delay grew; a shorter one lowers `T` once the slot switched). That crossfade blends two
//!   copies of the mix `L` frames apart: on a held tone it dips by what any such crossfade
//!   does (3.9 % of a 220 Hz sine across 240 frames, measured), and drums sound doubled within
//!   it; that is the limit. A device moved to another slot (`DeviceMove`, #800: an edit in the middle of a
//!   chain, through the commands) takes its lines with it (they live in its
//!   [`crate::latency::Latent`]): its timing, its strip line and its event line go on, and the
//!   values waiting for it in the lines before it follow it to its new slot. Into the slot of
//!   a holder, a device without a line moves behind it (above, #838); for one with a line the
//!   device built again by `prepare` goes instead (held, then faded in, as a device put there
//!   is) and the moved one fades out where it was (#800, as before). The fades of a removed
//!   device in series (above) are for the devices without a line; one with a line leaves
//!   through its line, in front of an audio effect without a line in its slot (#838: on the
//!   master's chain that effect hears the line's crossfade to the undelayed signal instead of
//!   the undelayed signal at once), in parallel with any other device there, as before. In
//!   front of such an effect, the removed devices of its slot (in series, through their
//!   line) run in the order they left, the order the chain ran them in; a holder's catch-up
//!   runs the ones that left after it, the device behind and the ones it replaced.
//!   Limit: the values of the device behind a holder are not delayed by the holder's line
//!   (it handed them on as it left, #765): until the slot switches they land up to the
//!   holder's latency before their sound.
//! - **The master's** chain latency `M` delays the whole sum; **the metronome** is delayed by
//!   `T + M` (a crossfaded [`crate::latency::Delay`]), so a click stays on its beat.
//! - **The strip waits for its sound** (#758): a chain's output at a frame is what entered it
//!   `L` frames earlier, so behind a chain with a device with a latency the strip's levels
//!   (gate × gain × pan, its timed values and its fades alike) are written frame by frame
//!   ([`crate::mixer::Mixer::levels_into`]) and delayed before they multiply the sound: through
//!   the strip line of each such device ([`crate::latency::Bypass`]), which **follows** the
//!   device's bypass line (the same taps and crossfades over the same frames,
//!   [`crate::latency::Delay::follow`]), so the levels move with the slot's timing; a slot not
//!   run passes them through, and an outgoing device's strip line goes to no delay over the
//!   fade that takes its timing out of the chain. A device put in the place of one with the
//!   same line takes its strip line too, the old one leaving without it. The master's levels
//!   wait for `T` as well (the sum reaches the master that late, a line of the graph, which
//!   takes its history from its first level when `T` grows from 0, so it moves at once) and for
//!   `M`. A track is silent, for the moves, for its retirement and for a change of its chain,
//!   only once its delayed levels are; an outgoing device stays until its strip line is at rest;
//!   a track no longer rendered clears its strip lines. A chain whose devices with a latency
//!   all pass through (a latency of 0) mixes as before. Limits: a heard
//!   device whose latency jumps (its own business, a Ceiling fades itself out meanwhile) is
//!   followed over its bypass line's crossfade; the master's line, primed with one level,
//!   approximates the levels of the `T` frames before (exact while they held still); the panic
//!   cut leaves the strip lines (levels, not sound).
//! - **The values of the devices wait for their sound too** (#765): an effect after a device
//!   with a latency receives sound that entered the chain that much earlier, so the values of
//!   its parameters (a lane's, a schedule's: dated at transport time, as before) go through
//!   the **event line** of every device with a latency before it ([`crate::latency::Events`],
//!   in its [`crate::latency::Bypass`]), each handing them on by the delay its bypass line
//!   reads that sub-block ([`crate::latency::Timing::delay`]: none for a slot not run; during
//!   a crossfade the new tap at once, a parameter is not blended: a shorter delay hands on at
//!   once, in order, what it skips, a longer one holds the parameter for the difference).
//!   `run_chain` takes each device's values from the sink before the first such device, then
//!   from what the last line handed on ([`Carry`]). An instrument's or a MIDI effect's values
//!   keep to its notes, which are not delayed: they pass at once. The master's effects receive
//!   the sum `T` frames late: their values first wait `T` in the master's event line
//!   ([`Graph::master_event_line`]; a longer `T` starts at once, as the tracks' moves do),
//!   then go through the master chain's lines. Messages: a gesture (`ParamSet`) forgets the
//!   values of its parameter still waiting (none of them lands after it); a device put in a
//!   slot or removed forgets the values waiting for that slot (they were the old device's;
//!   its lanes send again); a device with a latency that leaves its chain hands on what its
//!   line holds, after what waits in the next line before their slot (they are newer), dated
//!   their age ago on that line's clock, or to their device at once ([`hand_on`]; one a
//!   full line refuses goes to its device at once and its lanes send again); a device
//!   put in the place of one with the same line takes its event line. A full line (more than
//!   [`crate::latency::DEVICE_EVENTS`] values, [`crate::latency::MASTER_EVENTS`] for the
//!   master's, waiting at once) gives a newer value of a parameter to the newest one waiting
//!   (the last 64), else hands its oldest out early, else drops it: the lanes of a device
//!   whose value was dropped send their value again ([`crate::latency::Lost`]), so a
//!   parameter never stays on a value older than its lane's (a schedule's value is not sent
//!   again). Limits: a line is run only while its track renders (its values then wait); the
//!   panic cut, a stop, a seek and a loop jump leave the lines (values, not sound); a live
//!   gesture applies at once, as before.
//! - **The report**: `T + M`, the device latency of what is heard
//!   ([`Graph::latency`], the feedback's `latency_frames`).
//!
//! Track meters read before the compensation: they lead the sound by the track's `D`.

use rtrb::{Producer, PushError};

use crate::automation::{LANE_ROOM, MasterLanes, NO_LANE, TrackLanes};
use crate::clip_player::{Env, HANDOVER_ROOM, Handover, Owner};
use crate::device::{
    AudioIo, BlockCtx, DeviceRole, DeviceSetup, Event, EventBuffer, Key, Transport, VoiceId,
};
use crate::devices::clip_player::{self as audio_clips, AudioPlayer};
use crate::engine::{Clip, DeviceEntry, Lane, Leave, Paged, State, Track};
use crate::events::{NOTE_ROOM, PARAM_CHUNK, Read, Schedule, Sink};
use crate::latency::{Compensation, Delay, Events, Lost, MASTER_EVENTS, Route, Timing, Way};
pub use crate::mixer::mix_levels;
use crate::mixer::{MIXER_SLOT, Mixer, timed};
use crate::msg::{DeviceSlot, LiveEvent, MsgError, ParamId, TrackKind, TrackMeter, TrackSlot};
use crate::sidechain::{KeyIn, Keys};
use crate::time::{Quantize, Tempo, Tick};
use crate::transport::Segment;

/// Duration of a track's fade in or out, and of every change of a level, in seconds.
pub const FADE_SECONDS: f64 = 0.005;

/// Slots of the retire ring: retired tracks and devices waiting for the prepare side.
pub const RETIRE_RING_CAPACITY: usize = 4096;

/// Outgoing devices one chain holds at most (#233): a device leaving a chain that already
/// has this many fading out goes to the garbage at once (a hard cut, as before #233). One
/// edit can still rebuild many devices (a MIDI effect inserted near the head of its band
/// rebuilds the MIDI effects after it, `commands::engine_msgs`; the other devices move,
/// #800), so the room covers a chain of 32 devices changed at once (beyond, the last ones
/// cut). It bounds the extra device runs of a chain
/// to 32 per block for one fade, and its cost in the worst case of the engine's tables
/// (`tests/it/msg.rs`: 256 bytes a track, 2 MiB for 4 096 tracks counted twice) fits the budget.
pub const OUTGOING_ROOM: usize = 32;

/// The longest delay of the metronome (#749): the longest a track is given; beyond, the clicks
/// are delayed by this much.
pub const CLICK_LINE_FRAMES: u32 = crate::msg::limits::MAX_COMPENSATION_FRAMES;

/// What the audio side hands back through the retire ring once its fade is over: a track
/// that left its slot, or a device that left its chain (#233).
#[derive(Debug)]
pub enum Retired {
    Track(Box<Track>),
    Device(Box<DeviceEntry>),
}

/// Which outgoing devices fade out at a slot ([`Outgoing::sounds_at`]).
#[derive(Clone, Copy, Debug, Default)]
struct Sounds {
    series: bool,
    parallel: bool,
    front: bool,
}

/// Which of a slot's outgoing devices that leave through their output or their line
/// [`fade_out_at`] runs (#838).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Stage {
    /// Every one, in parallel with the device in the slot.
    All,
    /// The `k`-th of the list only, removed with a line ([`Leave::Front`]): in front of
    /// the device in the slot, over the signal as it is there ([`removed_in_order`]).
    At(usize),
    /// The others, in parallel with the device in the slot, behind the front ones.
    Rest,
}

impl Stage {
    fn runs(self, k: usize, e: &DeviceEntry) -> bool {
        match self {
            Stage::All => true,
            Stage::At(at) => k == at,
            Stage::Rest => e.leave != Leave::Front,
        }
    }
}

/// Whether a device goes behind the devices removed with a line from its slot that are in
/// front of it ([`Leave::Front`], #838): an audio effect without a line. One with a line
/// keeps its own timing in the slot, which the outgoing ones' timing would add to (they stay
/// in parallel, its line held until they are gone, #761).
fn goes_behind(e: &mut DeviceEntry) -> bool {
    e.device.descriptor().role == DeviceRole::Effect && e.device.bypass().is_none()
}

/// Whether an outgoing device holds its slot's timing (#761): one with a line that left a
/// track's slot where no device took its line.
fn holds(e: &mut DeviceEntry) -> bool {
    e.device.bypass().is_some_and(|b| b.hold && !b.glide)
}

/// A chain's outgoing devices (#233, module doc > Device fades): removed or replaced while
/// the chain was heard, each fading out at the slot it held. A fixed array of at most
/// [`OUTGOING_ROOM`] boxes, packed at its start (moving a `Box`: no allocation). An array in
/// the chain rather than a link in every [`DeviceEntry`]: the worst case of the engine's
/// tables counts every device slot of every track (`tests/it/msg.rs`), where a link would cost
/// more than the room does.
#[derive(Debug)]
pub struct Outgoing {
    devices: [Option<Box<DeviceEntry>>; OUTGOING_ROOM],
    len: usize,
}

impl Default for Outgoing {
    fn default() -> Self {
        Self::new()
    }
}

impl Outgoing {
    pub const fn new() -> Self {
        Outgoing {
            devices: [const { None }; OUTGOING_ROOM],
            len: 0,
        }
    }

    /// The devices, packed (#952: the plan of the sources reads their keys).
    pub(crate) fn entries(&self) -> &[Option<Box<DeviceEntry>>] {
        &self.devices[..self.len]
    }

    /// Devices fading out or waiting for room in the retire ring.
    pub fn len(&self) -> usize {
        self.len
    }

    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    /// The devices, packed.
    fn iter_mut(&mut self) -> impl Iterator<Item = &mut DeviceEntry> {
        self.devices[..self.len]
            .iter_mut()
            .flatten()
            .map(|e| &mut **e)
    }

    /// Takes `entry` (disabled, its `slot` set); gives it back when the room is full.
    pub(crate) fn push(&mut self, entry: Box<DeviceEntry>) -> Result<(), Box<DeviceEntry>> {
        match self.devices.get_mut(self.len) {
            Some(free) => {
                *free = Some(entry);
                self.len += 1;
                Ok(())
            }
            None => Err(entry),
        }
    }

    /// The devices fading out at `slot` go one slot further (#800, module doc > Device
    /// fades): a device moved toward the tail into `slot` was in front of them.
    /// One that holds its slot's timing (#761) stays: it leaves through its line.
    pub(crate) fn shift_after(&mut self, slot: u16) {
        for e in self.iter_mut() {
            if e.slot == slot && !holds(e) {
                e.slot = slot.saturating_add(1);
            }
        }
    }

    /// The devices fading out at `from` follow the device that leaves it for `to` (#800,
    /// module doc > Device fades): the ones it replaced (in parallel) always, the removed ones
    /// (in series, in front of it) when it moves toward the head; with `replaced_only` (a move
    /// toward the tail) the removed ones stay, still in front of it. They go after the ones
    /// already fading out at `to`, which were in front of them. One that holds its slot's
    /// timing (#761) stays.
    pub(crate) fn follow(&mut self, from: u16, to: u16, replaced_only: bool) {
        let mut i = 0;
        let mut left = self.len;
        while i < left {
            let hit = self.devices[i].as_deref_mut().is_some_and(|e| {
                e.slot == from && !(replaced_only && e.leave == Leave::Series) && !holds(e)
            });
            if hit {
                if let Some(e) = self.devices[i].as_deref_mut() {
                    e.slot = to;
                }
                // To the end of the packed list, the order of the others kept (no
                // allocation: a rotation of at most `OUTGOING_ROOM` boxes).
                self.devices[i..self.len].rotate_left(1);
                left -= 1;
            } else {
                i += 1;
            }
        }
    }

    /// The devices removed with a line from `slot` and still fading out there go in front
    /// of the device without a line moved into it from behind them (#838,
    /// [`Leave::Front`]); `run_chain` puts them there only for such a device.
    pub(crate) fn put_in_front(&mut self, slot: u16) {
        for e in self.iter_mut() {
            if e.slot == slot && e.leave == Leave::Lined {
                e.leave = Leave::Front;
            }
        }
    }

    /// Whether a device still fading out sits at `slot`: one removed (in series), one
    /// replaced (in parallel), one removed with a line (through its line, in front of a
    /// device without a line in the slot, #838; in parallel otherwise).
    fn sounds_at(&self, slot: usize) -> Sounds {
        let mut at = Sounds::default();
        for e in self.devices[..self.len].iter().flatten() {
            if usize::from(e.slot) == slot && e.fade > 0.0 {
                match e.leave {
                    Leave::Series => at.series = true,
                    Leave::Front => at.front = true,
                    Leave::Parallel | Leave::Lined => at.parallel = true,
                }
            }
        }
        at
    }

    /// The outgoing device that holds `slot`'s timing (#761), if any: one with a line that
    /// left a track's slot where no device took its line, still there.
    pub(crate) fn holder_at(&mut self, slot: usize) -> Option<&mut DeviceEntry> {
        for e in self.devices[..self.len].iter_mut().flatten() {
            let e = &mut **e;
            if usize::from(e.slot) == slot
                && e.fade > 0.0
                && e.device.bypass().is_some_and(|b| b.hold && !b.glide)
            {
                return Some(e);
            }
        }
        None
    }

    /// Ends every fade at once (the panic cut, once the output is silent): the devices
    /// leave at the next sweep.
    pub(crate) fn end(&mut self) {
        for e in self.iter_mut() {
            e.fade = 0.0;
        }
    }

    /// Hands every device whose fade is over to the retire ring; one that finds the ring
    /// full stays, silent, and is pushed again at the next sweep. A device whose slot is
    /// beyond the chain's `slots` (a chain the list outlived; one past its last slot is still
    /// run, #800) is never run again: its fade ends here.
    fn sweep(&mut self, retired: &mut Producer<Retired>, slots: usize) {
        let mut kept = 0;
        for i in 0..self.len {
            let Some(mut entry) = self.devices[i].take() else {
                continue;
            };
            if usize::from(entry.slot) > slots {
                entry.fade = 0.0;
            }
            // A device with a latency stays until its strip line is back at no delay (#758):
            // that line may finish after the device's own fade (it waits for a crossfade under
            // way, or starts after the slot left its chain).
            let strip_moves = entry.device.bypass().is_some_and(|b| !b.strip.at_rest());
            if entry.fade <= 0.0 && !strip_moves {
                match retired.push(Retired::Device(entry)) {
                    Ok(()) => continue,
                    Err(PushError::Full(Retired::Device(back))) => entry = back,
                    Err(PushError::Full(other)) => {
                        // Unreachable: the ring gives back what it was given. Leaked rather
                        // than freed on the audio thread.
                        core::mem::forget(other);
                        continue;
                    }
                }
            }
            self.devices[kept] = Some(entry);
            kept += 1;
        }
        self.len = kept;
    }
}

/// Most note events a track's chain receives in a sub-block ([`crate::events`]): the live
/// block and its releases, the release of a jump, and the schedule's room. A MIDI effect's
/// output is sized from it (`MidiOutput::capacity`), whatever the size of the tables the
/// schedule reads: a sub-block is cut when its room is full (MO-4). Chained MIDI effects
/// that multiply their notes beyond it meet CT-5's overflow safety net.
pub const TRACK_INPUT_EVENTS: usize = NOTE_ROOM;

/// Sounding notes of an edited clip that a track ends by their own note-off at the next
/// block ([`TrackGraph::end_note`], CL-3): more than this fall back on a release of every
/// note of the track.
pub const ORPHAN_ROOM: usize = 64;

/// Frames a fade lasts at `sample_rate` (at least 1).
pub fn fade_frames(sample_rate: f32) -> u32 {
    let frames = (FADE_SECONDS * f64::from(sample_rate)).round();
    if frames.is_finite() && frames >= 1.0 {
        frames.min(f64::from(u32::MAX)) as u32
    } else {
        1
    }
}

/// The largest gain reduction a meter reports, in decibels (a bound for the page's scale).
const MAX_REDUCTION_DB: f32 = 60.0;

/// A meter accumulated between two reports (MO-5): the peak and the sum of squares of each
/// channel. No allocation: four floats.
#[derive(Clone, Copy, Debug, Default)]
pub struct MeterAcc {
    peak: [f32; 2],
    squares: [f32; 2],
    /// The largest gain reduction a device of the strip reported at the end of a block of the
    /// period, in decibels (#469).
    reduction: f32,
}

impl MeterAcc {
    /// Adds one sample of channel `i` (already scaled by the fader). A non-finite sample
    /// stays out of both the peak and the sum of squares.
    #[inline]
    pub(crate) fn push(&mut self, i: usize, sample: f32) {
        let a = sample.abs();
        // Below 1e-18 (-360 dB) a sample is silence for a meter, and squaring it would be a
        // denormal on every sample of a decaying tail.
        if a.is_finite() && a > 1e-18 {
            self.peak[i] = self.peak[i].max(a);
            self.squares[i] += a * a;
        }
    }

    /// Keeps the largest gain reduction of the period; a negative or non-finite one counts as none.
    #[inline]
    pub(crate) fn note_reduction(&mut self, db: f32) {
        if db.is_finite() && db > self.reduction {
            self.reduction = db.min(MAX_REDUCTION_DB);
        }
    }

    /// Adds a block of the two channels.
    fn add(&mut self, left: &[f32], right: &[f32]) {
        for s in left {
            self.push(0, *s);
        }
        for s in right {
            self.push(1, *s);
        }
    }

    /// The meter over `frames` frames, then a fresh period.
    pub(crate) fn take(&mut self, frames: u32) -> TrackMeter {
        let n = frames.max(1) as f32;
        let m = TrackMeter {
            peak_l: self.peak[0],
            peak_r: self.peak[1],
            rms_l: (self.squares[0] / n).sqrt(),
            rms_r: (self.squares[1] / n).sqrt(),
            gain_reduction_db: self.reduction,
        };
        *self = MeterAcc::default();
        m
    }
}

/// What the graph keeps in a track: its two levels and, while it retires, the next track of
/// the retiring list.
#[derive(Debug)]
pub struct TrackGraph {
    /// The track's strip: gain, pan, mute and solo as two ramps ([`crate::mixer`], MX-1).
    mixer: Mixer,
    /// The chain's note stream changed (a MIDI effect or an instrument inserted, removed,
    /// enabled or disabled): the next rendered block releases every note of the track
    /// first.
    release: bool,
    /// Notes of an edited clip that no table can end any more, as `voice | key << 24`: the
    /// next rendered block ends each with its own note-off, the live notes untouched.
    orphans: [u32; ORPHAN_ROOM],
    orphan_len: usize,
    /// The tick-dated events the graph plays on the track ([`crate::events`], MO-4). No
    /// message fills it (the automation is read from its lanes, [`crate::automation`]);
    /// tests set it off the audio path ([`TrackGraph::set_schedule`]). It is silent while the track's clip player runs: it
    /// plays the track's arrangement, a launched clip or has a launch to take
    /// ([`crate::clip_player`], CL-2, [`crate::arrangement`], AR-2).
    schedule: Option<Box<Schedule>>,
    /// The track's meter since the last report, after its fader (MO-5).
    meter: MeterAcc,
    /// The first of the track's automation lanes, linked at every block
    /// ([`crate::automation::link`]), and how many are linked.
    pub(crate) lanes: u32,
    pub(crate) lane_count: u32,
    /// The tick the next clock segment starts at when the playhead moves on without a jump
    /// (`None` after a stopped block): a jump gives the parameters back to the lanes.
    lane_expect: Option<Tick>,
    /// The bits of the playhead and the cue count the lanes were last applied at while the
    /// clock is stopped (`None` while it runs): a stop or a seek changes it and gives the
    /// parameters back to the lanes.
    stopped_at: Option<(u64, u64)>,
    /// The devices that left the track's chain while it was heard, fading out (#233).
    outgoing: Outgoing,
    /// How the track reaches the sum through the compensation ring (#749, module doc >
    /// Latency).
    route: Route,
    /// The latency of the track's chain at the start of the last block, in frames: its slots'
    /// timing as it is (`P`, module doc > Latency).
    latency: u32,
    /// The latency its chain moves toward (`W`): every run device's own (#761).
    wanted: u32,
    /// The first slot whose timing differs from its device's, read with the latencies (#761).
    step: Option<Step>,
    /// A slot's switch under way (#761).
    switch: Switch,
    /// While a slot's timing shrinks over several blocks (#761): the chain's timing before it
    /// began, which the tracks' latency `T` keeps until it ends, so that it falls once.
    shrink: u32,
    /// The block the track last rendered in (#952): once per block, whatever the order.
    pub(crate) rendered_at: u64,
    next: Option<Box<Track>>,
}

/// A slot whose timing differs from its device's latency (#761, module doc > Latency): an
/// in-chain device not heard whose line's tap is not its latency, or an outgoing device that
/// holds its slot and has faded its own output into its line (`holder`, toward 0).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Step {
    slot: u16,
    from: u32,
    to: u32,
    holder: bool,
}

/// A slot's switch under way on a track's chain (#761, module doc > Latency).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct Switch {
    /// Frames the chain after `slot` still pauses for (its timing grew by that much).
    pause: u32,
    /// Frames the chain after `slot` catches up at the next render (its timing shrank by that
    /// much), read from `back` frames ago on in the slot's lines (the holder's when `holder`).
    catch: u32,
    back: u32,
    slot: u16,
    holder: bool,
}

impl Switch {
    /// Whether a pause or a catch-up is under way.
    fn busy(&self) -> bool {
        self.pause > 0 || self.catch > 0
    }
}

impl TrackGraph {
    /// A new track's: both levels at 0, so that it fades in.
    pub const fn new() -> Self {
        TrackGraph {
            mixer: Mixer::new(),
            release: false,
            orphans: [0; ORPHAN_ROOM],
            orphan_len: 0,
            schedule: None,
            meter: MeterAcc {
                peak: [0.0; 2],
                squares: [0.0; 2],
                reduction: 0.0,
            },
            lanes: NO_LANE,
            lane_count: 0,
            lane_expect: None,
            stopped_at: None,
            outgoing: Outgoing::new(),
            route: Route::at(0),
            latency: 0,
            wanted: 0,
            step: None,
            switch: Switch {
                pause: 0,
                catch: 0,
                back: 0,
                slot: 0,
                holder: false,
            },
            shrink: 0,
            rendered_at: 0,
            next: None,
        }
    }

    /// The devices that left the track's chain and still fade out (#233).
    pub(crate) fn leaving(&self) -> &Outgoing {
        &self.outgoing
    }

    /// The latency of the track's chain at the start of the last block, in frames (#749).
    pub fn latency(&self) -> u32 {
        self.latency
    }

    /// The delay the track is given to align it with the others, or moves toward (#749).
    pub fn delay(&self) -> u32 {
        self.route.delay()
    }

    /// Whether the track's delay moves by a crossfade (#749, tests).
    pub fn delay_moving(&self) -> bool {
        self.route.moving()
    }

    /// Whether a slot's switch is under way: what follows the slot pauses or catches up (#761,
    /// tests).
    pub fn switching(&self) -> bool {
        self.switch.busy()
    }

    /// Ends a slot's switch under way (#761, the panic cut): no pause, no catch-up.
    pub(crate) fn end_switch(&mut self) {
        self.switch = Switch::default();
        self.shrink = 0;
    }

    /// The devices that left the track's chain and still fade out (#233).
    pub fn outgoing_len(&self) -> usize {
        self.outgoing.len()
    }

    /// Where each device of [`TrackGraph::outgoing_len`] fades out, in the order the chain
    /// runs them within a slot: its slot, whether it was removed (in series) rather than
    /// replaced (#800), and its fade.
    pub fn outgoing_places(&self) -> impl Iterator<Item = (u16, bool, f32)> + '_ {
        self.outgoing.devices[..self.outgoing.len]
            .iter()
            .flatten()
            .map(|e| (e.slot, e.leave == Leave::Series, e.fade))
    }

    /// The track's outgoing list.
    pub(crate) fn outgoing(&mut self) -> &mut Outgoing {
        &mut self.outgoing
    }

    /// A gain lane is gone: the strip takes the fader's gain back.
    pub(crate) fn forget_gain(&mut self) {
        self.mixer.forget_gain();
    }

    /// A pan lane is gone: the strip takes the fader's pan back.
    pub(crate) fn forget_pan(&mut self) {
        self.mixer.forget_pan();
    }

    /// Puts `schedule` on the track and returns the one it replaces (to be freed off the
    /// audio path). When the old one holds notes, the next rendered block releases every
    /// note of the track first, as for a changed chain: nothing would end them.
    pub fn set_schedule(&mut self, schedule: Option<Box<Schedule>>) -> Option<Box<Schedule>> {
        let old = core::mem::replace(&mut self.schedule, schedule);
        // The lane that drove the strip may be gone: the faders take it back.
        self.mixer.forget();
        if old.as_deref().is_some_and(|s| s.held() > 0) {
            self.release = true;
        }
        old
    }

    /// The track's schedule, if any.
    pub fn schedule(&self) -> Option<&Schedule> {
        self.schedule.as_deref()
    }

    /// Releases every note of the track at the next rendered block: the notes a MIDI
    /// effect held under its own voice ids would never get their note-off otherwise.
    ///
    /// It cuts the notes played live too, so it is for the cases that must: a chain that
    /// changed (the instrument that sounded is gone or replaced), the panic cut
    /// (`reset_devices`), a schedule dropped with notes held, and the fallbacks of an edited
    /// clip that have more notes to end than [`ORPHAN_ROOM`] (#443; a limit the memory
    /// budget accepts). An edited clip's notes are otherwise ended one by one with
    /// [`TrackGraph::end_note`], which leaves the live notes alone.
    pub(crate) fn release_notes(&mut self) {
        self.release = true;
    }

    /// Ends the note `(voice, key)` of an edited clip by its own note-off at the next
    /// rendered block (CL-3). With no room left the track releases every note instead.
    pub(crate) fn end_note(&mut self, voice: VoiceId, key: u8) {
        match self.orphans.get_mut(self.orphan_len) {
            Some(slot) => {
                *slot = voice.get() | u32::from(key.min(127)) << 24;
                self.orphan_len += 1;
            }
            None => self.release = true,
        }
    }

    /// Notes that [`TrackGraph::end_note`] can still take before the next rendered block.
    pub(crate) fn orphan_room(&self) -> usize {
        ORPHAN_ROOM - self.orphan_len.min(ORPHAN_ROOM)
    }

    /// Whether a release waits for the next rendered block.
    pub fn releasing(&self) -> bool {
        self.release
    }

    /// The levels (left, right) at the next frame.
    pub fn levels(&self) -> (f32, f32) {
        self.mixer.levels()
    }
}

impl Default for TrackGraph {
    fn default() -> Self {
        Self::new()
    }
}

// ---------------------------------------------------------------- the graph

/// The buffers a track renders in, shared by every track.
struct Scratch {
    left: Box<[f32]>,
    right: Box<[f32]>,
    /// The events of the track's sub-block being rendered.
    sink: Sink,
    /// The events of one device: its parameter values merged with the note stream. It
    /// holds a sub-block's notes and values; for a device that has values and follows a
    /// chained MIDI effect whose output is larger, the values apply through
    /// `Device::set_param` at the sub-block's first frame instead (no note is lost).
    merged: EventBuffer,
    /// The `events_out` given to the devices that write no events.
    unused: EventBuffer,
    /// The buffers of a device fade (#233).
    blend: Blend,
    /// A track's mixed sub-block on its way to the compensation ring (#749).
    post_left: Box<[f32]>,
    post_right: Box<[f32]>,
    /// A sub-block of the strip's levels, frame by frame, on their way through the strip lines
    /// of a chain with a latency (#758).
    strip_left: Box<[f32]>,
    strip_right: Box<[f32]>,
    /// The parameter values of a chain's slots after a device with a latency (#765).
    carry: Carry,
}

/// Values a carry buffer holds (#765): what an event line hands on over one sub-block.
const CARRY_VALUES: usize = crate::latency::DEVICE_EVENTS;

/// The parameter values of the slots after a device with a latency (#765, module doc >
/// Latency): two buffers of values only that take turns as the source of the next slots, each
/// event line of the chain reading the current one and writing the other.
struct Carry {
    bufs: [Sink; 2],
    /// The slots whose values an event line dropped since the chain's lanes last sent again.
    lost: Lost,
}

impl Carry {
    fn try_new() -> Result<Self, MsgError> {
        Ok(Carry {
            bufs: [
                Sink::try_with_capacity(0, CARRY_VALUES)?,
                Sink::try_with_capacity(0, CARRY_VALUES)?,
            ],
            lost: Lost::default(),
        })
    }

    /// Bytes the two buffers take.
    const fn bytes() -> u64 {
        2 * CARRY_VALUES as u64 * size_of::<(DeviceSlot, Event)>() as u64
    }

    /// The values of the source `src` (the chain's sink, or one of the buffers).
    fn source<'a>(&'a self, sink: &'a Sink, src: Src) -> &'a Sink {
        match src {
            Src::Sink => sink,
            Src::Buf(k) => &self.bufs[k & 1],
        }
    }

    /// The source `src` (read), the other buffer (written), the source the written one
    /// becomes, and the lost slots.
    fn split<'a>(
        &'a mut self,
        sink: &'a Sink,
        src: Src,
    ) -> (&'a Sink, &'a mut Sink, Src, &'a mut Lost) {
        let Carry { bufs: [a, b], lost } = self;
        match src {
            Src::Sink => (sink, a, Src::Buf(0), lost),
            Src::Buf(0) => (a, b, Src::Buf(1), lost),
            Src::Buf(_) => (b, a, Src::Buf(0), lost),
        }
    }

    /// The slots whose values an event line dropped since the last call, forgotten.
    fn take_lost(&mut self) -> Lost {
        core::mem::take(&mut self.lost)
    }
}

/// Where the parameter values of a chain's next slots come from (#765).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Src {
    /// The chain's sink, as for every slot before the first device with a latency.
    Sink,
    /// A buffer of [`Carry`]: what an event line handed on.
    Buf(usize),
}

/// The buffers a slot of a chain uses while one of its devices fades (#233, module doc >
/// Device fades): the signal entering the slot, and an outgoing device's output.
struct Blend {
    dry_left: Box<[f32]>,
    dry_right: Box<[f32]>,
    old_left: Box<[f32]>,
    old_right: Box<[f32]>,
    /// The signal entering the slot, delayed by its device's latency (#749).
    late_left: Box<[f32]>,
    late_right: Box<[f32]>,
    /// An outgoing device's own output, blended with its line (#749).
    wet_left: Box<[f32]>,
    wet_right: Box<[f32]>,
}

/// The clock as the graph reads it for one block: the segments TR-1 cut it in (none when
/// stopped), and the position of its first frame.
#[derive(Clone, Copy, Debug)]
pub struct BlockClock<'a> {
    pub running: bool,
    pub segments: &'a [Segment],
    /// The playhead at the block's first frame, in fractional ticks.
    pub position: f64,
    /// The block's first frame since the engine started (the automation's control frames,
    /// [`crate::automation`]).
    pub frame: u64,
    /// The cues the clock has taken ([`crate::transport::Transport::cues`]): a seek while stopped, even to the
    /// tick the playhead stands on, changes it.
    pub cues: u64,
}

/// The render of the graph (module doc), owned by the audio side.
pub struct Graph {
    sample_rate: f32,
    fade: u32,
    max_frames: usize,
    scratch: Scratch,
    /// The master's strip, and the timed parameters it plays ([`crate::mixer`], MX-1).
    master: Mixer,
    /// The `master_schedule_gen` of the state the master strip last read.
    master_gen: u32,
    /// The master's automation lanes, linked at every block (#378).
    pub(crate) master_lanes: MasterLanes,
    /// The output's meter since the last report, after the master and the metronome (MO-5).
    master_meter: MeterAcc,
    /// Voices sounding in the tracks' devices after the last block (MO-5).
    voices: u32,
    retiring: Option<Box<Track>>,
    retiring_len: usize,
    retired: Producer<Retired>,
    /// The devices that left the master's chain while it was heard, fading out (#233).
    master_outgoing: Outgoing,
    /// The audio clip players' scratch (AU-4), shared by the tracks.
    audio_scratch: audio_clips::Scratch,
    /// The ring that delays the tracks to align them (#749).
    compensation: Compensation,
    /// The metronome's delay of `T + M` and its block's clicks (#749).
    click_line: Delay,
    click_left: Box<[f32]>,
    click_right: Box<[f32]>,
    /// The master strip's levels delayed by `T`, the tracks' timing (#758): the sum reaches
    /// the master `T` frames after the transport, whatever its own chain adds.
    master_line: Delay,
    /// The values of the master's effects delayed by `T` (#765): the sum reaches them that
    /// late.
    master_events: Events,
    /// The largest chain latency of the tracks (`T`) and the master's (`M`) at the start of
    /// the last block, in frames.
    track_latency: u32,
    master_latency: u32,
    /// Some track would need a longer delay than [`crate::msg::limits::MAX_COMPENSATION_FRAMES`]:
    /// it gets the limit and is no longer aligned (#749).
    capped: bool,
    /// The detection inputs (#952, module doc > Sidechain).
    keys: Keys,
    /// Blocks rendered: the stamp of the current one (never 0).
    blocks: u64,
}

impl core::fmt::Debug for Graph {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.debug_struct("Graph")
            .field("sample_rate", &self.sample_rate)
            .field("max_frames", &self.max_frames)
            .field("retiring", &self.retiring_len)
            .finish_non_exhaustive()
    }
}

use crate::latency::buffer;

/// The voice id of a live note: its key, plus one (0 is not a voice id).
fn live_voice(pitch: u8) -> Option<VoiceId> {
    VoiceId::new(u32::from(pitch) + 1)
}

impl Graph {
    /// The graph's buffers for blocks up to `setup.max_block_frames`, off the audio path;
    /// `retired` is the retire ring's producer.
    pub(crate) fn try_new(
        setup: &DeviceSetup,
        retired: Producer<Retired>,
    ) -> Result<Self, MsgError> {
        let max_frames = setup.max_block_frames.max(1);
        let sample_rate = if setup.sample_rate.is_finite() && setup.sample_rate > 0.0 {
            setup.sample_rate
        } else {
            48_000.0
        };
        Ok(Graph {
            sample_rate,
            fade: fade_frames(sample_rate),
            max_frames,
            scratch: Scratch {
                left: buffer(max_frames)?,
                right: buffer(max_frames)?,
                sink: Sink::try_with_lane_room(NOTE_ROOM, PARAM_CHUNK, LANE_ROOM)?,
                merged: EventBuffer::try_with_capacity(NOTE_ROOM + PARAM_CHUNK + 1)?,
                unused: EventBuffer::try_with_capacity(1)?,
                blend: Blend {
                    dry_left: buffer(max_frames)?,
                    dry_right: buffer(max_frames)?,
                    old_left: buffer(max_frames)?,
                    old_right: buffer(max_frames)?,
                    late_left: buffer(max_frames)?,
                    late_right: buffer(max_frames)?,
                    wet_left: buffer(max_frames)?,
                    wet_right: buffer(max_frames)?,
                },
                post_left: buffer(max_frames)?,
                post_right: buffer(max_frames)?,
                strip_left: buffer(max_frames)?,
                strip_right: buffer(max_frames)?,
                carry: Carry::try_new()?,
            },
            master: Mixer::unity(),
            master_gen: 0,
            master_lanes: MasterLanes::new(),
            master_meter: MeterAcc::default(),
            voices: 0,
            retiring: None,
            retiring_len: 0,
            retired,
            master_outgoing: Outgoing::new(),
            audio_scratch: audio_clips::Scratch::try_new()?,
            compensation: Compensation::try_new(max_frames)?,
            click_line: Delay::try_new(CLICK_LINE_FRAMES, 0)?,
            master_line: Delay::try_new(CLICK_LINE_FRAMES, 0)?,
            master_events: Events::try_new(MASTER_EVENTS)?,
            click_left: buffer(max_frames)?,
            click_right: buffer(max_frames)?,
            track_latency: 0,
            capped: false,
            master_latency: 0,
            keys: Keys::try_new(max_frames)?,
            blocks: 0,
        })
    }

    /// Bytes the graph's detection inputs take for blocks of up to `max_frames` (#952).
    pub fn key_bytes(max_frames: usize) -> u64 {
        Keys::bytes_for(max_frames)
    }

    /// The tracks, or a chain, changed (#952): the sources are planned again before the next
    /// block.
    pub(crate) fn routing_changed(&mut self) {
        self.keys.changed();
    }

    /// Bytes the graph's latency buffers take for blocks of up to `max_frames` (#749): the
    /// compensation ring, the metronome's line and its block, a fade's delayed dry signal, an
    /// outgoing device's own output, a track's mixed sub-block, the strip's levels and the
    /// master strip's line (#758), and the master's event line and the carry buffers (#765).
    pub fn latency_bytes(max_frames: usize) -> u64 {
        let ring = Compensation::frames_for(max_frames) as u64 * 2 * 4;
        ring + 2 * Delay::bytes_for(CLICK_LINE_FRAMES)
            + 10 * max_frames as u64 * 4
            + Events::bytes_for(MASTER_EVENTS)
            + Carry::bytes()
    }

    /// The device latency of what is heard, in frames (#749, module doc > Latency): the
    /// largest chain latency of the tracks plus the master's, at the start of the last block.
    pub fn latency(&self) -> u32 {
        self.track_latency.saturating_add(self.master_latency)
    }

    /// Reads every chain's latency for the block to come (module doc > Latency): each track's,
    /// the largest of them (`T`) and the master's (`M`). The engine calls it before the
    /// recorder and the graph take the block, so both see the same latency. No allocation.
    pub(crate) fn measure_latency(&mut self, state: &mut State) {
        let mut longest = 0u32;
        let mut shortest = u32::MAX;
        for track in state.tracks.as_mut_slice().iter_mut().flatten() {
            let t = chain_timing(track.devices.as_mut_slice(), &mut track.graph.outgoing);
            let g = &mut track.graph;
            g.latency = t.applied;
            g.wanted = t.wanted;
            g.step = t.step;
            // `T` follows a chain's wanted timing at once when it grows (every track moves
            // together, the slot switching after), and its timing as it is when it shrinks
            // (the slot switches first): #761, module doc > Latency.
            longest = longest.max(t.applied.max(t.wanted).max(g.shrink));
            shortest = shortest.min(t.applied);
        }
        self.track_latency = longest;
        self.master_latency = chain_latency(state.master_devices.as_mut_slice());
        // A track beyond the limit, or the metronome (when it clicks) beyond its line.
        let clicks = state.metronome.enabled
            && longest.saturating_add(self.master_latency) > CLICK_LINE_FRAMES;
        self.capped = clicks
            || longest.saturating_sub(shortest) > crate::msg::limits::MAX_COMPENSATION_FRAMES;
    }

    /// Whether the compensation is capped (#749): a track would need a longer delay than
    /// [`crate::msg::limits::MAX_COMPENSATION_FRAMES`], gets the limit and plays early by the
    /// rest, or the metronome (on) would need more than [`CLICK_LINE_FRAMES`]. Every track
    /// within the limit stays aligned.
    pub fn latency_capped(&self) -> bool {
        self.capped
    }

    /// The master chain's latency at the start of the last block, in frames.
    pub fn master_latency(&self) -> u32 {
        self.master_latency
    }

    /// The panic cut (#749): no sound delayed before it comes back after it. The ring is wiped
    /// (linear in its size, no allocation), the metronome's line hidden. The strip lines and
    /// the master strip's line are kept (#758): they hold levels, not sound, and hiding them
    /// would silence the strips for their delay after the cut.
    pub(crate) fn clear_latency(&mut self) {
        self.compensation.clear();
        self.click_line.clear();
    }

    /// Whether the metronome's line still gives clicks it took (#749): the clicks of a
    /// metronome switched off ring out of it.
    pub(crate) fn clicks_busy(&self) -> bool {
        self.click_line.busy()
    }

    /// The block's metronome buffers, zeroed, for the clicker to add into (#749).
    pub(crate) fn click_buffers(&mut self, frames: usize) -> (&mut [f32], &mut [f32]) {
        let frames = frames.min(self.max_frames);
        let (l, r) = (
            &mut self.click_left[..frames],
            &mut self.click_right[..frames],
        );
        l.fill(0.0);
        r.fill(0.0);
        (l, r)
    }

    /// Adds the clicks of [`Graph::click_buffers`] to `left` and `right`, delayed by the device
    /// latency ([`Graph::latency`]) so that they stay on the music's beat (#749).
    pub(crate) fn add_clicks(&mut self, left: &mut [f32], right: &mut [f32]) {
        let frames = left.len().min(right.len()).min(self.max_frames);
        let (latency, fade) = (self.latency(), self.fade);
        let (cl, cr) = (
            &mut self.click_left[..frames],
            &mut self.click_right[..frames],
        );
        self.click_line.process(cl, cr, latency, fade);
        for (o, c) in left.iter_mut().zip(cl.iter()) {
            *o += *c;
        }
        for (o, c) in right.iter_mut().zip(cr.iter()) {
            *o += *c;
        }
    }

    /// The largest block the graph renders at once (the setup's).
    pub fn max_frames(&self) -> usize {
        self.max_frames
    }

    /// A `Reset` gave the master its default state: the strip takes it back.
    pub(crate) fn reset_master(&mut self) {
        self.master.forget();
    }

    /// A master gain lane is gone: the strip takes the fader's gain back (#378).
    pub(crate) fn forget_master_gain(&mut self) {
        self.master.forget_gain();
    }

    /// A master pan lane is gone: the strip takes the fader's pan back.
    pub(crate) fn forget_master_pan(&mut self) {
        self.master.forget_pan();
    }

    /// The master's levels (left, right) at the next frame.
    pub fn master_levels(&self) -> (f32, f32) {
        self.master.levels()
    }

    /// Whether the strip of `track` (the master's for the master) is heard (#233): its levels,
    /// or the delayed ones still in its strip lines (#758), are not all at 0.
    pub(crate) fn strip_heard(&mut self, state: &mut State, track: TrackSlot) -> bool {
        if track.is_master() {
            let (l, r) = self.master.levels();
            return l != 0.0
                || r != 0.0
                || self.master_line.busy()
                || strip_busy(
                    state.master_devices.as_mut_slice(),
                    &mut self.master_outgoing,
                );
        }
        match state.track_mut(track) {
            Some(t) => {
                let (l, r) = t.graph.levels();
                l != 0.0 || r != 0.0 || strip_busy(t.devices.as_mut_slice(), &mut t.graph.outgoing)
            }
            None => false,
        }
    }

    /// The line that delays the master strip's levels by the tracks' latency (#758, tests).
    pub fn master_strip_line(&self) -> &Delay {
        &self.master_line
    }

    /// Frames of a fade.
    pub fn fade(&self) -> u32 {
        self.fade
    }

    /// Tracks fading out or waiting for room in the retire ring.
    pub fn retiring(&self) -> usize {
        self.retiring_len
    }

    /// Devices that left the master's chain and still fade out (#233).
    pub fn master_outgoing_len(&self) -> usize {
        self.master_outgoing.len()
    }

    /// The master's event line (#765): its effects' values waiting for `T`.
    pub(crate) fn master_events(&mut self) -> &mut Events {
        &mut self.master_events
    }

    /// The master's event line (tests).
    pub fn master_event_line(&self) -> &Events {
        &self.master_events
    }

    /// The master's outgoing list.
    pub(crate) fn master_outgoing(&mut self) -> &mut Outgoing {
        &mut self.master_outgoing
    }

    /// Changes the sample rate the fades and the devices' contexts use.
    pub(crate) fn set_sample_rate(&mut self, sample_rate: f32) {
        if sample_rate.is_finite() && sample_rate > 0.0 {
            self.sample_rate = sample_rate;
            self.fade = fade_frames(sample_rate);
        }
    }

    /// Takes a track that left its slot: it fades out from its current levels. No
    /// allocation: the box is linked at the head of the list.
    pub(crate) fn retire(&mut self, mut track: Box<Track>) {
        track.graph.next = self.retiring.take();
        self.retiring = Some(track);
        self.retiring_len += 1;
    }

    /// Renders one block of `left.len().min(right.len())` frames, at most
    /// [`Graph::max_frames`] (module doc), cut by `clock`'s segments; `live` and `release`
    /// (the live events of the block and whether the live notes must be released) are
    /// delivered at its first frame.
    /// `disk` is the voices' request queue and the disk's counters (AU-3, AU-4).
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn block(
        &mut self,
        state: &mut State,
        clock: &BlockClock<'_>,
        live: &[LiveEvent],
        release: bool,
        disk: (
            &mut crate::audio_source::RequestTx,
            &crate::audio_source::DiskStats,
        ),
        left: &mut [f32],
        right: &mut [f32],
    ) {
        let frames = left.len().min(right.len()).min(self.max_frames);
        let (left, right) = (&mut left[..frames], &mut right[..frames]);
        left.fill(0.0);
        right.fill(0.0);
        // The key in force at the playhead, and where it changes inside the block (#953).
        let (scale, scale_switches) = match state.key_changes.as_deref() {
            Some(map) => {
                let first = map.scale_at(state.scale, clock.position);
                (first, map.switches_in(state.scale, first, clock.segments))
            }
            None => (state.scale, crate::device::ScaleSwitches::NONE),
        };
        // The time-signature changes, held apart from the state for the block (a move of the
        // box, no allocation) so that every device reads them while the graph mutates the
        // rest of the state; put back at the end of the block (#997).
        let signature_table = state.signature_changes.take();
        let ctx = BlockCtx {
            sample_rate: self.sample_rate,
            frames: frames as u32,
            transport: Transport {
                playing: clock.running,
                tempo: state.transport.tempo,
                // The starting signature and the changes (#997): a device reads the
                // section in force by tick, so its grid follows the signature and restarts
                // at each change whatever the cut of the blocks.
                signature: state.transport.signature,
                signature_changes: signature_table
                    .as_deref()
                    .map_or(&[], |table| table.changes()),
                position_ticks: clock.position,
                scale,
                scale_switches,
            },
        };
        let fade = self.fade;
        let mut voices = 0u32;
        let any_solo = state.tracks.as_slice().iter().flatten().any(|t| t.solo);
        // The chains' latencies at the start of the block ([`Graph::measure_latency`]).
        let longest = self.track_latency;
        let quantize = state.transport.launch_quantize;
        let start_signature = state.transport.signature;
        let signature_changes = signature_table.as_deref();
        crate::automation::link(
            &mut state.tracks,
            &mut state.lanes,
            &mut self.master_lanes,
            &state.master_devices,
        );
        let clips = &mut state.clips;
        let lanes = &mut state.lanes;
        let tempo = state.transport.tempo;
        let mut aio = audio_clips::Io {
            sources: &state.sources,
            tx: disk.0,
            stats: disk.1,
            rate: rate_hz(self.sample_rate),
            scratch: &mut self.audio_scratch,
        };
        // The sources first, in the plan's order, then every other track in slot order
        // (#952, module doc > Sidechain): each renders once.
        self.blocks += 1;
        let stamp = self.blocks;
        self.keys.plan_if_changed(state.tracks.as_slice());
        let (plan, planned) = self.keys.plan_order();
        let count = state.tracks.as_slice().len();
        let order = plan[..planned].iter().map(|&s| s as usize).chain(0..count);
        for slot in order {
            let Some(track) = state
                .tracks
                .as_mut_slice()
                .get_mut(slot)
                .and_then(|e| e.as_deref_mut())
            else {
                continue;
            };
            if track.graph.rendered_at == stamp {
                continue;
            }
            track.graph.rendered_at = stamp;
            let audible = !any_solo || track.solo;
            // Its delay: at once while nobody heard it (its levels at 0 and still before this
            // block: a new track, a muted one), else by a move (module doc > Latency).
            // A slot whose timing differs from its device's switches first, the delay taking
            // the difference at the same frame (#761); then the delay moves toward `T − P`.
            if track_silent(track) {
                settle(track);
                track
                    .graph
                    .route
                    .snap(longest.saturating_sub(track.graph.latency));
            } else {
                switch_step(track, longest, self.max_frames);
                track
                    .graph
                    .route
                    .ask(longest.saturating_sub(track.graph.latency));
            }
            track
                .graph
                .mixer
                .sync(track.gain, track.pan, track.mute, audible, fade);
            let input = Input {
                slot: TrackSlot(slot as u32),
                live,
                release,
                clips: Some(ClipsIn {
                    clips: &mut *clips,
                    quantize,
                    meter: match signature_changes {
                        Some(table) => table.meter(start_signature),
                        None => crate::time::Meter::constant(start_signature),
                    },
                    tempo,
                }),
                lanes: Some(&mut *lanes),
            };
            let key = KeyIn {
                keys: &self.keys,
                stamp,
                at: Some(0),
            };
            let rendered = render_track(
                track,
                Some(input),
                clock,
                &ctx,
                &mut self.scratch,
                &mut aio,
                &mut self.compensation,
                key,
                fade,
                left,
                right,
            );
            // A source gives its chain's output, before its strip, to the devices that
            // listen to it (#952).
            let out =
                rendered.then(|| (&self.scratch.left[..frames], &self.scratch.right[..frames]));
            self.keys.fill(slot, stamp, out);
            if !rendered {
                // It gave nothing: its slots and its new delay hold at once.
                settle(track);
                track
                    .graph
                    .route
                    .snap(longest.saturating_sub(track.graph.latency));
            }
            // The devices whose fade-out ended leave for the prepare side (#233).
            let slots = track.devices.as_slice().len();
            track.graph.outgoing.sweep(&mut self.retired, slots);
            voices = voices.saturating_add(track_voices(track));
            // After the whole block: the reduction the strip's compressors ended it with.
            track
                .graph
                .meter
                .note_reduction(chain_reduction(track.devices.as_slice()));
        }
        self.voices = voices;

        // The retiring tracks: rendered toward silence, then handed to the retire ring.
        let mut rest = self.retiring.take();
        let mut kept: Option<Box<Track>> = None;
        while let Some(mut track) = rest {
            rest = track.graph.next.take();
            track.graph.mixer.fade_out(fade);
            let done = track_silent(&mut track)
                || !render_track(
                    &mut track,
                    None,
                    clock,
                    &ctx,
                    &mut self.scratch,
                    &mut aio,
                    &mut self.compensation,
                    KeyIn {
                        keys: &self.keys,
                        stamp,
                        at: Some(0),
                    },
                    fade,
                    left,
                    right,
                )
                || track_silent(&mut track);
            if done {
                match self.retired.push(Retired::Track(track)) {
                    Ok(()) => {
                        self.retiring_len -= 1;
                        continue;
                    }
                    Err(PushError::Full(Retired::Track(back))) => track = back,
                    Err(PushError::Full(other)) => {
                        // Unreachable: the ring gives back what it was given. Leaked rather
                        // than freed on the audio thread.
                        core::mem::forget(other);
                        self.retiring_len -= 1;
                        continue;
                    }
                }
            }
            track.graph.next = kept;
            kept = Some(track);
        }
        self.retiring = kept;
        // The delayed tracks join the sum, before the master's chain.
        self.compensation.take(left, right);

        self.master_pass(state, clock, &ctx, left, right);
        self.master_outgoing
            .sweep(&mut self.retired, state.master_devices.as_slice().len());
        // The master pass has several paths (with or without lanes): the reduction is read once, after any of them.
        self.master_meter
            .note_reduction(chain_reduction(state.master_devices.as_slice()));
        state.signature_changes = signature_table;
    }

    /// The master's strip over the sum (module doc), with the timed parameters of the
    /// master's schedule, read like a track's.
    fn master_pass(
        &mut self,
        state: &mut State,
        clock: &BlockClock<'_>,
        ctx: &BlockCtx,
        left: &mut [f32],
        right: &mut [f32],
    ) {
        let fade = self.fade;
        if state.master_schedule_gen != self.master_gen {
            // The lane that drove the master may be gone: the faders take it back.
            self.master_gen = state.master_schedule_gen;
            self.master.forget();
        }
        let frames = left.len().min(right.len());
        self.master.sync(
            state.master.gain,
            state.master.pan,
            state.master.mute,
            true,
            fade,
        );
        // With lanes (#378) the chain and the strip run sub-block by sub-block, as a track's.
        // So does a running block cut at the clock's segments (a loop's wrap, a seek inside the
        // block): each piece at its own position, so that a device that follows the
        // transport's position (the Filter's synced LFO, #686) sees the wrap at its frame,
        // whatever the block size, and the strip's levels, delayed behind a chain with a
        // latency (#758), follow each piece's timing (#749).
        if self.master_lanes.head != NO_LANE || (clock.running && clock.segments.len() > 1) {
            self.master_lane_pass(state, clock, ctx, left, right);
            return;
        }
        let Graph {
            master,
            scratch,
            master_outgoing,
            master_line,
            master_events,
            track_latency,
            ..
        } = self;
        let tracks = *track_latency;
        // The master's chain (#364) runs over the whole sum, before the fader: effects only,
        // no note, so the sink is empty. An empty or bypassed chain leaves the sum as it is.
        // Values its lanes sent before they went still wait for the sound (#765).
        scratch.sink.clear();
        let src = master_values(
            master_events,
            &scratch.sink,
            state.master_devices.as_slice(),
            tracks,
            frames as u32,
            &mut scratch.carry,
        );
        run_chain(
            state.master_devices.as_mut_slice(),
            master_outgoing,
            &scratch.sink,
            &mut scratch.carry,
            src,
            &mut scratch.merged,
            &mut scratch.unused,
            &mut scratch.blend,
            fade,
            ctx,
            left,
            right,
            Pass::whole(false),
            None,
        );
        // Nothing to send again, and nothing dropped: the sink is empty, so no value went into
        // a line here, and a line drops a value only on its way in (`Events::carry`); what
        // still waits from the lanes only comes out. The master's lanes, while there are any,
        // send their dropped values again in `master_lane_pass`.
        let lost = scratch.carry.take_lost();
        debug_assert!(
            lost.is_empty(),
            "a master line dropped a value with no lane"
        );
        let devices = state.master_devices.as_mut_slice();
        // Behind a chain with a latency the strip's levels of every piece are written first,
        // then delayed over the whole block the chain ran over (its lines read whole blocks),
        // then applied (#758, module doc > Latency).
        let delayed = master_delayed((devices, master_outgoing), master_line, tracks);
        let Scratch {
            sink,
            strip_left,
            strip_right,
            ..
        } = scratch;
        let (sl, sr) = (&mut strip_left[..frames], &mut strip_right[..frames]);
        let mut piece = |master: &mut Mixer, from: usize, to: usize, sink: Option<&Sink>| {
            let events = sink.into_iter().flat_map(|s| timed(s.params()));
            if delayed {
                master.levels_into(&mut sl[from..to], &mut sr[from..to], events, fade);
            } else {
                master.apply_in_place(&mut left[from..to], &mut right[from..to], events, fade);
            }
        };
        match state.master_schedule.as_deref_mut() {
            None => piece(master, 0, frames, None),
            Some(schedule) if !clock.running || clock.segments.is_empty() => {
                schedule.stop(sink);
                piece(master, 0, frames, Some(sink));
            }
            Some(schedule) => {
                let mut start = 0;
                let mut i = 0;
                while i < clock.segments.len() && start < frames {
                    let segment = clock.segments[i];
                    let end = match schedule.read(&segment, start, sink) {
                        Read::Done => {
                            i += 1;
                            segment.offset + segment.frames
                        }
                        Read::Full(at) => start + at.max(1),
                    }
                    .min(frames);
                    if end > start {
                        piece(master, start, end, Some(sink));
                        sink.clear();
                        start = end;
                    }
                }
                if start < frames {
                    // Unreachable: the segments of a running block cover it.
                    piece(master, start, frames, None);
                }
            }
        }
        if delayed {
            master_delay_apply(
                (devices, master_outgoing),
                (master_line, tracks),
                (sl, sr),
                (left, right),
                fade,
            );
        }
    }

    /// The master's chain and strip over the sum when the master has automation lanes (#378):
    /// the same sub-block loop as a track's ([`render_track`]), without a clip player. A piece
    /// ends at the next point of a lane, and at the next control frame while a lane moves; the
    /// chain runs over the piece with the devices' values of the sink, and the strip applies
    /// the gain and pan lanes' values of the sink (and the master schedule's, if any).
    fn master_lane_pass(
        &mut self,
        state: &mut State,
        clock: &BlockClock<'_>,
        ctx: &BlockCtx,
        left: &mut [f32],
        right: &mut [f32],
    ) {
        let fade = self.fade;
        let frames = left.len().min(right.len());
        let Graph {
            master,
            scratch,
            master_lanes,
            master_outgoing,
            master_line,
            master_events,
            track_latency,
            ..
        } = self;
        let tracks = *track_latency;
        let State {
            master_devices,
            master_schedule,
            lanes: lane_table,
            ..
        } = state;
        let Scratch {
            sink,
            merged,
            unused,
            blend,
            strip_left,
            strip_right,
            carry,
            ..
        } = scratch;
        sink.clear();
        let mut lanes = Some(TrackLanes {
            table: lane_table,
            head: master_lanes.head,
        })
        .filter(|l| !l.is_empty());
        let mut schedule = master_schedule.as_deref_mut();
        let devices = master_devices.as_mut_slice();
        let mut chain = |sink: &Sink, from: usize, to: usize, position: f64| {
            let sub = BlockCtx {
                frames: (to - from) as u32,
                transport: Transport {
                    position_ticks: position,
                    ..ctx.transport.window(from, to)
                },
                ..*ctx
            };
            // The sum reaches the master `T` frames late: so do the values of its effects
            // (#765, module doc > Latency).
            let src = master_values(
                master_events,
                sink,
                devices,
                tracks,
                (to - from) as u32,
                carry,
            );
            run_chain(
                devices,
                master_outgoing,
                sink,
                carry,
                src,
                merged,
                unused,
                blend,
                fade,
                &sub,
                &mut left[from..to],
                &mut right[from..to],
                Pass::whole(false),
                None,
            );
            master_strip(
                master,
                (devices, master_outgoing),
                (&mut *master_line, tracks),
                (&mut strip_left[from..to], &mut strip_right[from..to]),
                (&mut left[from..to], &mut right[from..to]),
                timed(sink.params()),
                fade,
            );
            carry.take_lost()
        };
        if !clock.running || clock.segments.is_empty() {
            // Stopped: the lanes apply their value at the playhead once, at the stop and at
            // every seek; a gesture holds until the next play or seek (AM-2, #388).
            master_lanes.expect = None;
            if clock.running {
                master_lanes.stopped_at = None;
            } else {
                let at = (clock.position.to_bits(), clock.cues);
                let moved = master_lanes.stopped_at != Some(at);
                master_lanes.stopped_at = Some(at);
                if let Some(l) = lanes.as_mut() {
                    l.push_frozen(clock.position, moved, sink);
                }
            }
            if let Some(s) = schedule.as_deref_mut() {
                s.stop(sink);
            }
            let lost = chain(sink, 0, frames, clock.position);
            resend_lost(&mut lanes, TrackSlot::MASTER, lost);
            return;
        }
        master_lanes.stopped_at = None;
        let mut start = 0;
        let mut i = 0;
        let mut position = clock.position;
        let mut entered = usize::MAX;
        let mut piece: Option<Segment> = None;
        let mut piece_from = Tick::ZERO;
        let mut pushed = false;
        while i < clock.segments.len() && start < frames {
            let segment = clock.segments[i];
            let seg_end = segment.offset + segment.frames;
            if entered != i {
                entered = i;
                piece = None;
                piece_from = segment.from;
                pushed = false;
                if let Some(l) = lanes.as_mut()
                    && master_lanes.expect != Some(segment.from)
                {
                    l.jump();
                }
                master_lanes.expect = Some(segment.to);
            }
            position = segment.position_at(start);
            let current = match piece {
                Some(p) => p,
                None => {
                    let cut = match lanes.as_mut() {
                        Some(l) if seg_end > start => {
                            l.piece_end(&segment, clock.frame, start, seg_end)
                        }
                        _ => seg_end,
                    };
                    let p = if cut >= seg_end && piece_from == segment.from {
                        segment
                    } else {
                        segment.piece(start, cut, piece_from)
                    };
                    piece = Some(p);
                    p
                }
            };
            if !pushed
                && seg_end > start
                && let Some(l) = lanes.as_mut()
            {
                l.push_start(&segment, clock.frame, start, sink);
                pushed = true;
            }
            let read = match schedule.as_deref_mut() {
                Some(s) => s.read(&current, start, sink),
                None => Read::Done,
            };
            let piece_end = current.offset + current.frames;
            let end = match read {
                Read::Done => {
                    piece = None;
                    piece_from = current.to;
                    if piece_end >= seg_end {
                        i += 1;
                    }
                    piece_end
                }
                Read::Full(at) => start + at.max(1),
            }
            .min(frames);
            if end > start {
                if let Some(l) = lanes.as_mut() {
                    l.push_end(&segment, clock.frame, start, end, sink);
                }
                let lost = chain(sink, start, end, position);
                resend_lost(&mut lanes, TrackSlot::MASTER, lost);
                sink.clear();
                pushed = false;
                start = end;
            }
        }
        if start < frames {
            // Unreachable: the segments of a running block cover it.
            chain(sink, start, frames, position);
        }
    }

    /// Adds a rendered slice of the output (after the master and the metronome) to the
    /// output's meter.
    pub(crate) fn meter_output(&mut self, left: &[f32], right: &[f32]) {
        self.master_meter.add(left, right);
    }

    /// Voices sounding in the tracks' devices after the last block.
    pub fn voices(&self) -> u32 {
        self.voices
    }

    /// Writes the meter of every track slot below `out.len()` into `out` (zeros for an
    /// empty slot), starts a new period for every meter, and returns the number of slots
    /// written (up to the last occupied one) and the output's meter. No allocation.
    pub(crate) fn take_meters(
        &mut self,
        state: &mut State,
        frames: u32,
        out: &mut [TrackMeter],
    ) -> (usize, TrackMeter) {
        let mut used = 0;
        for (slot, (entry, o)) in state
            .tracks
            .as_mut_slice()
            .iter_mut()
            .zip(out.iter_mut())
            .enumerate()
        {
            match entry.as_deref_mut() {
                Some(track) => {
                    *o = track.graph.meter.take(frames);
                    used = slot + 1;
                }
                None => *o = TrackMeter::default(),
            }
        }
        (used, self.master_meter.take(frames))
    }
}

/// The latency of a chain at the start of a block, in frames (#749, module doc > Latency): the
/// sum, saturating, of the latencies of the devices `run_chain` runs, enabled or bypassed (a
/// bypassed device keeps its latency through its line; a device without a line declares none,
/// [`crate::device::Device::max_latency_frames`]). A MIDI effect without an output and an
/// instrument after the first enabled one are not run and count for nothing.
pub(crate) fn chain_latency(devices: &mut [Option<Box<DeviceEntry>>]) -> u32 {
    let mut sum = 0u32;
    slot_latencies(devices, |_, _, latency| {
        sum = sum.saturating_add(latency.unwrap_or(0));
    });
    sum
}

/// The timing of a track's chain at the start of a block (#761, module doc > Latency).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct ChainTiming {
    /// `P`: the slots' timing as it is ([`chain_latency`]'s, plus the line of every outgoing
    /// device that holds its slot).
    pub(crate) applied: u32,
    /// `W`: the latencies of the run devices, the chain's timing once every slot switched.
    pub(crate) wanted: u32,
    /// The first slot to switch.
    pub(crate) step: Option<Step>,
}

/// Reads a track chain's timing ([`ChainTiming`]): each slot's part of it, an outgoing device
/// that holds a slot counting its line's tap there instead of the slot's device (held until
/// it is gone). No allocation; linear in the slots (and in the outgoing devices when there are
/// some).
pub(crate) fn chain_timing(
    devices: &mut [Option<Box<DeviceEntry>>],
    outgoing: &mut Outgoing,
) -> ChainTiming {
    let mut t = ChainTiming::default();
    let holders = !outgoing.is_empty();
    slot_latencies(devices, |i, entry, latency| {
        let Some(latency) = latency else { return };
        let own = entry
            .device
            .latency_frames()
            .min(entry.device.max_latency_frames());
        t.wanted = t.wanted.saturating_add(own);
        if holders && let Some(h) = outgoing.holder_at(i) {
            if let Some(b) = h.device.bypass() {
                let tap = b.line.tap();
                t.applied = t.applied.saturating_add(tap);
                if t.step.is_none() && b.mix <= 0.0 && tap > 0 && !b.line.crossfading() {
                    t.step = Some(Step {
                        slot: i.min(usize::from(u16::MAX)) as u16,
                        from: tap,
                        to: 0,
                        holder: true,
                    });
                }
            }
            return;
        }
        t.applied = t.applied.saturating_add(latency);
        let heard = entry.fade > 0.0;
        if let Some(b) = entry.device.bypass()
            && !heard
            && !b.glide
            && t.step.is_none()
            && b.line.tap() != own
            && !b.line.crossfading()
        {
            t.step = Some(Step {
                slot: i.min(usize::from(u16::MAX)) as u16,
                from: b.line.tap(),
                to: own,
                holder: false,
            });
        }
    });
    // A holder at a slot whose device is not run (none there, or one the chain skips) holds
    // its timing all the same.
    if holders {
        for e in outgoing.iter_mut() {
            let i = usize::from(e.slot);
            let skipped = match devices.get_mut(i).and_then(|d| d.as_deref_mut()) {
                None => true,
                Some(_) => !runs_at(devices, i),
            };
            if !skipped || e.fade <= 0.0 {
                continue;
            }
            if let Some(b) = e.device.bypass()
                && b.hold
                && !b.glide
            {
                let tap = b.line.tap();
                t.applied = t.applied.saturating_add(tap);
                if t.step.is_none() && b.mix <= 0.0 && tap > 0 && !b.line.crossfading() {
                    t.step = Some(Step {
                        slot: e.slot,
                        from: tap,
                        to: 0,
                        holder: true,
                    });
                }
            }
        }
    }
    t
}

/// Every slot of a track nobody hears takes its device's timing at once (#761): the lines of
/// the devices not heard jump to their latency, the holders leave, no pause, no catch-up.
/// Constant time when nothing waits.
fn settle(track: &mut Track) {
    let g = &mut track.graph;
    // An outgoing device that holds its slot makes `P` differ from `W`, or leaves a step.
    if g.step.is_none() && g.latency == g.wanted && g.shrink == 0 && !g.switch.busy() {
        return;
    }
    g.switch = Switch::default();
    g.shrink = 0;
    for e in g.outgoing.iter_mut() {
        if let Some(b) = e.device.bypass()
            && b.hold
        {
            e.fade = 0.0;
            b.mix = 0.0;
            b.line.restart(0);
            b.strip.restart(0);
        }
    }
    slot_latencies(track.devices.as_mut_slice(), |_, entry, latency| {
        if latency.is_none() || entry.fade > 0.0 {
            return;
        }
        let own = entry
            .device
            .latency_frames()
            .min(entry.device.max_latency_frames());
        if let Some(b) = entry.device.bypass() {
            b.line.jump(own);
            b.glide = false;
        }
    });
    g.latency = g.wanted;
    g.step = None;
}

/// Whether a device that takes notes (an instrument, a MIDI effect) runs after slot `slot`: its
/// notes would not wait for a pause after the slot, nor come again in a catch-up (#761), so
/// the slot crossfades instead.
fn notes_after(devices: &mut [Option<Box<DeviceEntry>>], slot: usize) -> bool {
    let mut notes = false;
    slot_latencies(devices, |i, entry, latency| {
        if i > slot && latency.is_some() && entry.device.descriptor().role != DeviceRole::Effect {
            notes = true;
        }
    });
    notes
}

/// Switches the track's first slot whose timing differs from its device's (#761, module doc >
/// Latency), at the block's first frame, when nothing else moves: its line's tap jumps and the
/// track's delay takes the difference at once, what follows the slot pausing (a longer timing)
/// or catching up (a shorter one, by at most `max_frames` a block). A longer timing on a track
/// whose delay is too short waits for the delay to grow (the track holds the longest chain:
/// its delay moves first, with every other track's); a capped delay, or notes after the slot,
/// make the slot crossfade instead, as before (`glide`).
fn switch_step(track: &mut Track, longest: u32, max_frames: usize) {
    let g = &mut track.graph;
    let Some(step) = g.step else {
        if g.shrink != 0 {
            g.shrink = 0;
        }
        return;
    };
    if step.to >= step.from {
        g.shrink = 0;
    }
    if g.switch.busy() || g.route.moving() {
        return;
    }
    let max = crate::msg::limits::MAX_COMPENSATION_FRAMES;
    let slot = usize::from(step.slot);
    let d = g.route.delay();
    let target = longest.saturating_sub(g.latency);
    let devices = track.devices.as_mut_slice();
    let mut glide = target > max || notes_after(devices, slot);
    if !glide && step.to > step.from {
        let delta = step.to - step.from;
        if d >= delta {
            if let Some(b) = devices
                .get_mut(slot)
                .and_then(|e| e.as_deref_mut())
                .and_then(|e| e.device.bypass())
            {
                b.line.jump(step.to);
                g.route.snap(d - delta);
                g.switch = Switch {
                    pause: delta,
                    slot: step.slot,
                    ..Switch::default()
                };
                g.latency = g.latency.saturating_add(delta);
            }
            return;
        } else if target >= delta {
            // The delay grows first (a move, with every other track's); the slot then.
            return;
        } else {
            glide = true;
        }
    }
    if !glide && step.to < step.from {
        let c = (step.from - step.to).min(max_frames.min(u32::MAX as usize) as u32);
        if d.saturating_add(c) <= max {
            let line = if step.holder {
                g.outgoing.holder_at(slot).and_then(|h| h.device.bypass())
            } else {
                devices
                    .get_mut(slot)
                    .and_then(|e| e.as_deref_mut())
                    .and_then(|e| e.device.bypass())
            };
            if let Some(b) = line {
                b.line.jump(step.from - c);
                g.route.snap(d + c);
                g.switch = Switch {
                    catch: c,
                    back: step.from,
                    slot: step.slot,
                    holder: step.holder,
                    pause: 0,
                };
                if g.shrink == 0 {
                    g.shrink = g.latency;
                }
                g.latency = g.latency.saturating_sub(c);
            }
            return;
        }
        glide = true;
    }
    if glide {
        let b = if step.holder {
            g.outgoing.holder_at(slot).and_then(|h| h.device.bypass())
        } else {
            devices
                .get_mut(slot)
                .and_then(|e| e.as_deref_mut())
                .and_then(|e| e.device.bypass())
        };
        if let Some(b) = b {
            b.glide = true;
        }
    }
}

/// Whether `run_chain` runs the device in slot `i` (module doc > Latency, [`slot_latencies`]).
fn runs_at(devices: &mut [Option<Box<DeviceEntry>>], i: usize) -> bool {
    let mut run = false;
    slot_latencies(devices, |k, _, latency| {
        if k == i {
            run = latency.is_some();
        }
    });
    run
}

/// Calls `f` with every device of a chain, its slot and its part of the chain's latency, in
/// slot order ([`chain_latency`] is their sum): `None` for a device `run_chain` does not run.
fn slot_latencies(
    devices: &mut [Option<Box<DeviceEntry>>],
    mut f: impl FnMut(usize, &mut DeviceEntry, Option<u32>),
) {
    let mut instrument = false;
    for (i, entry) in devices.iter_mut().enumerate() {
        let Some(entry) = entry.as_deref_mut() else {
            continue;
        };
        let role = entry.device.descriptor().role;
        match role {
            DeviceRole::MidiEffect if entry.events_out.is_none() => {
                f(i, entry, None);
                continue;
            }
            DeviceRole::Instrument if instrument => {
                f(i, entry, None);
                continue;
            }
            DeviceRole::Instrument if entry.enabled => instrument = true,
            _ => {}
        }
        let latency = entry
            .device
            .latency_frames()
            .min(entry.device.max_latency_frames());
        // A device not heard yet (off, or holding its fade in) gives its line: the timing of
        // the slot is the line's tap, which reaches the latency by its own crossfade.
        let heard = entry.fade > 0.0;
        let latency = match entry.device.bypass() {
            Some(b) if !heard => b.line.tap(),
            _ => latency,
        };
        f(i, entry, Some(latency));
    }
}

/// Forgets the values waiting in the event lines of a chain for `slot` (for its parameter
/// `id` only, when given), #765: a gesture holds the parameter, or the device left its slot,
/// so no value dated before must land after it. Only the lines before the slot hold its
/// values. Linear in what waits there, no allocation.
pub(crate) fn forget_values(
    devices: &mut [Option<Box<DeviceEntry>>],
    slot: DeviceSlot,
    id: Option<ParamId>,
) {
    let before = (slot.0 as usize).min(devices.len());
    for entry in devices[..before].iter_mut().flatten() {
        if let Some(b) = entry.device.bypass() {
            b.events.forget(slot, id);
        }
    }
}

/// The values waiting in the event lines of a chain for `from` follow their device, moved to
/// the free slot `to` (#800). The lines before `from` hold them; a move keeps the order of the
/// devices it shifts, so they stay before it. Linear in what waits there, no allocation.
pub(crate) fn retarget_values(
    devices: &mut [Option<Box<DeviceEntry>>],
    from: DeviceSlot,
    to: DeviceSlot,
) {
    for entry in devices.iter_mut().flatten() {
        if let Some(b) = entry.device.bypass() {
            b.events.retarget(from, to);
        }
    }
}

/// The values waiting in the event line of `old`, a device with a latency that left slot `at`
/// of a chain (#765, module doc > Latency), go where they were going, its latency no longer
/// delaying them: into the line of the next device with a latency before their slot (the one
/// now in slot `at` included), after everything there (they are newer: what waits there went
/// through `old` before them), else to their device at once. A value a full line refuses (no
/// value of its parameter among its last ones to take it) goes to its device at once, its slot
/// marked in the returned [`Lost`]: older values of it may still wait in that line, so its
/// lanes send their value again. Bounded: a scan of a few values per value moved, no
/// allocation.
pub(crate) fn hand_on(
    old: &mut DeviceEntry,
    devices: &mut [Option<Box<DeviceEntry>>],
    at: usize,
) -> Lost {
    let mut lost = Lost::default();
    let Some(b) = old.device.bypass() else {
        return lost;
    };
    let line = &mut b.events;
    // The next device with a latency, from slot `at` on: found once, so a value costs a
    // constant step (no scan of the slots per value).
    let start = at.min(devices.len());
    let next = devices[start..]
        .iter_mut()
        .position(|e| {
            e.as_deref_mut()
                .is_some_and(|e| e.device.bypass().is_some())
        })
        .map(|j| start + j);
    for n in 0..line.len() {
        let Some((slot, id, value, age)) = line.get(n) else {
            continue;
        };
        let k = (slot.0 as usize).min(devices.len());
        if let Some(j) = next.filter(|&j| j < k) {
            let moved = devices[j]
                .as_deref_mut()
                .and_then(|e| e.device.bypass())
                .is_some_and(|b| b.events.push_moved(slot, id, value, age));
            if moved {
                continue;
            }
            lost.mark(slot);
        }
        if let Some(entry) = devices.get_mut(k).and_then(|e| e.as_deref_mut()) {
            entry.device.set_param(id, value);
        }
    }
    line.clear();
    lost
}

/// The lanes of the devices whose values an event line dropped send their value again (#765,
/// [`Lost`]): a parameter never stays on a value older than its lane's.
fn resend_lost(lanes: &mut Option<TrackLanes<'_>>, track: TrackSlot, lost: Lost) {
    if lost.is_empty() {
        return;
    }
    if let Some(l) = lanes.as_mut() {
        for device in lost.slots() {
            l.resend(track, device);
        }
    }
}

/// The source of the master chain's values over a sub-block of `frames` (#765, module doc >
/// Latency): its effects' values of `sink` wait in the master's event line for the tracks'
/// latency `tracks` (`T`, with which the sum reaches the master: a longer one starts at once,
/// as the tracks' compensation does), then go into the chain, whose devices with a latency
/// delay them further.
fn master_values(
    line: &mut Events,
    sink: &Sink,
    devices: &[Option<Box<DeviceEntry>>],
    tracks: u32,
    frames: u32,
    carry: &mut Carry,
) -> Src {
    let (from, to, next, lost) = carry.split(sink, Src::Sink);
    let way = |d: DeviceSlot| way_from(d, 0, devices);
    if line.carry(from, way, tracks, frames, to, lost) {
        next
    } else {
        Src::Sink
    }
}

/// Whether a chain, once it ran a sub-block, has a device with a latency whose strip line the
/// strip's levels must go through ([`crate::latency::Bypass::strip_active`]; [`delay_strip`]):
/// a chain whose devices with a latency are all at 0 mixes straight.
fn has_latent(devices: &mut [Option<Box<DeviceEntry>>]) -> bool {
    devices
        .iter_mut()
        .flatten()
        .any(|d| d.device.bypass().is_some_and(|b| b.strip_active()))
}

/// Hides what a chain's strip lines hold (#758): a track no longer rendered.
fn clear_strip(devices: &mut [Option<Box<DeviceEntry>>], outgoing: &mut Outgoing) {
    for d in devices.iter_mut().flatten() {
        if let Some(b) = d.device.bypass() {
            b.strip.clear();
        }
    }
    for d in outgoing.iter_mut() {
        if let Some(b) = d.device.bypass() {
            b.strip.clear();
        }
    }
}

/// Delays a sub-block of the strip's levels by the chain's latency (#758, module doc >
/// Latency), once the chain ran over the same frames: through the strip line of every device
/// with a latency, each following its device's bypass line (the timing of the slot, the same
/// taps and crossfades over the same frames), a slot `run_chain` does not run passing them
/// through; then through the strip line of every outgoing device with a latency, toward no
/// delay over the fade that takes its timing out of the chain. Delays add up in any order, so
/// the levels leave on the timing of the chain's sound. No allocation.
///
/// `span` is the part of the chain that ran (#761, [`Pass`]): the strip lines of the slots
/// before `span.first` do not run (a catch-up), those after `span.after` and the outgoing
/// devices' run the frames after the first `span.skip` only (a pause); `except` is the slot
/// of a holder whose catch-up this is (its line gave these levels). An outgoing device that
/// holds its slot (#761) follows its bypass line as a slot's line does.
fn delay_strip(
    devices: &mut [Option<Box<DeviceEntry>>],
    outgoing: &mut Outgoing,
    left: &mut [f32],
    right: &mut [f32],
    fade: u32,
    span: Pass,
    except: Option<usize>,
) {
    let all = left.len().min(right.len());
    let skip = span.skip.min(all);
    slot_latencies(devices, |i, entry, latency| {
        if i < span.first {
            return;
        }
        if let Some(b) = entry.device.bypass() {
            let timing = match latency {
                Some(_) => b.line.timing(),
                None => Timing::PASS,
            };
            let k = if i > span.after { skip } else { 0 };
            b.strip
                .follow(&mut left[k..all], &mut right[k..all], timing, fade);
        }
    });
    for entry in outgoing.iter_mut() {
        if except == Some(usize::from(entry.slot)) {
            continue;
        }
        let alive = entry.fade > 0.0;
        // Read after `run_chain`, the device's fade may have ended within these frames: its
        // strip line runs until it is back at no delay, whatever the fade says.
        if let Some(b) = entry.device.bypass() {
            let (l, r) = (&mut left[skip..all], &mut right[skip..all]);
            if b.hold && !b.glide {
                if alive || !b.strip.at_rest() {
                    let timing = if alive { b.line.timing() } else { Timing::PASS };
                    b.strip.follow(l, r, timing, fade);
                }
            } else if !b.strip.at_rest() {
                b.strip.process(l, r, 0, fade);
            }
        }
    }
}

/// Whether a chain (its slots or its outgoing devices) has a device with a latency, wrapped
/// with its lines ([`crate::latency::Latent`]): its strip's levels then go through the
/// devices' strip lines ([`delay_strip`]).
fn strip_delayed(devices: &mut [Option<Box<DeviceEntry>>], outgoing: &mut Outgoing) -> bool {
    has_latent(devices)
        || outgoing
            .iter_mut()
            .any(|d| d.device.bypass().is_some_and(|b| !b.strip.at_rest()))
}

/// Whether one of a chain's strip lines may still give levels other than 0 (#758): the strip
/// is silent only once its delayed levels are too.
fn strip_busy(devices: &mut [Option<Box<DeviceEntry>>], outgoing: &mut Outgoing) -> bool {
    let busy = |d: &mut DeviceEntry| d.device.bypass().is_some_and(|b| b.strip.busy());
    devices.iter_mut().flatten().any(|d| busy(d)) || outgoing.iter_mut().any(busy)
}

/// Whether nobody hears the track's strip: its levels at 0 and still, and nothing other than 0
/// left in its strip lines (#758).
fn track_silent(track: &mut Track) -> bool {
    track.graph.mixer.is_silent()
        && !strip_busy(track.devices.as_mut_slice(), &mut track.graph.outgoing)
}

/// Whether the master's strip goes through levels delayed by the master's timing (#758), once
/// the master's chain ran: the tracks' latency `T` (`tracks`, the sum reaches the master that
/// late; and while the master's line moves back to no delay), or a device of its chain with a
/// latency. When it does not, its line is cleared: unfed, what it holds would be stale once `T`
/// grows again.
fn master_delayed(
    (devices, outgoing): (&mut [Option<Box<DeviceEntry>>], &mut Outgoing),
    line: &mut Delay,
    tracks: u32,
) -> bool {
    let delayed = tracks > 0 || !line.at_rest() || strip_delayed(devices, outgoing);
    if !delayed {
        line.clear();
    }
    delayed
}

/// Delays the master's levels (`strip_left`, `strip_right`, written by the strip over the frames
/// its chain just ran) by `T` through its line and by its chain's latency through the strip
/// lines, then applies them in place to the sound (#758). A line that was at rest takes its
/// history from the first level ([`Delay::prime`]), so that it moves with the tracks' timing
/// at once instead of waiting `T` frames to fill.
fn master_delay_apply(
    (devices, outgoing): (&mut [Option<Box<DeviceEntry>>], &mut Outgoing),
    (line, tracks): (&mut Delay, u32),
    (strip_left, strip_right): (&mut [f32], &mut [f32]),
    (left, right): (&mut [f32], &mut [f32]),
    fade: u32,
) {
    if tracks > 0
        && line.at_rest()
        && line.timing().is_pass()
        && let (Some(&l), Some(&r)) = (strip_left.first(), strip_right.first())
    {
        // One frame beyond the tap: a longer tap starts once the line holds more than it.
        line.prime(l, r, tracks.saturating_add(1));
    }
    line.process(strip_left, strip_right, tracks, fade);
    delay_strip(
        devices,
        outgoing,
        strip_left,
        strip_right,
        fade,
        Pass::whole(false),
        None,
    );
    crate::mixer::apply_with((left, right), (strip_left, strip_right));
}

/// Applies the master's strip in place over a sub-block its chain just ran over (`left`,
/// `right`), with `events`: straight when nothing delays the master's sound, else through
/// the levels delayed by the tracks' latency `T` and the master chain's (#758), the `strip`
/// buffers holding the sub-block's frames.
fn master_strip(
    master: &mut Mixer,
    (devices, outgoing): (&mut [Option<Box<DeviceEntry>>], &mut Outgoing),
    (line, tracks): (&mut Delay, u32),
    (strip_left, strip_right): (&mut [f32], &mut [f32]),
    (left, right): (&mut [f32], &mut [f32]),
    events: impl Iterator<Item = crate::mixer::TimedParam>,
    fade: u32,
) {
    if !master_delayed((devices, outgoing), line, tracks) {
        master.apply_in_place(left, right, events, fade);
        return;
    }
    master.levels_into(strip_left, strip_right, events, fade);
    master_delay_apply(
        (devices, outgoing),
        (line, tracks),
        (strip_left, strip_right),
        (left, right),
        fade,
    );
}

/// The largest gain reduction of the enabled devices of a chain, in decibels (0 for none; a
/// disabled device is out of the chain and counts for nothing).
fn chain_reduction(devices: &[Option<Box<DeviceEntry>>]) -> f32 {
    devices
        .iter()
        .flatten()
        .filter(|d| d.enabled)
        .fold(0.0f32, |m, d| m.max(d.device.gain_reduction_db()))
}

/// Voices sounding in the enabled devices of `track`.
fn track_voices(track: &Track) -> u32 {
    track
        .devices
        .as_slice()
        .iter()
        .flatten()
        .filter(|d| d.enabled)
        .fold(0u32, |n, d| n.saturating_add(d.device.voices()))
}

impl Drop for Graph {
    /// Unlinks the retiring list one track at a time: dropping its head would recurse once
    /// per track.
    fn drop(&mut self) {
        let mut rest = self.retiring.take();
        while let Some(mut track) = rest {
            rest = track.graph.next.take();
            drop(track);
        }
    }
}

/// The live input of a track in its slot, and the clips its player reads.
struct Input<'a> {
    slot: TrackSlot,
    live: &'a [LiveEvent],
    release: bool,
    clips: Option<ClipsIn<'a>>,
    /// The engine's automation lanes (AM-2): the track plays those of its list.
    lanes: Option<&'a mut Paged<Box<Lane>>>,
}

/// What a track's clip player reads besides the track (CL-2).
struct ClipsIn<'a> {
    clips: &'a mut Paged<Box<Clip>>,
    quantize: Quantize,
    /// The meter in force (#990): the launch grid follows it.
    meter: crate::time::Meter<'a>,
    /// The project's tempo: where an audio placement ends (AU-4).
    tempo: Tempo,
}

/// The engine's rate as the audio clip player reads it (AU-4), in whole hertz; 48 kHz for a
/// rate that rounds below 1 (never a division by zero).
fn rate_hz(sample_rate: f32) -> u32 {
    let hz = sample_rate.round();
    if hz.is_finite() && hz >= 1.0 {
        hz as u32
    } else {
        48_000
    }
}

/// What the audio clip player of an audio track does in a sub-block (AU-4). On the stack: a
/// box would allocate on the audio path.
#[allow(clippy::large_enum_variant)]
enum AudioStep<'c> {
    /// The transport plays: the segment of the sub-block, and what the grid's player said of
    /// its read (`None`: the player did not run, nothing plays).
    Run {
        segment: Segment,
        read: Option<(Owner, [Handover; HANDOVER_ROOM], usize)>,
        clips: Option<&'c Paged<Box<Clip>>>,
    },
    /// The clock is stopped: the streams fade out.
    Stopped { clips: Option<&'c Paged<Box<Clip>>> },
    /// A retiring track: the streams go on.
    Tail,
}

/// The track's side of the audio clip player (AU-4).
struct AudioTrack<'a> {
    slot: TrackSlot,
    instance: u32,
    ports: &'a mut [crate::audio_source::Port],
    placements: &'a [crate::msg::Placement],
    tempo: Tempo,
}

/// Runs the audio clip player over `[from, to)` of the block (AU-4).
#[allow(clippy::too_many_arguments)]
fn render_audio(
    audio: &mut AudioPlayer,
    aio: &mut audio_clips::Io<'_>,
    t: &mut AudioTrack<'_>,
    step: AudioStep<'_>,
    from: usize,
    to: usize,
    left: &mut [f32],
    right: &mut [f32],
) {
    let clips = match &step {
        AudioStep::Run { clips, .. } | AudioStep::Stopped { clips } => *clips,
        AudioStep::Tail => None,
    };
    let mut track = audio_clips::TrackIo {
        slot: t.slot,
        instance: t.instance,
        ports: &mut t.ports[..],
        placements: t.placements,
        clips,
        tempo: t.tempo,
    };
    match step {
        AudioStep::Run { segment, read, .. } => {
            let (entry, handovers, len) =
                read.unwrap_or((Owner::default(), [Handover::default(); HANDOVER_ROOM], 0));
            audio.render(
                aio,
                &mut track,
                &segment,
                from,
                to,
                entry,
                &handovers[..len.min(HANDOVER_ROOM)],
                left,
                right,
            );
        }
        AudioStep::Stopped { .. } => audio.render_stopped(aio, &mut track, from, to, left, right),
        AudioStep::Tail => audio.render_tail(aio, &mut track, from, to, left, right),
    }
}

/// What follows a slot whose timing shrank catches up the frames it never received (#761,
/// module doc > Latency), before the block: `switch.catch` frames read from `switch.back`
/// frames ago on in the slot's bypass line (the sound entering the slot) and strip line (its
/// levels), run through the slots after it and the strip lines after it, mixed and added by
/// the route at its delay, `switch.catch` frames before the block (the route grew by that
/// much at the same frame). A holder whose line reached no delay is gone then. Runs in the
/// graph's scratch, no allocation; `switch.catch` is at most a block.
#[allow(clippy::too_many_arguments)]
fn catch_up(
    track: &mut Track,
    (sink, carry, merged, unused, blend): (
        &Sink,
        &mut Carry,
        &mut EventBuffer,
        &mut EventBuffer,
        &mut Blend,
    ),
    (left, right): (&mut [f32], &mut [f32]),
    (post_left, post_right): (&mut [f32], &mut [f32]),
    (strip_left, strip_right): (&mut [f32], &mut [f32]),
    ring: &mut Compensation,
    key: KeyIn<'_>,
    fade: u32,
    ctx: &BlockCtx,
) {
    let sw = core::mem::take(&mut track.graph.switch.catch);
    let s = track.graph.switch;
    let c = (sw as usize)
        .min(left.len())
        .min(right.len())
        .min(post_left.len())
        .min(strip_left.len());
    if c == 0 {
        return;
    }
    let slot = usize::from(s.slot);
    let devices = track.devices.as_mut_slice();
    let g = &mut track.graph;
    let (l, r) = (&mut left[..c], &mut right[..c]);
    let (sl, sr) = (&mut strip_left[..c], &mut strip_right[..c]);
    let source = if s.holder {
        g.outgoing.holder_at(slot).and_then(|h| h.device.bypass())
    } else {
        devices
            .get_mut(slot)
            .and_then(|e| e.as_deref_mut())
            .and_then(|e| e.device.bypass())
    };
    let Some(b) = source else {
        return;
    };
    b.line.read_back(s.back, l, r);
    b.strip.read_back(s.back, sl, sr);
    let gone = s.holder && b.line.tap() == 0;
    let sub = BlockCtx {
        frames: c as u32,
        ..*ctx
    };
    let (first, except) = if s.holder {
        (devices.len(), Some(slot))
    } else {
        (slot + 1, None)
    };
    run_chain(
        devices,
        &mut g.outgoing,
        sink,
        carry,
        Src::Sink,
        merged,
        unused,
        blend,
        fade,
        &sub,
        l,
        r,
        Pass {
            track: true,
            // A holder's slot runs too: a device behind it receives its line's frames (#838).
            first: if s.holder { slot } else { slot + 1 },
            after: usize::MAX,
            skip: 0,
            source: if s.holder { slot } else { usize::MAX },
        },
        // Frames of an earlier block: a detection hears silence (#952).
        Some(KeyIn { at: None, ..key }),
    );
    delay_strip(
        devices,
        &mut g.outgoing,
        sl,
        sr,
        fade,
        Pass {
            track: true,
            first,
            after: usize::MAX,
            skip: 0,
            source: usize::MAX,
        },
        except,
    );
    let (pl, pr) = (&mut post_left[..c], &mut post_right[..c]);
    pl.fill(0.0);
    pr.fill(0.0);
    crate::mixer::mix_with((l, r), (sl, sr), (pl, pr), &mut g.meter);
    // What the lines dropped stays in `carry` for the lanes to send again at the next
    // sub-block.
    g.route.add_back(ring, c as u32, pl, pr);
    if gone && let Some(h) = g.outgoing.holder_at(slot) {
        h.fade = 0.0;
        if let Some(b) = h.device.bypass() {
            b.mix = 0.0;
            b.strip.restart(0);
        }
    }
}

/// Whether the track has a device to render: an enabled one, or one that still fades out
/// (in its slot or outgoing, #233).
fn chain_sounds(track: &mut Track) -> bool {
    !track.graph.outgoing.is_empty()
        || track.devices.as_mut_slice().iter_mut().flatten().any(|d| {
            d.enabled
                    || d.fade > 0.0
                    // A bypass line still gives what entered it (#749).
                    || d.device.bypass().is_some_and(|b| b.line.busy())
        })
}

/// Renders one track and sums it into `out_left` and `out_right` with its levels; `false`
/// when the track is empty (nothing rendered, its strip's ramps moved on as over silence,
/// #759). The chain runs once
/// per sub-block ([`crate::events`]): per segment of `clock`, cut again when the sink is
/// full; a retiring track (`input` is `None`) reads no events.
#[allow(clippy::too_many_arguments)]
fn render_track(
    track: &mut Track,
    input: Option<Input<'_>>,
    clock: &BlockClock<'_>,
    ctx: &BlockCtx,
    scratch: &mut Scratch,
    aio: &mut audio_clips::Io<'_>,
    ring: &mut Compensation,
    key: KeyIn<'_>,
    fade: u32,
    out_left: &mut [f32],
    out_right: &mut [f32],
) -> bool {
    // A track without a device renders nothing, but its clip player still runs when a clip
    // plays or a launch waits (GR-1): the grid state must not wait for an instrument.
    let player_runs = input.as_ref().is_some_and(|i| i.clips.is_some())
        && (track.player.engaged() || track.launch.is_some() || track.back);
    // An audio track's clip player (AU-4) is its instrument: the track renders while a
    // stream sounds or something may start one.
    let audio_track = track.kind == TrackKind::Audio;
    let audio_runs = audio_track
        && (track.audio.busy()
            || (input.as_ref().is_some_and(|i| i.clips.is_some())
                && (player_runs || !track.placements.is_empty())));
    if !chain_sounds(&mut *track) && !player_runs && !audio_runs {
        // Not rendered: the next stopped block it renders applies its lanes again. Its strip
        // lines are fed no more: what they hold would multiply only the chain's silence, and
        // left busy they would keep the track heard (#758).
        track.graph.stopped_at = None;
        // Its strip's ramps move on as over a block of silence (module doc > Fades in and
        // out, #759), so that its next sound does not depend on whether a device kept it
        // rendered meanwhile.
        track.graph.mixer.advance(ctx.frames);
        clear_strip(track.devices.as_mut_slice(), &mut track.graph.outgoing);
        return false;
    }
    let frames = ctx.frames as usize;
    let Scratch {
        left,
        right,
        sink,
        merged,
        unused,
        blend,
        post_left,
        post_right,
        strip_left,
        strip_right,
        carry,
    } = scratch;
    sink.clear();
    if track.graph.switch.catch > 0 {
        catch_up(
            track,
            (sink, carry, merged, unused, blend),
            (&mut left[..], &mut right[..]),
            (&mut post_left[..], &mut post_right[..]),
            (&mut strip_left[..], &mut strip_right[..]),
            ring,
            key,
            fade,
            ctx,
        );
    }
    let (left, right) = (&mut left[..frames], &mut right[..frames]);
    left.fill(0.0);
    right.fill(0.0);
    let mut ended = core::mem::take(&mut track.graph.orphan_len);
    if core::mem::take(&mut track.graph.release) {
        // Before the live notes: they reach the chain as it is now and play. It ends the
        // notes of an edited clip too.
        sink.push_note(Event::AllNotesOff { offset: 0 });
        ended = 0;
    }
    // The notes of an edited clip that nothing else ends, before the live notes (the sink
    // keeps their room).
    for &packed in track.graph.orphans.iter().take(ended) {
        if let Some(voice) = VoiceId::new(packed & 0x00FF_FFFF) {
            sink.push_note(Event::NoteOff {
                offset: 0,
                voice,
                key: (packed >> 24) as u8,
            });
        }
    }
    let reads = input.is_some();
    let mut clips = None;
    let mut lane_table = None;
    let mut slot = TrackSlot(0);
    if let Some(input) = input {
        route_live(&input, sink);
        slot = input.slot;
        clips = input.clips;
        lane_table = input.lanes;
    }
    let Track {
        devices,
        scenes,
        placements,
        launch,
        back,
        graph,
        player,
        audio,
        ports,
        instance,
        kind,
        ..
    } = track;
    let kind = *kind;
    let tempo = clips.as_ref().map_or(Tempo::default(), |c| c.tempo);
    let mut audio_track = audio_track.then(|| AudioTrack {
        slot,
        instance: *instance,
        ports: &mut ports[..],
        placements: placements.as_slice(),
        tempo,
    });
    let TrackGraph {
        mixer,
        meter,
        schedule: track_schedule,
        lanes: lane_head,
        lane_expect,
        stopped_at,
        outgoing,
        route,
        switch,
        ..
    } = graph;
    // The track's automation lanes (AM-2, [`crate::automation`]).
    let mut lanes = lane_table
        .map(|table| TrackLanes {
            table,
            head: *lane_head,
        })
        .filter(|l| !l.is_empty());
    // The player plays the track's arrangement, or its launched clip once the grid holds
    // it ([`crate::arrangement`], [`crate::clip_player`]): the schedule is silent
    // meanwhile.
    let mut env = clips.map(|c| Env {
        track: slot,
        clips: c.clips,
        scenes,
        placements: placements.as_slice(),
        launch,
        back,
        quantize: c.quantize,
        meter: c.meter,
        kind,
    });
    let engaged = env.is_some()
        && (player.engaged()
            || player.arrangement_busy()
            || launch_pending(&env)
            || env.as_ref().is_some_and(|e| !e.placements.is_empty()));
    let mut schedule = if reads {
        track_schedule.as_deref_mut()
    } else {
        None
    };
    if engaged && let Some(s) = schedule.take() {
        s.stop(sink);
    }
    let mut player = if engaged {
        env.as_mut().map(|e| (&mut *player, e))
    } else {
        None
    };
    let devices = devices.as_mut_slice();
    let mut chain = |sink: &Sink, from: usize, to: usize, position: f64, step: AudioStep<'_>| {
        // The audio clip player first, in the instrument's place (AU-4).
        if let Some(t) = audio_track.as_mut() {
            render_audio(audio, aio, t, step, from, to, left, right);
        }
        // The devices run the sub-block from their frame 0: its key changes are counted from
        // `from` (#1107).
        let sub = BlockCtx {
            frames: (to - from) as u32,
            transport: Transport {
                position_ticks: position,
                ..ctx.transport.window(from, to)
            },
            ..*ctx
        };
        // A slot whose timing grew pauses what follows it (#761, module doc > Latency): the
        // frames it would see again are neither run after the slot nor mixed.
        let k = (switch.pause as usize).min(to - from);
        let span = if k > 0 {
            Pass {
                track: true,
                first: 0,
                after: usize::from(switch.slot),
                skip: k,
                source: usize::MAX,
            }
        } else {
            Pass::whole(true)
        };
        run_chain(
            devices,
            outgoing,
            sink,
            carry,
            Src::Sink,
            merged,
            unused,
            blend,
            fade,
            &sub,
            &mut left[from..to],
            &mut right[from..to],
            span,
            Some(KeyIn {
                at: Some(from),
                ..key
            }),
        );
        // The mix, with the strip's timed parameters, then the track's meter: after its
        // fader, as the signal enters the sum; straight in at a delay of 0, else through the
        // compensation ring (#749). Behind a chain with a latency, the strip's levels are
        // delayed by it first, so that they land on the sound they belong to (#758).
        let direct = !route.moving() && route.delay() == 0;
        let (pl, pr) = (&mut post_left[from..to], &mut post_right[from..to]);
        let (out_l, out_r) = if direct {
            (&mut out_left[from..to], &mut out_right[from..to])
        } else {
            pl.fill(0.0);
            pr.fill(0.0);
            (&mut *pl, &mut *pr)
        };
        if k > 0 || strip_delayed(devices, outgoing) {
            let (sl, sr) = (&mut strip_left[from..to], &mut strip_right[from..to]);
            mixer.levels_into(sl, sr, timed(sink.params()), fade);
            delay_strip(devices, outgoing, sl, sr, fade, span, None);
            crate::mixer::mix_with(
                (&left[from + k..to], &right[from + k..to]),
                (&sl[k..], &sr[k..]),
                (&mut out_l[k..], &mut out_r[k..]),
                meter,
            );
        } else {
            mixer.mix_into(
                &left[from..to],
                &right[from..to],
                out_l,
                out_r,
                meter,
                timed(sink.params()),
                fade,
            );
        }
        if !direct && k < to - from {
            route.add(ring, from + k, &pl[k..], &pr[k..], fade);
        }
        switch.pause -= k as u32;
        carry.take_lost()
    };
    if !clock.running || clock.segments.is_empty() {
        // Stopped, the lanes apply their value at the playhead once, when the clock stops
        // and at every seek (and after an upload or a rebuilt device); a gesture holds
        // until the next play or seek (AM-2).
        *lane_expect = None;
        if clock.running {
            // A running block without a segment (an `f64` edge of the clock) is not a stop.
            *stopped_at = None;
        } else {
            let at = (clock.position.to_bits(), clock.cues);
            let moved = *stopped_at != Some(at);
            *stopped_at = Some(at);
            if let Some(l) = lanes.as_mut() {
                l.push_frozen(clock.position, moved, sink);
            }
        }
        if let Some(s) = schedule.as_deref_mut() {
            s.stop(sink);
        }
        if let Some((p, env)) = player.as_mut() {
            p.stop(env, sink);
        }
        let step = if reads {
            AudioStep::Stopped {
                clips: player.as_ref().map(|(_, e)| &*e.clips),
            }
        } else {
            AudioStep::Tail
        };
        let lost = chain(sink, 0, frames, clock.position, step);
        resend_lost(&mut lanes, slot, lost);
    } else {
        *stopped_at = None;
        let mut start = 0;
        let mut i = 0;
        let mut position = clock.position;
        // The segment whose pieces are being read, the piece being read (its end and the
        // tick it starts at), and whether the lanes' values of the sub-block that starts at
        // `start` are in the sink ([`crate::automation`]).
        let mut entered = usize::MAX;
        let mut piece: Option<Segment> = None;
        let mut piece_from = Tick::ZERO;
        let mut pushed = false;
        while i < clock.segments.len() && start < frames {
            let segment = clock.segments[i];
            let seg_end = segment.offset + segment.frames;
            if entered != i {
                entered = i;
                piece = None;
                piece_from = segment.from;
                // Values pushed under the last segment's ticks (an empty sub-block kept the
                // sink) are pushed again under this one's: the later ones win.
                pushed = false;
                if let Some(l) = lanes.as_mut()
                    && *lane_expect != Some(segment.from)
                {
                    l.jump();
                }
                *lane_expect = Some(segment.to);
            }
            position = segment.position_at(start);
            // A piece ends at the next point of a lane, or a control period on while a lane
            // moves (AM-2); without lanes it is the whole segment.
            let current = match piece {
                Some(p) => p,
                None => {
                    let cut = match lanes.as_mut() {
                        Some(l) if seg_end > start => {
                            l.piece_end(&segment, clock.frame, start, seg_end)
                        }
                        _ => seg_end,
                    };
                    let p = if cut >= seg_end && piece_from == segment.from {
                        segment
                    } else {
                        segment.piece(start, cut, piece_from)
                    };
                    piece = Some(p);
                    p
                }
            };
            if !pushed
                && seg_end > start
                && let Some(l) = lanes.as_mut()
            {
                l.push_start(&segment, clock.frame, start, sink);
                pushed = true;
            }
            let read = match (schedule.as_deref_mut(), player.as_mut()) {
                (_, Some((p, env))) => p.read(env, &current, start, sink),
                (Some(s), None) => s.read(&current, start, sink),
                (None, None) => Read::Done,
            };
            let piece_end = current.offset + current.frames;
            let end = match read {
                Read::Done => {
                    piece = None;
                    piece_from = current.to;
                    if piece_end >= seg_end {
                        i += 1;
                    }
                    piece_end
                }
                Read::Full(at) => start + at.max(1),
            }
            .min(frames);
            // A segment of no frame (an `f64` edge of the clock) leaves its events to the
            // next sub-block.
            if end > start {
                if let Some(l) = lanes.as_mut() {
                    l.push_end(&segment, clock.frame, start, end, sink);
                }
                let step = audio_step(reads, segment, &player);
                let lost = chain(sink, start, end, position, step);
                resend_lost(&mut lanes, slot, lost);
                sink.clear();
                pushed = false;
                start = end;
            }
        }
        if start < frames {
            // Unreachable: the segments of a running block cover it.
            let step = if reads {
                AudioStep::Stopped {
                    clips: player.as_ref().map(|(_, e)| &*e.clips),
                }
            } else {
                AudioStep::Tail
            };
            chain(sink, start, frames, position, step);
        }
    }
    // An audio clip played once from the grid ended with its last frame (AU-4): the grid's
    // player lets it go.
    // Taken only when the player is there: otherwise it waits for the next block that runs it.
    if let Some((p, env)) = player.as_mut()
        && let Some((clip, anchor)) = audio.take_ended()
    {
        p.audio_ended(env.clips, slot, clip, anchor);
    }

    true
}

/// The audio clip player's step for a sub-block of `segment` (AU-4): what the grid's player
/// said of its read, the clips; a retiring track's streams go on.
fn audio_step<'c>(
    reads: bool,
    segment: Segment,
    player: &'c Option<(&mut crate::clip_player::ClipPlayer, &mut Env<'_>)>,
) -> AudioStep<'c> {
    if !reads {
        return AudioStep::Tail;
    }
    AudioStep::Run {
        segment,
        read: player.as_ref().map(|(p, _)| {
            let (entry, list) = p.handovers();
            let mut handovers = [Handover::default(); HANDOVER_ROOM];
            for (h, x) in handovers.iter_mut().zip(list) {
                *h = *x;
            }
            (entry, handovers, list.len())
        }),
        clips: player.as_ref().map(|(_, e)| &*e.clips),
    }
}

/// Whether the track has a launch order or a `BackToArrangement` its player has not taken yet.
fn launch_pending(env: &Option<Env<'_>>) -> bool {
    env.as_ref().is_some_and(|e| e.launch.is_some() || *e.back)
}

/// The live notes of the track at offset 0, then a release when live events were lost.
/// The sink has room for the whole live block ([`crate::events::LIVE_EVENTS`]).
fn route_live(input: &Input<'_>, sink: &mut Sink) {
    for event in input.live {
        let event = match *event {
            // A live note sounds at the start of the block that takes it, stamped or not
            // (#499): by then its stamp is in the past.
            LiveEvent::NoteOn {
                track,
                pitch,
                velocity,
                ..
            } if track == input.slot => live_voice(pitch).map(|voice| Event::NoteOn {
                offset: 0,
                voice,
                key: pitch,
                velocity: f32::from(velocity.min(127)) / 127.0,
                tune_cents: 0.0,
            }),
            LiveEvent::NoteOff { track, pitch, .. } if track == input.slot => live_voice(pitch)
                .map(|voice| Event::NoteOff {
                    offset: 0,
                    voice,
                    key: pitch,
                }),
            LiveEvent::AllNotesOff { track } if track == input.slot => {
                Some(Event::AllNotesOff { offset: 0 })
            }
            _ => None,
        };
        if let Some(event) = event {
            sink.push_note(event);
        }
    }
    if input.release {
        sink.push_note(Event::AllNotesOff { offset: 0 });
    }
}

/// Where the note stream of a chain comes from at a point of it.
#[derive(Clone, Copy)]
enum Stream {
    /// The track's input.
    Input,
    /// The output of the MIDI effect in this slot.
    Device(usize),
}

/// Which chain [`run_chain`] runs, and which part of it (#761).
#[derive(Clone, Copy, Debug)]
struct Pass {
    /// A track's chain: its slots' timing switches (module doc > Latency); the master's
    /// slots crossfade on their own.
    track: bool,
    /// The first slot run.
    first: usize,
    /// The slots after this one skip the first `skip` frames.
    after: usize,
    skip: usize,
    /// The slot whose holder's line gave the frames of this catch-up (#761), or
    /// `usize::MAX`: its devices removed in front of the slot's device are not run again, and
    /// only a device behind them runs there (#838).
    source: usize,
}

impl Pass {
    /// The whole chain of a track (`track`) or of the master.
    const fn whole(track: bool) -> Self {
        Pass {
            track,
            first: 0,
            after: usize::MAX,
            skip: 0,
            source: usize::MAX,
        }
    }
}

/// Runs a chain in slot order (module doc) over `left` and `right`, one sub-block: each
/// device receives its own parameter values, merged with the note stream of `sink` when it
/// takes notes ([`Sink::merge_for`]). The values come from `src` (`sink` itself, or a buffer
/// of `carry` the master's line filled); after each device with a latency, the values of the
/// next slots go through its event line (#765, module doc > Latency), and the next slots read
/// what it hands on. A slot where a device fades, or where an outgoing device fades out,
/// blends its devices' outputs with the signal entering it (module doc > Device fades), each
/// device run once.
///
/// `pass` says which chain it is (a track's switches its slots' timing, #761) and which part
/// of it runs: from slot `first` on (a catch-up), the slots after `after` running only the
/// frames after the first `skip` (a pause).
#[allow(clippy::too_many_arguments)]
fn run_chain(
    devices: &mut [Option<Box<DeviceEntry>>],
    outgoing: &mut Outgoing,
    sink: &Sink,
    carry: &mut Carry,
    mut src: Src,
    merged: &mut EventBuffer,
    unused: &mut EventBuffer,
    blend: &mut Blend,
    fade: u32,
    block_ctx: &BlockCtx,
    all_left: &mut [f32],
    all_right: &mut [f32],
    pass: Pass,
    key: Option<KeyIn<'_>>,
) {
    let all = all_left.len().min(all_right.len());
    let step = 1.0 / fade.max(1) as f32;
    let mut stream = Stream::Input;
    let mut instrument = false;
    let slots = devices.len();
    // The paused slots run the frames from `skip` on from their frame 0, their events moved
    // back by `skip`: so are the key changes (#1107).
    let paused_ctx = BlockCtx {
        frames: all.saturating_sub(pass.skip) as u32,
        transport: block_ctx.transport.window(pass.skip, all),
        ..*block_ctx
    };
    // One past the last slot too: a device that left the last slot may fade out after it.
    for i in pass.first..=slots {
        // A pause: the slots after `after` run the frames after it only, their values moved
        // to those frames (#761).
        let skip = if i > pass.after { pass.skip } else { 0 };
        if skip >= all && skip > 0 {
            // The whole sub-block is paused after the slot: the values of the slots after it
            // have no frame to land on, so their lanes send them again (#761).
            let (from, _, _, lost) = carry.split(sink, src);
            for (d, e) in from.params() {
                if *d != MIXER_SLOT
                    && usize::from(d.0) > pass.after
                    && matches!(e, Event::ParamValue { .. })
                {
                    lost.mark(*d);
                }
            }
            break;
        }
        if skip > 0 && i == pass.after + 1 {
            let (from, to, next, lost) = carry.split(sink, src);
            to.clear();
            for (d, e) in from.params() {
                if let Event::ParamValue { offset, id, value } = *e {
                    let moved = Event::ParamValue {
                        offset: offset.saturating_sub(skip as u32),
                        id,
                        value,
                    };
                    if !to.push_param(*d, moved) {
                        lost.mark(*d);
                    }
                }
            }
            src = next;
        }
        let ctx = if skip > 0 { &paused_ctx } else { block_ctx };
        let frames = all - skip;
        // The detection inputs of the slot's devices (#952), from the frames it runs.
        let kin = key.map(|k| k.skipped(skip));
        let (left, right) = (&mut all_left[skip..all], &mut all_right[skip..all]);
        // The devices removed from this slot fade out in series, before the device in it
        // (#800): the chain they left goes on around them. The ones replaced in it fade out in
        // parallel with their replacement.
        let at = if outgoing.is_empty() {
            Sounds::default()
        } else {
            outgoing.sounds_at(i)
        };
        // The catch-up of a holder (#761): the frames come from its line, what entered the
        // slot before the device in it already went through them.
        let source = i == pass.source;
        let (before, rest) = devices.split_at_mut(i);
        // A device with a bypass line runs its line even when off (#749).
        let mut entry = rest
            .first_mut()
            .and_then(|e| e.as_deref_mut())
            .and_then(|e| {
                let keep = e.enabled || e.fade > 0.0 || e.device.bypass().is_some();
                keep.then_some(e)
            });
        // A device without a line goes behind the devices removed with a line from its slot
        // (#838): they fade out through their line in front of it, so it receives the slot's
        // old timing (a holder's, until the slot switches, #761; on the master's chain, its
        // line's crossfade to the undelayed signal) and its input never jumps. With no device
        // in the slot (the one behind removed in turn), the removed ones keep that order.
        let behind = at.front && entry.as_deref_mut().is_none_or(goes_behind);
        if source && !behind {
            continue;
        }
        if behind {
            // The removed ones, in series and through their line, in the order they left.
            removed_in_order(
                outgoing, i, source, blend, unused, step, fade, kin, ctx, left, right,
            );
        } else if at.series && !source {
            fade_through_at(
                outgoing, i, None, blend, unused, step, kin, ctx, left, right,
            );
        }
        let leaving = at.parallel || (at.front && !behind);
        let stage = if behind { Stage::Rest } else { Stage::All };
        let holding = pass.track && leaving && !behind && outgoing.holder_at(i).is_some();
        if entry.is_none() && !leaving {
            continue;
        }
        // Whether the device in the slot runs, and with which notes (`None`: no event, it
        // fades out).
        let mut run: Option<Option<Stream>> = None;
        if let Some(entry) = entry.as_deref() {
            let role = entry.device.descriptor().role;
            run = match role {
                DeviceRole::MidiEffect if entry.events_out.is_none() => None,
                // A second instrument is ignored (the project allows one).
                DeviceRole::Instrument if instrument => None,
                _ if !entry.enabled => Some(None),
                _ => Some(Some(stream)),
            };
        }
        let fading = entry
            .as_deref()
            .is_some_and(|e| run.is_some() && e.fade != e.target());
        if fading || leaving {
            blend.dry_left[..frames].copy_from_slice(left);
            blend.dry_right[..frames].copy_from_slice(right);
        }
        // What an outgoing device's difference is taken from: the signal the slot gives
        // without it (the delayed one when the slot's device has a line).
        let mut late = false;
        // How the slot's bypass line read the sub-block: the timing its event line follows.
        let mut timing: Option<Timing> = None;
        'slot: {
            if let Some(entry) = entry {
                let Some(notes_from) = run else {
                    // Not run: its fade has nothing to fade, its line nothing worth keeping, and its
                    // latency counts for nothing (its event line hands on what it holds).
                    entry.fade = entry.target();
                    if let Some(b) = entry.device.bypass() {
                        b.line.clear();
                        b.line.pass();
                        b.off = true;
                        b.warm = 0;
                        timing = Some(Timing::PASS);
                    }
                    if leaving {
                        fade_out_at(
                            outgoing, i, blend, false, stage, unused, fade, kin, ctx, left, right,
                        );
                    }
                    break 'slot;
                };
                // The slot's signal delayed by the device's latency (#749, module doc > Latency).
                let latency = entry.device.latency_frames();
                let own = latency.min(entry.device.max_latency_frames());
                let heard = entry.fade > 0.0;
                if let Some(b) = entry.device.bypass() {
                    late = true;
                    let (ll, lr) = (
                        &mut blend.late_left[..frames],
                        &mut blend.late_right[..frames],
                    );
                    ll.copy_from_slice(left);
                    lr.copy_from_slice(right);
                    // On a track's chain, the line of a device not heard keeps its tap until
                    // the graph switches it (#761); a heard one's follows its device, the dry
                    // side of its fades.
                    let target = if !pass.track || heard || b.glide {
                        latency
                    } else {
                        b.line.tap()
                    };
                    if pass.track && heard && b.off && b.line.tap() != own {
                        // Heard from its first frame (put on a chain nobody heard): its slot's
                        // timing is its own at once, its line with it.
                        b.line.jump(own);
                    }
                    b.line.process(ll, lr, target, fade);
                    if b.glide && b.line.tap() == own && !b.line.crossfading() {
                        b.glide = false;
                    }
                    timing = Some(b.line.timing());
                    let settled_off = !entry.enabled && entry.fade <= 0.0;
                    // A line that waits for its switch: the device is not heard before it.
                    let waits = pass.track && (b.line.tap() != own || b.line.crossfading());
                    // Just switched on and not yet run for its latency (its own line was reset:
                    // `warm` counts from 0 whenever `off` is set), or its slot's timing not yet
                    // its own, or held by the device that left the slot (#761): the slot gives
                    // the delayed signal, its fade held at 0. At a latency of 0 nothing is in
                    // flight: it fades in at once, as a device without a line does (a Compressor
                    // with no look-ahead renders the samples it rendered before #749).
                    let held =
                        holding || (entry.enabled && entry.fade <= 0.0 && (b.warm < own || waits));
                    if settled_off {
                        b.off = true;
                        b.warm = 0;
                    } else {
                        if b.off {
                            b.off = false;
                            b.warm = 0;
                        }
                        b.warm = b.warm.saturating_add(frames as u32);
                    }
                    if settled_off {
                        left.copy_from_slice(ll);
                        right.copy_from_slice(lr);
                        if leaving {
                            fade_out_at(
                                outgoing, i, blend, true, stage, unused, fade, kin, ctx, left,
                                right,
                            );
                        }
                        break 'slot;
                    }
                    if held {
                        // It runs (its line fills) but is not heard yet.
                        let ek = kin.and_then(|k| k.of(entry, frames));
                        run_device(
                            entry,
                            before,
                            notes_from,
                            &mut instrument,
                            &mut stream,
                            i,
                            sink,
                            carry.source(sink, src),
                            merged,
                            unused,
                            ctx,
                            left,
                            right,
                            ek,
                        );
                        // One moved there heard (#800) ducks to the slot's delayed signal
                        // over a fade instead of leaving it at once.
                        duck(
                            entry,
                            &blend.late_left[..frames],
                            &blend.late_right[..frames],
                            step,
                            left,
                            right,
                        );
                        if leaving {
                            fade_out_at(
                                outgoing, i, blend, true, stage, unused, fade, kin, ctx, left,
                                right,
                            );
                        }
                        break 'slot;
                    }
                }
                if holding {
                    // A device put in the slot of one that still holds its timing (#761): it
                    // runs, not heard, until the holder is gone, then fades in on the new
                    // timing. One moved there heard (#800) ducks over a fade first, its state
                    // going on, and comes back the same way.
                    let ek = kin.and_then(|k| k.of(entry, frames));
                    run_device(
                        entry,
                        before,
                        notes_from,
                        &mut instrument,
                        &mut stream,
                        i,
                        sink,
                        carry.source(sink, src),
                        merged,
                        unused,
                        ctx,
                        left,
                        right,
                        ek,
                    );
                    duck(
                        entry,
                        &blend.dry_left[..frames],
                        &blend.dry_right[..frames],
                        step,
                        left,
                        right,
                    );
                    fade_out_at(
                        outgoing, i, blend, false, stage, unused, fade, kin, ctx, left, right,
                    );
                    break 'slot;
                }
                let ek = kin.and_then(|k| k.of(entry, frames));
                run_device(
                    entry,
                    before,
                    notes_from,
                    &mut instrument,
                    &mut stream,
                    i,
                    sink,
                    carry.source(sink, src),
                    merged,
                    unused,
                    ctx,
                    left,
                    right,
                    ek,
                );
                if fading {
                    let (rl, rr): (&[f32], &[f32]) = if late {
                        (&blend.late_left[..frames], &blend.late_right[..frames])
                    } else {
                        (&blend.dry_left[..frames], &blend.dry_right[..frames])
                    };
                    let target = entry.target();
                    let mut g = entry.fade;
                    for (n, (l, r)) in left.iter_mut().zip(right.iter_mut()).enumerate() {
                        g = approach(g, target, step);
                        let (dl, dr) = (rl[n], rr[n]);
                        *l = dl + g * (*l - dl);
                        *r = dr + g * (*r - dr);
                    }
                    entry.fade = g;
                    if g <= 0.0 && !entry.enabled {
                        // Silent now: nothing of it comes back when it is switched on again.
                        entry.device.reset();
                        if let Some(b) = entry.device.bypass() {
                            b.off = true;
                            b.warm = 0;
                        }
                    }
                }
            }
            if leaving {
                fade_out_at(
                    outgoing, i, blend, late, stage, unused, fade, kin, ctx, left, right,
                );
            }
        }
        // The values of the next slots wait for the sound the slot's latency delays (#765).
        if let Some(timing) = timing {
            let (head, tail) = devices.split_at_mut(i + 1);
            let tail: &[Option<Box<DeviceEntry>>] = tail;
            if let Some(b) = head[i].as_deref_mut().and_then(|e| e.device.bypass()) {
                let (from, to, next, lost) = carry.split(sink, src);
                let way = |d: DeviceSlot| way_after(d, i, tail);
                if b.events
                    .carry(from, way, timing.delay(), frames as u32, to, lost)
                {
                    src = next;
                }
            }
        }
    }
}

/// What the event line of slot `i` does with a value for `slot` (#765), `tail` being the
/// slots after `i`: an effect's is delayed (its sound comes through the line's latency), an
/// instrument's or a MIDI effect's is handed on at once (it keeps to its notes, never
/// delayed), and a value of the slots before, of the strip ([`MIXER_SLOT`]) or of an empty
/// slot stays where it is.
fn way_after(slot: DeviceSlot, i: usize, tail: &[Option<Box<DeviceEntry>>]) -> Way {
    way_from(slot, i + 1, tail)
}

/// [`way_after`] for `tail`, the slots of a chain from slot `first` on.
fn way_from(slot: DeviceSlot, first: usize, tail: &[Option<Box<DeviceEntry>>]) -> Way {
    let Some(k) = (slot.0 as usize).checked_sub(first) else {
        return Way::Stay;
    };
    match tail.get(k).and_then(|e| e.as_deref()) {
        _ if slot == MIXER_SLOT => Way::Stay,
        Some(e) if e.device.descriptor().role == DeviceRole::Effect => Way::Delay,
        Some(_) => Way::Pass,
        None => Way::Stay,
    }
}

/// Runs the device of slot `i` over `left` and `right` with its events (module doc): a MIDI
/// effect's output becomes the chain's note stream, an instrument or an effect writes the
/// sound in place. `notes_from` is where its notes come from (`None`: it fades out, no event);
/// its parameter values are those of `params` (`sink`, or what the event lines before it
/// handed on, #765).
#[allow(clippy::too_many_arguments)]
fn run_device(
    entry: &mut DeviceEntry,
    before: &[Option<Box<DeviceEntry>>],
    notes_from: Option<Stream>,
    instrument: &mut bool,
    stream: &mut Stream,
    i: usize,
    sink: &Sink,
    params: &Sink,
    merged: &mut EventBuffer,
    unused: &mut EventBuffer,
    ctx: &BlockCtx,
    left: &mut [f32],
    right: &mut [f32],
    key: Option<Key<'_>>,
) {
    let role = entry.device.descriptor().role;
    // Slots are below `MAX_DEVICES_PER_TRACK`: they fit in a `u16`.
    let slot = DeviceSlot(i.min(usize::from(u16::MAX)) as u16);
    let events: &[Event] = match notes_from {
        // Fading out: no event, its voices and tail ring down.
        None => &[],
        Some(from) => {
            if role == DeviceRole::Instrument {
                *instrument = true;
            }
            let notes: &[Event] = match (role, from) {
                (DeviceRole::Effect, _) => &[],
                (_, Stream::Input) => sink.notes(),
                (_, Stream::Device(j)) => before
                    .get(j)
                    .and_then(|e| e.as_deref())
                    .and_then(|e| e.events_out.as_ref())
                    .map_or(&[], EventBuffer::events),
            };
            let values = params.params_for(slot);
            if values == 0 {
                notes
            } else if notes.len() + values < merged.capacity() {
                params.merge_for(slot, notes, merged);
                merged.events()
            } else {
                // More than the merge holds (after a chained MIDI effect with a large
                // output): the values apply at the sub-block's first frame, and no
                // note is lost.
                for (d, e) in params.params() {
                    if *d == slot
                        && let Event::ParamValue { id, value, .. } = *e
                    {
                        entry.device.set_param(id, value);
                    }
                }
                notes
            }
        }
    };
    let DeviceEntry {
        device, events_out, ..
    } = &mut *entry;
    match role {
        DeviceRole::MidiEffect => {
            let Some(out) = events_out.as_mut() else {
                return;
            };
            out.clear();
            let mut io = AudioIo {
                left,
                right,
                events_out: out,
            };
            device.process(ctx, events, &mut io);
            out.finish();
            out.retain_notes();
            *stream = Stream::Device(i);
        }
        DeviceRole::Instrument | DeviceRole::Effect => {
            unused.clear();
            let mut io = AudioIo {
                left,
                right,
                events_out: unused,
            };
            match key {
                Some(key) => device.process_keyed(ctx, events, &mut io, Some(key)),
                None => device.process(ctx, events, &mut io),
            }
        }
    }
}

/// Moves a device that is held (#761: not heard while its slot's timing is not its own) from
/// its output, in `left` and `right`, to the slot's signal without it (`reference`) by its
/// fade, which goes down to 0 (#800): a device moved there heard leaves the output over a
/// fade, one put there (at 0) gives the reference at once. It fades back in once no longer
/// held.
fn duck(
    entry: &mut DeviceEntry,
    ref_left: &[f32],
    ref_right: &[f32],
    step: f32,
    left: &mut [f32],
    right: &mut [f32],
) {
    let mut g = entry.fade;
    for (n, (l, r)) in left.iter_mut().zip(right.iter_mut()).enumerate() {
        g = approach(g, 0.0, step);
        let (dl, dr) = (ref_left[n], ref_right[n]);
        *l = dl + g * (*l - dl);
        *r = dr + g * (*r - dr);
    }
    entry.fade = g;
}

/// One step of a linear fade from `g` toward `target`.
#[inline]
fn approach(g: f32, target: f32, step: f32) -> f32 {
    if g < target {
        (g + step).min(target)
    } else {
        (g - step).max(target)
    }
}

/// Runs the devices removed from slot `slot` in front of an audio effect without a line in
/// it (#838) over `left` and `right`, in the order they left: one without a line in series
/// ([`fade_through_at`]), one with a line through its line ([`fade_out_at`] over the signal
/// as it is there, the slot giving exactly a holder's output, #761). The chain they left
/// ran them in that order: a device removed after a holder was behind it. In the catch-up of
/// the slot's holder (`source`), the frames come from the holder's line: what ran before it
/// already went through them, so only the ones after it run.
#[allow(clippy::too_many_arguments)]
fn removed_in_order(
    outgoing: &mut Outgoing,
    slot: usize,
    source: bool,
    blend: &mut Blend,
    unused: &mut EventBuffer,
    step: f32,
    fade: u32,
    kin: Option<KeyIn<'_>>,
    ctx: &BlockCtx,
    left: &mut [f32],
    right: &mut [f32],
) {
    let frames = left.len().min(right.len());
    // The holder the catch-up reads ([`Outgoing::holder_at`]): the first one there.
    let mut past = !source;
    for k in 0..outgoing.len() {
        let Some((leave, holder)) = outgoing
            .iter_mut()
            .nth(k)
            .filter(|e| usize::from(e.slot) == slot && e.fade > 0.0)
            .map(|e| (e.leave, holds(e)))
        else {
            continue;
        };
        if !past {
            past = leave == Leave::Front && holder;
            continue;
        }
        match leave {
            Leave::Series => {
                fade_through_at(
                    outgoing,
                    slot,
                    Some(k),
                    blend,
                    unused,
                    step,
                    kin,
                    ctx,
                    left,
                    right,
                );
            }
            Leave::Front => {
                blend.dry_left[..frames].copy_from_slice(left);
                blend.dry_right[..frames].copy_from_slice(right);
                fade_out_at(
                    outgoing,
                    slot,
                    blend,
                    false,
                    Stage::At(k),
                    unused,
                    fade,
                    kin,
                    ctx,
                    left,
                    right,
                );
            }
            Leave::Parallel | Leave::Lined => {}
        }
    }
}

/// Runs the devices removed from slot `slot` over `left` and `right` (#233), in series, before
/// the device in the slot (#800): each runs, with no event, over the signal as it is, and
/// the signal moves to its output by its falling fade (`dry + fade × (wet − dry)`). So a
/// device removed in front of another fades out where it was, and the one after it, moved
/// into its slot, keeps receiving its output while it fades.
#[allow(clippy::too_many_arguments)]
fn fade_through_at(
    outgoing: &mut Outgoing,
    slot: usize,
    only: Option<usize>,
    blend: &mut Blend,
    unused: &mut EventBuffer,
    step: f32,
    kin: Option<KeyIn<'_>>,
    ctx: &BlockCtx,
    left: &mut [f32],
    right: &mut [f32],
) {
    let frames = left.len().min(right.len());
    let Blend {
        old_left,
        old_right,
        ..
    } = blend;
    let (old_left, old_right) = (&mut old_left[..frames], &mut old_right[..frames]);
    for (k, entry) in outgoing.iter_mut().enumerate() {
        if usize::from(entry.slot) == slot
            && entry.leave == Leave::Series
            && entry.fade > 0.0
            && only.is_none_or(|o| o == k)
        {
            old_left.copy_from_slice(&left[..frames]);
            old_right.copy_from_slice(&right[..frames]);
            unused.clear();
            let mut io = AudioIo {
                left: &mut *old_left,
                right: &mut *old_right,
                events_out: &mut *unused,
            };
            let key = kin.and_then(|k| k.of(entry, frames));
            entry.device.process_keyed(ctx, &[], &mut io, key);
            let mut g = entry.fade;
            for n in 0..frames {
                g = approach(g, 0.0, step);
                left[n] += g * (old_left[n] - left[n]);
                right[n] += g * (old_right[n] - right[n]);
            }
            entry.fade = g;
        }
    }
}

/// Adds to `left` and `right` what the devices replaced in slot `slot` (and the removed ones
/// with a line, #800) still give (#233):
/// each runs, with no event, over the signal entering the slot (`blend`'s dry buffers), and
/// its difference from what the slot gives without it (the dry signal, or the delayed one
/// when `late`: the slot's device has a bypass line, #749) is added with its falling fade. A
/// device that left while bypassed (#749) gives its bypass line, not its own output.
#[allow(clippy::too_many_arguments)]
fn fade_out_at(
    outgoing: &mut Outgoing,
    slot: usize,
    blend: &mut Blend,
    late: bool,
    stage: Stage,
    unused: &mut EventBuffer,
    fade: u32,
    kin: Option<KeyIn<'_>>,
    ctx: &BlockCtx,
    left: &mut [f32],
    right: &mut [f32],
) {
    let frames = left.len().min(right.len());
    let step = 1.0 / fade.max(1) as f32;
    let Blend {
        dry_left,
        dry_right,
        old_left,
        old_right,
        late_left,
        late_right,
        wet_left,
        wet_right,
    } = blend;
    let (wet_left, wet_right) = (&mut wet_left[..frames], &mut wet_right[..frames]);
    let (dry_left, dry_right) = (&dry_left[..frames], &dry_right[..frames]);
    let (ref_left, ref_right) = if late {
        (&late_left[..frames], &late_right[..frames])
    } else {
        (dry_left, dry_right)
    };
    let (old_left, old_right) = (&mut old_left[..frames], &mut old_right[..frames]);
    for (k, entry) in outgoing.iter_mut().enumerate() {
        if usize::from(entry.slot) == slot
            && entry.leave != Leave::Series
            && entry.fade > 0.0
            && stage.runs(k, entry)
        {
            old_left.copy_from_slice(dry_left);
            old_right.copy_from_slice(dry_right);
            let latency = entry.device.latency_frames();
            // A device with a line gave its line blended with its own output by its fade when
            // it left (`mix`, #749): it keeps giving that, so its slot's timing never jumps. One
            // that holds its slot's timing (#761) fades its own output into its line, its line
            // keeping its tap until the graph switches it, and stays whole meanwhile.
            let mut holds = false;
            let mix = match entry.device.bypass() {
                Some(b) => {
                    holds = b.hold && !b.glide;
                    let target = if holds { b.line.tap() } else { latency };
                    b.line.process(old_left, old_right, target, fade);
                    Some(b.mix)
                }
                None => None,
            };
            match mix {
                Some(m) if m <= 0.0 => {}
                _ => {
                    let (out_l, out_r): (&mut [f32], &mut [f32]) = if mix.is_some() {
                        wet_left.copy_from_slice(dry_left);
                        wet_right.copy_from_slice(dry_right);
                        (&mut *wet_left, &mut *wet_right)
                    } else {
                        (&mut *old_left, &mut *old_right)
                    };
                    unused.clear();
                    let mut io = AudioIo {
                        left: out_l,
                        right: out_r,
                        events_out: &mut *unused,
                    };
                    let key = kin.and_then(|k| k.of(entry, frames));
                    entry.device.process_keyed(ctx, &[], &mut io, key);
                    if let Some(mut m) = mix {
                        for n in 0..frames {
                            if holds {
                                m = approach(m, 0.0, step);
                            }
                            old_left[n] += m * (wet_left[n] - old_left[n]);
                            old_right[n] += m * (wet_right[n] - old_right[n]);
                        }
                        if holds && let Some(b) = entry.device.bypass() {
                            b.mix = m;
                        }
                    }
                }
            }
            let mut g = entry.fade;
            if holds {
                // The slot gives what the holder gives: exactly, where nothing else moves
                // there (`ref + (old − ref)` would round).
                for n in 0..frames {
                    let (l, r) = (left[n], right[n]);
                    left[n] = if l == ref_left[n] {
                        old_left[n]
                    } else {
                        l + g * (old_left[n] - ref_left[n])
                    };
                    right[n] = if r == ref_right[n] {
                        old_right[n]
                    } else {
                        r + g * (old_right[n] - ref_right[n])
                    };
                }
                // Faded into a line of no delay (a Compressor without look-ahead): it gives
                // the slot's signal as it enters, so there is no timing to switch and it is
                // gone at once (#838; it held the slot for ever before).
                if let Some(b) = entry.device.bypass()
                    && b.mix <= 0.0
                    && b.line.tap() == 0
                    && !b.line.crossfading()
                {
                    // Its strip line, which follows this line, reaches no delay too; the
                    // sweep waits for it to rest.
                    entry.fade = 0.0;
                }
                continue;
            }
            for n in 0..frames {
                g = approach(g, 0.0, step);
                left[n] += g * (old_left[n] - ref_left[n]);
                right[n] += g * (old_right[n] - ref_right[n]);
            }
            entry.fade = g;
        }
    }
}
