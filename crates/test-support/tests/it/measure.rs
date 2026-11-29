//! `project.measure_audio` (#1005) on known signals: two audio tracks, each a sine of its
//! own (220 Hz at 0.25, 330 Hz at 0.125, a whole number of periods per bar), rendered offline
//! as the page does it, natively and through the WASM engine. The levels are the sines' own,
//! muting either track gives its own gap (so a mute of the wrong track fails), both targets
//! give the same numbers, and the project, the session and the history are untouched.

use commands::project::Output as ProjectOutput;
use commands::{Command, Output, track};
use project::{AudioMedia, Frame, Hash, SampleRate, TrackId};
use serde_json::{Value, json};
use test_support::measure::{Target, measure, measure_jobs};
use test_support::{Disk, Session};

const RATE: u32 = 48_000;
/// Three bars at 120 BPM in 4/4.
const SECONDS: u64 = 6;
const LOW: ([u8; 32], f64, f64) = ([0x51; 32], 220.0, 0.25);
const HIGH: ([u8; 32], f64, f64) = ([0x52; 32], 330.0, 0.125);
/// The tolerance of a level against its computed value, in dB: 16-bit samples.
const TOLERANCE_DB: f64 = 0.01;

fn cmd(v: Value) -> Command {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"))
}

/// The 16-bit sample of a tone at frame `f`, as written to the file.
fn sample(hz: f64, amplitude: f64, f: u64) -> i16 {
    ((f as f64 * hz * core::f64::consts::TAU / f64::from(RATE)).sin() * amplitude * 32_767.0)
        .round() as i16
}

/// A stereo 16-bit WAV of `SECONDS`: the same tone on both channels.
fn wav(hz: f64, amplitude: f64) -> Vec<u8> {
    let frames = SECONDS * u64::from(RATE);
    let data = frames as usize * 4;
    let mut w = Vec::with_capacity(44 + data);
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + data as u32).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&RATE.to_le_bytes());
    w.extend_from_slice(&(RATE * 4).to_le_bytes());
    w.extend_from_slice(&4u16.to_le_bytes());
    w.extend_from_slice(&16u16.to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&(data as u32).to_le_bytes());
    for f in 0..frames {
        let v = sample(hz, amplitude, f).to_le_bytes();
        w.extend_from_slice(&v);
        w.extend_from_slice(&v);
    }
    w
}

fn disk() -> Disk {
    let mut d = Disk::default();
    for (media, hz, amplitude) in [LOW, HIGH] {
        d.blob(media, wav(hz, amplitude));
    }
    d
}

/// The two tone tracks, in display order (`LOW` first), and the session that holds them.
fn song() -> (Session, TrackId, TrackId) {
    let mut s = Session::single_synth();
    let tone = |s: &mut Session, media: [u8; 32], name: &str| {
        let track = match s.exec(cmd(json!({"type": "track.create", "kind": "audio"}))) {
            Output::Track(track::Output::Create { track, .. }) => track,
            other => panic!("{other:?}"),
        };
        s.stage_media(AudioMedia {
            hash: Hash(media),
            sample_rate: SampleRate::new(RATE).expect("a rate"),
            channels: 2,
            frames: Frame::new(SECONDS * u64::from(RATE)),
            name: name.into(),
        });
        s.run(cmd(json!({
            "type": "clip.import_audio", "track": track, "media": Hash(media).to_string(),
            "at": {"at": "arrangement", "start": 0}
        })));
        track
    };
    let low = tone(&mut s, LOW.0, "low.wav");
    let high = tone(&mut s, HIGH.0, "high.wav");
    let order: Vec<_> = s
        .state()
        .project
        .tracks_in_order()
        .into_iter()
        .map(|(id, _)| id.clone())
        .filter(|id| *id == low || *id == high)
        .collect();
    assert_eq!(
        order,
        [low.clone(), high.clone()],
        "the tones in display order"
    );
    (s, low, high)
}

/// The levels the answer gives: mix peak and RMS, the second render's, and the gap.
#[derive(Clone, Copy, Debug)]
struct Numbers {
    peak: f64,
    rms: f64,
    without_peak: Option<f64>,
    without_rms: Option<f64>,
    gap: Option<f64>,
}

fn numbers(output: &Output) -> Numbers {
    let Output::Project(ProjectOutput::MeasureAudio {
        mix,
        without_mix,
        rms_gap_db,
        duration_secs,
        ..
    }) = output
    else {
        panic!("{output:?}")
    };
    assert!(
        (duration_secs - 2.0).abs() < 1e-9,
        "one bar: {duration_secs}"
    );
    assert_eq!(mix.silenced_frames, 0);
    assert_eq!(mix.limiter_reduction_db, 0.0);
    Numbers {
        peak: mix.peak_db.expect("the mix sounds"),
        rms: mix.rms_db.expect("the mix sounds"),
        without_peak: without_mix.and_then(|w| w.peak_db),
        without_rms: without_mix.and_then(|w| w.rms_db),
        gap: *rms_gap_db,
    }
}

fn db(linear: f64) -> f64 {
    20.0 * linear.log10()
}

/// The peak over bar 2 of the tones of `tones` summed, as the file's samples give it.
fn peak_of(tones: &[([u8; 32], f64, f64)]) -> f64 {
    let bar = 2 * u64::from(RATE);
    (bar..2 * bar)
        .map(|f| {
            tones
                .iter()
                .map(|(_, hz, a)| f64::from(sample(*hz, *a, f)) / 32_768.0)
                .sum::<f64>()
                .abs()
        })
        .fold(0.0, f64::max)
}

/// The RMS of tones of the amplitudes `a` over whole periods: their powers add.
fn rms_of(amplitudes: &[f64]) -> f64 {
    (amplitudes.iter().map(|a| a * a / 2.0).sum::<f64>()).sqrt()
}

fn close(what: &str, got: f64, want: f64, tolerance: f64) {
    assert!(
        (got - want).abs() <= tolerance,
        "{what}: {got:.4} dB, expected {want:.4} dB"
    );
}

#[test]
fn a_measure_gives_the_level_of_known_sines_and_the_gap_of_each_muted_track() {
    let (s, low, high) = song();
    let state = s.state().clone();
    let disk = disk();
    let scale = 32_767.0 / 32_768.0;

    let alone = numbers(&measure(&state, 2, 2, &[], &disk, Target::Native).output);
    close(
        "mix peak",
        alone.peak,
        db(peak_of(&[LOW, HIGH])),
        TOLERANCE_DB,
    );
    close(
        "mix RMS",
        alone.rms,
        db(rms_of(&[0.25, 0.125]) * scale),
        TOLERANCE_DB,
    );
    assert_eq!((alone.without_rms, alone.gap), (None, None));

    // Muting the second track (330 Hz at 0.125): the 220 Hz tone alone, 0.97 dB down.
    let without_high = measure(
        &state,
        2,
        2,
        std::slice::from_ref(&high),
        &disk,
        Target::Native,
    );
    let n = numbers(&without_high.output);
    close("same mix", n.rms, alone.rms, 1e-9);
    close(
        "peak without the high tone",
        n.without_peak.unwrap(),
        db(0.25 * scale),
        TOLERANCE_DB,
    );
    close(
        "RMS without the high tone",
        n.without_rms.unwrap(),
        db(rms_of(&[0.25]) * scale),
        TOLERANCE_DB,
    );
    close(
        "gap of the high tone",
        n.gap.unwrap(),
        10.0 * (1.25f64).log10(),
        TOLERANCE_DB,
    );

    // Muting the first one instead: 6.99 dB down, the 330 Hz tone alone.
    let n = numbers(
        &measure(
            &state,
            2,
            2,
            std::slice::from_ref(&low),
            &disk,
            Target::Native,
        )
        .output,
    );
    close(
        "peak without the low tone",
        n.without_peak.unwrap(),
        db(0.125 * scale),
        TOLERANCE_DB,
    );
    close(
        "gap of the low tone",
        n.gap.unwrap(),
        10.0 * 5f64.log10(),
        TOLERANCE_DB,
    );

    // Both muted: the second render is silence, and there is no gap to give.
    let n = numbers(&measure(&state, 2, 2, &[low, high], &disk, Target::Native).output);
    assert_eq!((n.without_peak, n.without_rms, n.gap), (None, None, None));

    // The muted render is the only one that changed: its job differs, the project not.
    assert_eq!(&state, s.state());
    let mix = without_high.mix.render();
    let muted = without_high.without_mix.expect("a second render").render();
    assert!(muted.rms() < mix.rms());
}

#[test]
fn a_track_soloed_in_the_session_and_listed_in_without_is_muted_and_the_solo_stays() {
    let (s, low, _) = song();
    let mut state = s.state().clone();
    state.session.solo.insert(low.clone());
    let before = state.clone();
    let measured = measure(
        &state,
        2,
        2,
        std::slice::from_ref(&low),
        &disk(),
        Target::Native,
    );
    let n = numbers(&measured.output);
    // The solo is heard in the first render: the low tone alone.
    close(
        "soloed mix",
        n.rms,
        db(rms_of(&[0.25]) * 32_767.0 / 32_768.0),
        TOLERANCE_DB,
    );
    // Muted, the soloed track leaves silence (the other is silenced by the solo).
    assert_eq!((n.without_rms, n.gap), (None, None));
    assert_eq!(
        state, before,
        "the solo and the mute buttons are as they were"
    );
    assert!(!state.project.tracks[&low].mixer.mute);
}

#[test]
fn the_native_and_wasm_renders_give_the_same_numbers() {
    let (s, _, high) = song();
    let state = s.state().clone();
    let disk = disk();
    let native = numbers(
        &measure(
            &state,
            2,
            2,
            std::slice::from_ref(&high),
            &disk,
            Target::Native,
        )
        .output,
    );
    let wasm = numbers(
        &measure(
            &state,
            2,
            2,
            std::slice::from_ref(&high),
            &disk,
            Target::Wasm,
        )
        .output,
    );
    println!("native {native:?}\nwasm   {wasm:?}");
    for (what, a, b) in [
        ("peak", native.peak, wasm.peak),
        ("rms", native.rms, wasm.rms),
        (
            "peak without",
            native.without_peak.unwrap(),
            wasm.without_peak.unwrap(),
        ),
        (
            "rms without",
            native.without_rms.unwrap(),
            wasm.without_rms.unwrap(),
        ),
        ("gap", native.gap.unwrap(), wasm.gap.unwrap()),
    ] {
        close(what, b, a, 1e-4);
    }
}

#[test]
fn the_jobs_are_refused_like_the_command() {
    let (s, _, _) = song();
    let state = s.state();
    assert!(measure_jobs(state, 3, 2, &[]).is_err());
    assert!(measure_jobs(state, 9, 9, &[]).is_err());
    let mut ids = project::IdGenerator::new(1, 9);
    assert!(measure_jobs(state, 1, 1, &[TrackId::generate(&mut ids)]).is_err());
    let (_, second) = measure_jobs(state, 1, 1, &[]).unwrap();
    assert!(second.is_none());
}
