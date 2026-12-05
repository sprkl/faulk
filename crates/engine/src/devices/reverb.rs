//! The reverb, `faulk.reverb`, displayed "Reverb" (DV-4): an algorithmic room with a size, a
//! damping, a pre-delay and a mix. A [`Device`] of role effect.
//!
//! # Signal
//!
//! The classic Schroeder/Moorer network, in stereo. The two channels are summed to a mono
//! input, delayed by the pre-delay, and fed to one tank of `2 * COMBS` parallel feedback comb
//! filters (two banks of [`COMBS`], the second [`SPREAD`] frames longer per comb, summed). Each
//! comb has a one-pole low-pass in its feedback path (the damping: high frequencies die faster
//! than low ones, like the air and the walls of a room). The tank feeds two chains of
//! [`ALLPASSES`] series all-pass filters, one per channel, of different lengths: they thicken
//! the echo density and decorrelate the two outputs into a wide image. The output is
//! `dry * (1 - mix) + wet * mix`; the dry signal is never touched.
//!
//! The two channels share the tank because a feedback comb colours what it rings: its
//! resonances stand tens of dB above its troughs, every `1 / delay` hertz. With one bank per
//! channel (before #1089), a held chord whose partials fell on the resonances of one bank and
//! between those of the other came out up to 12 dB louder on one side, during the note and in
//! its tail; noise and impulses, spread over many resonances, stayed balanced. An all-pass
//! passes every frequency at the same gain, so for a steady sound both outputs now have the
//! same level whatever the notes; the chains differ only in phase, which keeps the image wide.
//! The right chain's lengths ([`ALLPASS_LENGTHS_RIGHT`]) were chosen among prime lengths, on
//! held chords, noise and impulses at several sizes and rates
//! (`crates/engine/tests/it/reverb.rs`): the levels stay within 0.5 dB during a held note and
//! 1 dB in its tail, the noise and impulse responses stay decorrelated, and the correlation of
//! the two sides on held chords stays below the previous network's. Its total length stays
//! close to the left one's: a much longer chain delays the low end of the tail on its side,
//! which reads louder while the tail decays.
//!
//! What stays: the dry signal, added at `mix`, is coherent with the reverberation of a steady
//! sound and adds to each side at another phase, so while a chord is held the mixed sides can
//! still differ by a few dB (on the chords of the test, at most 2.9 dB at mix 0.45 and 2 dB at
//! 0.25, against 4 dB and 1.5 dB with one bank per channel); the reverberation itself, and the
//! tail once the dry sound has stopped, stay centred.
//!
//! # Size and decay
//!
//! `size` (0 to 1) sets the reverberation time `RT60 = 0.3 s * 25^size`: 0.3 s (a small room)
//! at 0, 1.5 s at the default 0.5, 7.5 s (a hall) at 1. It acts on the feedback gain of every
//! comb, `g = 10^(-3 * delay / RT60)`, so each comb loses 60 dB in exactly `RT60` at low
//! frequencies; the lengths of the lines are fixed (a length that moved would sweep the pitch
//! of the tail). The damping shortens the tail of the high frequencies only. The gain of every
//! comb stays below 1 (at most 0.977: the shortest comb, 25 ms, at 7.5 s), so the tail always decays. The input
//! of a comb is scaled by `sqrt(1 - g^2)`: the energy of an impulse response is the same at
//! every size (a longer room is not louder for a drum hit), and white noise comes out at the
//! level it went in.
//!
//! The gains are recomputed every [`CONTROL_PERIOD`] frames while `size` changes (the
//! `exp2` calls stay off the per-frame loop); the counter lives in the device, so the result
//! does not depend on how the host cuts the blocks.
//!
//! The mono input goes through a DC blocker (a high-pass below 10 Hz) so that a constant
//! offset does not pile up in the combs.
//!
//! The input is sanitized before it enters the network: a non-finite sample is 0, a
//! magnitude beyond 1e6 is clamped and a magnitude below 1e-20 is flushed to 0. Every state
//! the network keeps is flushed the same way, so no denormal ever circulates in a loop.
//!
//! # Memory
//!
//! Every line is allocated in the factory ([`Reverb::new`]), for the sample rate of the setup
//! (at most [`MAX_SAMPLE_RATE`]); `process` allocates nothing.
//!
//! [`Device::reset`] takes constant time: the lines are not wiped, `age`, the frames
//! processed since the reset, hides what they hold (a line read before `age` reaches its
//! length returns 0).
//!
//! # Parameters and smoothing
//!
//! `size`, `damping` and `mix` are continuous and follow the linear ramp their descriptor declares
//! (`mix` 20 ms, `size` and `damping` 50 ms). `predelay` takes effect as `time_change` says (its
//! descriptor declares no ramp: the response is the device's own, the Echo's, shared in
//! [`time_change`]): **Glide** (default) moves the pre-delay in use toward its target by at most
//! [`PREDELAY_SLEW`] frame per frame, so the pitch of the reverb bends by 25% at most while it
//! moves, like a tape, and never jumps (a ramp over a fixed time would read the line several times
//! faster than real time on a large move); **Fade** reads the line at the old and at the new
//! pre-delay and crossfades them over [`FADE_SECONDS`]: the pitch is kept; **Jump** reads at the
//! new pre-delay from the frame the change arrives (a click on sustained sound). `time_change` is
//! stepped (never smoothed). The poles of the DC blocker and of the damping are scaled to the sample
//! rate, so their cutoffs do not depend on it. Every value goes through
//! [`ParamDescriptor::sanitize`].

use super::Builtin;
use super::time_change::{self, DelayMotion, GlideLaw, Read, TimeChange};
use crate::device::{
    AudioIo, BlockCtx, Device, DeviceDescriptor, DeviceRole, DeviceSetup, Event, MAX_SAMPLE_RATE,
    ParamDescriptor, Scale, Unit, event_frame,
};
use crate::msg::{DeviceKind, MsgError, ParamId, try_box};
use crate::param::Smoother;

/// Ids of the parameters.
pub const SIZE: u32 = 0;
pub const DAMPING: u32 = 1;
pub const PREDELAY: u32 = 2;
pub const MIX: u32 = 3;
/// What happens when the pre-delay changes (appended: the ids above never move).
pub const TIME_CHANGE: u32 = 4;
/// The values of `time_change` and the length of the Fade (shared with the Echo, see
/// [`time_change`]).
pub use super::time_change::{FADE, FADE_SECONDS, GLIDE, JUMP};

/// Parallel comb filters per channel, and series all-pass filters per channel.
pub const COMBS: usize = 8;
pub const ALLPASSES: usize = 4;
/// Shortest and longest reverberation time, in seconds (`size` 0 and 1).
pub const RT60_MIN: f32 = 0.3;
pub const RT60_MAX: f32 = 7.5;
/// Longest pre-delay, in seconds.
pub const MAX_PREDELAY_SECONDS: f32 = 0.2;

/// Lengths of the lines at 44.1 kHz, in frames (scaled to the sample rate of the setup).
const COMB_LENGTHS: [usize; COMBS] = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASS_LENGTHS: [usize; ALLPASSES] = [556, 441, 341, 225];
/// Lengths of the right channel's all-passes at 44.1 kHz (the left one's are
/// [`ALLPASS_LENGTHS`]): primes, so that no echo of one chain lands on an echo of the other.
const ALLPASS_LENGTHS_RIGHT: [usize; ALLPASSES] = [509, 547, 433, 293];
/// Frames added to every comb of the tank's second bank (at 44.1 kHz).
const SPREAD: usize = 23;
const REFERENCE_RATE: f32 = 44_100.0;
/// Feedback of the all-pass filters.
const ALLPASS_FEEDBACK: f32 = 0.5;
/// Gain of the sum of a bank of combs: `1 / sqrt(COMBS)`, so uncorrelated combs add up to the
/// level of one.
const WET_GAIN: f32 = 0.353_553_4;
/// Gain of the sum of the tank's two banks: `1 / sqrt(2)`, for the same reason.
const TANK_GAIN: f32 = core::f32::consts::FRAC_1_SQRT_2;
/// Largest pole of the damping filter (at `damping` 1) at [`RATE_REFERENCE`].
const DAMPING_POLE_MAX: f32 = 0.9;
/// The sample rate the per-sample constants above are tuned for.
const RATE_REFERENCE: f32 = 48_000.0;
/// Fastest the pre-delay moves under Glide, in frames per frame.
const PREDELAY_SLEW: f32 = 0.25;
/// Cutoff of the DC blocker of the input, in hertz.
const DC_HZ: f32 = 8.0;
/// Frames between two recomputations of the comb gains.
const CONTROL_PERIOD: u32 = 16;
/// The input is clamped to this magnitude; below [`DENORMAL_FLOOR`] it is flushed.
const INPUT_LIMIT: f32 = 1e6;
const DENORMAL_FLOOR: f32 = 1e-20;
/// Frames kept past the longest pre-delay, for the interpolation.
const GUARD_FRAMES: usize = 4;

/// Frames of a line of `length` at 44.1 kHz, for the sample rate `rate`.
const fn scaled(length: usize, rate: f64) -> usize {
    let frames = length as f64 * rate / REFERENCE_RATE as f64;
    let whole = frames as usize;
    let whole = if (whole as f64) < frames {
        whole + 1
    } else {
        whole
    };
    if whole < 2 { 2 } else { whole }
}

/// Bytes of every line at [`MAX_SAMPLE_RATE`] (an upper bound: `new` rounds to nearest).
const LINES_BYTES: u64 = {
    let rate = MAX_SAMPLE_RATE as f64;
    let mut frames = 0usize;
    let mut i = 0;
    while i < COMBS {
        frames += scaled(COMB_LENGTHS[i], rate) + scaled(COMB_LENGTHS[i] + SPREAD, rate);
        i += 1;
    }
    let mut i = 0;
    while i < ALLPASSES {
        frames += scaled(ALLPASS_LENGTHS[i], rate) + scaled(ALLPASS_LENGTHS_RIGHT[i], rate);
        i += 1;
    }
    frames += (MAX_PREDELAY_SECONDS as f64 * rate) as usize + GUARD_FRAMES + 2;
    frames as u64 * size_of::<f32>() as u64
};

/// The descriptor of the reverb (CT-5): `faulk.reverb`, displayed "Reverb" (one English name,
/// never translated). The defaults are the values of [`Reverb::new`]: size 0.5 (1.5 s),
/// damping 0.5, 10 ms of pre-delay, 25% mix.
pub const DESCRIPTOR: DeviceDescriptor = DeviceDescriptor {
    sidechain: false,
    kind: "faulk.reverb",
    kind_id: DeviceKind(4),
    version: 1,
    name: "Reverb",
    role: DeviceRole::Effect,
    memory_bytes: size_of::<Reverb>() as u64 + LINES_BYTES,
    midi_output: None,
    named_keys: &[],
    params: &[
        ParamDescriptor {
            id: ParamId(SIZE),
            key: "size",
            description: "Size of the room, from 0 to 1: a small room (about 0.3 seconds of reverberation) up to a hall (about 7.5 seconds).",
            unit: Unit::None,
            min: 0.0,
            max: 1.0,
            default: 0.5,
            scale: Scale::Linear,
            step: 0.0,
            smoothing_seconds: 0.05,
            values: &[],
        },
        ParamDescriptor {
            id: ParamId(DAMPING),
            key: "damping",
            description: "How fast the high frequencies die in the tail, from 0 to 1: bright and open at 0, dark and soft at 1.",
            unit: Unit::None,
            min: 0.0,
            max: 1.0,
            default: 0.5,
            scale: Scale::Linear,
            step: 0.0,
            smoothing_seconds: 0.05,
            values: &[],
        },
        ParamDescriptor {
            id: ParamId(PREDELAY),
            key: "predelay",
            description: "Time between the dry sound and the start of the reverb, from 0 to 0.2 seconds: more room to hear the sound before its tail. A new value takes effect as time_change says.",
            unit: Unit::Seconds,
            min: 0.0,
            max: MAX_PREDELAY_SECONDS as f64,
            default: 0.01,
            scale: Scale::Linear,
            step: 0.0,
            smoothing_seconds: 0.0,
            values: &[],
        },
        ParamDescriptor {
            id: ParamId(MIX),
            key: "mix",
            description: "Balance between the dry sound (0) and the reverb (1).",
            unit: Unit::None,
            min: 0.0,
            max: 1.0,
            default: 0.25,
            scale: Scale::Linear,
            step: 0.0,
            smoothing_seconds: 0.02,
            values: &[],
        },
        ParamDescriptor {
            id: ParamId(TIME_CHANGE),
            key: "time_change",
            description: "What a new pre-delay does while the reverb rings. Glide: slides like a tape, pitch of the tail bends up to 25%. Fade: 50 ms crossfade, pitch kept, later changes wait. Jump: at once, may click.",
            unit: Unit::None,
            min: 0.0,
            max: 2.0,
            default: 0.0,
            scale: Scale::Linear,
            step: 1.0,
            smoothing_seconds: 0.0,
            values: time_change::VALUES,
        },
    ],
};

/// The reverb's line of the registry ([`super::REGISTRY`]).
pub const BUILTIN: Builtin = Builtin {
    descriptor: &DESCRIPTOR,
    factory,
};

/// Builds a reverb for `setup`, off the audio path: every line is allocated here, with a
/// fallible allocation.
pub fn factory(setup: &DeviceSetup) -> Result<Box<dyn Device>, MsgError> {
    Ok(try_box(Reverb::new(setup.sample_rate)?)?)
}

fn sanitize(x: f32) -> f32 {
    if !x.is_finite() || x.abs() < DENORMAL_FLOOR {
        0.0
    } else {
        x.clamp(-INPUT_LIMIT, INPUT_LIMIT)
    }
}

fn flush(x: f32) -> f32 {
    if x.abs() < DENORMAL_FLOOR { 0.0 } else { x }
}

/// A circular line of `buf.len()` frames: the sample at `pos` is the oldest one.
#[derive(Debug)]
struct Line {
    buf: Box<[f32]>,
    pos: usize,
}

impl Line {
    /// A line of `frames` zeroed samples, or a typed error when the memory is refused.
    fn new(frames: usize) -> Result<Self, MsgError> {
        let mut v = Vec::new();
        v.try_reserve_exact(frames)
            .map_err(|_| MsgError::OutOfMemory {
                bytes: frames.saturating_mul(size_of::<f32>()),
            })?;
        v.resize(frames, 0.0);
        Ok(Self {
            buf: v.into_boxed_slice(),
            pos: 0,
        })
    }

    /// The oldest sample, or 0 while it predates the last reset (`age` frames processed).
    fn oldest(&self, age: u32) -> f32 {
        if age as usize >= self.buf.len() {
            self.buf[self.pos]
        } else {
            0.0
        }
    }

    /// Replaces the oldest sample by `x` and moves on.
    fn push(&mut self, x: f32) {
        self.buf[self.pos] = x;
        self.pos += 1;
        if self.pos == self.buf.len() {
            self.pos = 0;
        }
    }
}

/// A comb filter with a damped feedback.
#[derive(Debug)]
struct Comb {
    line: Line,
    /// State of the damping low-pass.
    lowpass: f32,
    /// Feedback gain and input gain, from `size`.
    gain: f32,
    input: f32,
}

/// A bank of combs, half of the tank, and the all-pass chain of one output channel.
#[derive(Debug)]
struct Channel {
    combs: [Comb; COMBS],
    allpasses: [Line; ALLPASSES],
}

impl Channel {
    /// The combs `extra` frames longer than [`COMB_LENGTHS`], the all-passes of `allpasses`
    /// (lengths at 44.1 kHz, scaled to `rate`).
    fn new(rate: f32, extra: usize, allpasses: [usize; ALLPASSES]) -> Result<Self, MsgError> {
        let rate = f64::from(rate.min(MAX_SAMPLE_RATE));
        let length = |frames_at_reference: usize| {
            let frames = (frames_at_reference as f64 * rate / f64::from(REFERENCE_RATE)).round();
            (frames as usize).max(2)
        };
        let comb = |i: usize| -> Result<Comb, MsgError> {
            Ok(Comb {
                line: Line::new(length(COMB_LENGTHS[i] + extra))?,
                lowpass: 0.0,
                gain: 0.0,
                input: 0.0,
            })
        };
        // Built in order: the first failure is returned, what was built is freed.
        let combs = [
            comb(0)?,
            comb(1)?,
            comb(2)?,
            comb(3)?,
            comb(4)?,
            comb(5)?,
            comb(6)?,
            comb(7)?,
        ];
        let allpasses = [
            Line::new(length(allpasses[0]))?,
            Line::new(length(allpasses[1]))?,
            Line::new(length(allpasses[2]))?,
            Line::new(length(allpasses[3]))?,
        ];
        Ok(Self { combs, allpasses })
    }

    /// Sets the feedback of every comb for a reverberation time of `rt60` seconds.
    fn set_decay(&mut self, rate: f32, rt60: f32) {
        // 10^(-3 t / rt60) = 2^(-3 log2(10) t / rt60)
        const K: f32 = -3.0 * core::f32::consts::LOG2_10;
        for comb in &mut self.combs {
            let t = comb.line.buf.len() as f32 / rate;
            let gain = (K * t / rt60).exp2().clamp(0.0, 0.999);
            comb.gain = gain;
            comb.input = (1.0 - gain * gain).max(0.0).sqrt();
        }
    }

    fn clear_filters(&mut self) {
        for comb in &mut self.combs {
            comb.lowpass = 0.0;
        }
    }

    /// One frame of the bank for the mono input `x`: the sum of its combs, scaled by
    /// [`WET_GAIN`].
    fn combs(&mut self, x: f32, pole: f32, age: u32) -> f32 {
        let mut sum = 0.0;
        for comb in &mut self.combs {
            let out = comb.line.oldest(age);
            sum += out;
            comb.lowpass = flush(out + (comb.lowpass - out) * pole);
            comb.line
                .push(flush(x * comb.input + comb.lowpass * comb.gain));
        }
        sum * WET_GAIN
    }

    /// One frame of the all-pass chain for the tank's output `y`.
    fn diffuse(&mut self, mut y: f32, age: u32) -> f32 {
        for line in &mut self.allpasses {
            let buffered = line.oldest(age);
            line.push(flush(y + buffered * ALLPASS_FEEDBACK));
            y = buffered * (1.0 - ALLPASS_FEEDBACK * ALLPASS_FEEDBACK) - y * ALLPASS_FEEDBACK;
        }
        flush(y)
    }
}

#[derive(Debug)]
pub struct Reverb {
    sample_rate: f32,
    left: Channel,
    right: Channel,
    predelay: Line,
    size: Smoother,
    damping: Smoother,
    /// The pre-delay in use, the one it moves toward and what a change does
    /// (`time_change`), in frames.
    motion: DelayMotion,
    /// The longest pre-delay the line holds, in frames.
    max_delay: f32,
    /// The DC blocker's pole, scaled to the sample rate.
    dc_pole: f32,
    /// The damping filter's pole and the `damping` it was computed for. The pole is raised to
    /// `RATE_REFERENCE / sample_rate`: the cutoff stays where it is at 48 kHz.
    pole: f32,
    pole_for: f32,
    mix: Smoother,
    ramp_frames: [u32; 3],
    /// The `size` the comb gains were computed for.
    decay_size: f32,
    /// Frames processed, to space the gain updates (wraps; only its remainder matters).
    clock: u32,
    /// State of the DC blocker of the input.
    dc_in: f32,
    dc_out: f32,
    /// Frames processed since the build or the last reset, saturating: a line read before
    /// `age` reaches its length holds nothing of the present.
    age: u32,
}

impl Reverb {
    /// A reverb at its defaults, with its lines allocated for `sample_rate`.
    pub fn new(sample_rate: f32) -> Result<Self, MsgError> {
        let sample_rate = if sample_rate.is_finite() && sample_rate >= 8_000.0 {
            sample_rate
        } else {
            48_000.0
        };
        let default = |id: u32| DESCRIPTOR.param(ParamId(id)).map_or(0.0, |d| d.default) as f32;
        let ramp = |id: u32| {
            DESCRIPTOR
                .param(ParamId(id))
                .map_or(0, |d| d.smoothing_frames(sample_rate))
        };
        let predelay_frames = (MAX_PREDELAY_SECONDS * sample_rate.min(MAX_SAMPLE_RATE)).ceil()
            as usize
            + GUARD_FRAMES;
        let mut reverb = Self {
            sample_rate,
            left: Channel::new(sample_rate, 0, ALLPASS_LENGTHS)?,
            right: Channel::new(sample_rate, SPREAD, ALLPASS_LENGTHS_RIGHT)?,
            predelay: Line::new(predelay_frames)?,
            size: Smoother::new(default(SIZE)),
            damping: Smoother::new(default(DAMPING)),
            motion: DelayMotion::new(
                sample_rate,
                GlideLaw::Constant {
                    step: f64::from(PREDELAY_SLEW),
                },
                f64::from(default(PREDELAY) * sample_rate),
            ),
            max_delay: (predelay_frames - GUARD_FRAMES) as f32,
            dc_pole: 1.0 - core::f32::consts::TAU * DC_HZ / sample_rate,
            pole: 0.0,
            pole_for: -1.0,
            mix: Smoother::new(default(MIX)),
            ramp_frames: [ramp(SIZE), ramp(DAMPING), ramp(MIX)],
            decay_size: default(SIZE),
            clock: 0,
            dc_in: 0.0,
            dc_out: 0.0,
            age: 0,
        };
        reverb.apply_decay(reverb.decay_size);
        Ok(reverb)
    }

    /// The mono input without its constant component: a steady offset would pile up in the
    /// feedback combs (their gain at 0 Hz is up to 10) and come out as a loud offset.
    fn block_dc(&mut self, x: f32) -> f32 {
        let y = flush(x - self.dc_in + self.dc_pole * self.dc_out);
        self.dc_in = x;
        self.dc_out = y;
        y
    }

    /// Computes the damping filter's pole for `damping` (0 to 1).
    fn set_pole(&mut self, damping: f32) {
        let at_reference = damping * DAMPING_POLE_MAX;
        self.pole = if at_reference > 0.0 {
            at_reference
                .powf(RATE_REFERENCE / self.sample_rate)
                .min(0.999)
        } else {
            0.0
        };
        self.pole_for = damping;
    }

    /// Computes the comb gains for `size`.
    fn apply_decay(&mut self, size: f32) {
        let rt60 = RT60_MIN * (size.clamp(0.0, 1.0) * (RT60_MAX / RT60_MIN).log2()).exp2();
        self.left.set_decay(self.sample_rate, rt60);
        self.right.set_decay(self.sample_rate, rt60);
        self.decay_size = size;
    }

    fn set_value(&mut self, id: ParamId, value: f32) {
        let Some(desc) = DESCRIPTOR.param(id) else {
            return;
        };
        let Some(value) = desc.sanitize(value) else {
            return;
        };
        match id.0 {
            SIZE => self.size.set(value, self.ramp_frames[0]),
            DAMPING => self.damping.set(value, self.ramp_frames[1]),
            PREDELAY => self.motion.set_target(f64::from(
                (value * self.sample_rate).clamp(0.0, self.max_delay),
            )),
            TIME_CHANGE => self.motion.set_mode(TimeChange::from_value(value)),
            MIX => self.mix.set(value, self.ramp_frames[2]),
            _ => {}
        }
    }

    /// The pre-delay line read `delay` frames back (linear interpolation); the present sample
    /// has been pushed, so it is one before `pos`.
    fn tap(&self, delay: f64) -> f32 {
        let len = self.predelay.buf.len();
        let delay = (delay as f32).clamp(0.0, self.max_delay);
        let whole = delay as usize;
        let frac = delay - whole as f32;
        let at = |back: usize| {
            let pos = self.predelay.pos;
            let index = if pos > back {
                pos - back - 1
            } else {
                pos + len - back - 1
            };
            self.predelay.buf[index]
        };
        let age = self.age as usize;
        let newer = if whole < age { at(whole) } else { 0.0 };
        let older = if whole + 1 < age { at(whole + 1) } else { 0.0 };
        newer + (older - newer) * frac
    }

    /// Renders the frames of `left` and `right` (same length).
    fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        for (l, r) in left.iter_mut().zip(right.iter_mut()) {
            let size = self.size.next_value();
            if self.clock.is_multiple_of(CONTROL_PERIOD) && size != self.decay_size {
                self.apply_decay(size);
            }
            self.clock = self.clock.wrapping_add(1);
            let damping = self.damping.next_value().clamp(0.0, 1.0);
            if damping != self.pole_for {
                self.set_pole(damping);
            }
            let pole = self.pole;
            let mix = self.mix.next_value().clamp(0.0, 1.0);
            let read = self.motion.advance();

            let (dry_l, dry_r) = (sanitize(*l), sanitize(*r));
            self.age = self.age.saturating_add(1);
            // Pre-delay: write the present, read it back as `time_change` says.
            let mono = self.block_dc((dry_l + dry_r) * 0.5);
            self.predelay.push(mono);
            let x = match read {
                Read::At(delay) => self.tap(delay),
                Read::Crossfade {
                    from,
                    to,
                    from_gain,
                    to_gain,
                } => self.tap(from) * from_gain + self.tap(to) * to_gain,
            };

            // One tank for both channels (#1089), then each channel's all-passes.
            let age = self.age - 1;
            let tank = (self.left.combs(x, pole, age) + self.right.combs(x, pole, age)) * TANK_GAIN;
            let wet_l = self.left.diffuse(tank, age);
            let wet_r = self.right.diffuse(tank, age);
            *l = flush(dry_l * (1.0 - mix) + wet_l * mix);
            *r = flush(dry_r * (1.0 - mix) + wet_r * mix);
        }
    }
}

impl Device for Reverb {
    fn descriptor(&self) -> &'static DeviceDescriptor {
        &DESCRIPTOR
    }

    /// Renders the frames between events and applies each event at its frame
    /// ([`event_frame`]).
    fn process(&mut self, ctx: &BlockCtx, events: &[Event], io: &mut AudioIo<'_>) {
        let frames = (ctx.frames as usize).min(io.left.len()).min(io.right.len());
        let mut cursor = 0;
        for event in events {
            let at = event_frame(event.offset(), cursor, frames);
            if at > cursor {
                self.render(&mut io.left[cursor..at], &mut io.right[cursor..at]);
                cursor = at;
            }
            if let Event::ParamValue { id, value, .. } = *event {
                self.set_value(id, value);
            }
        }
        if frames > cursor {
            self.render(&mut io.left[cursor..frames], &mut io.right[cursor..frames]);
        }
    }

    fn set_param(&mut self, id: ParamId, value: f32) {
        self.set_value(id, value);
    }

    /// Empties the tail and snaps the ramps; the parameter values are kept. Constant time:
    /// the lines are not touched, `age` hides what they hold (only the damping filters, 16
    /// numbers, are zeroed).
    fn reset(&mut self) {
        self.age = 0;
        self.dc_in = 0.0;
        self.dc_out = 0.0;
        self.left.clear_filters();
        self.right.clear_filters();
        self.size.snap();
        self.damping.snap();
        let damping = self.damping.next_value();
        self.set_pole(damping);
        self.motion.snap();
        self.mix.snap();
        let size = self.size.next_value();
        self.apply_decay(size);
        self.size.snap();
    }
}
