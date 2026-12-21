//! #1237: the fades of an audio placement, built by commands and heard. A steady tone placed
//! for 4 s (120 bpm: 7680 ticks) with a fade-in of two beats (1 s) and a fade-out of four
//! (2 s): its level against the same placement without fades is 0 at the start, -3 dB halfway
//! (equal power), full at the end of the fade-in, -3 dB halfway through the fade-out and 0 at
//! the end, in the export natively and through the WASM engine (the page's), in the playback,
//! and in `project.measure_audio`. A trim keeps the fade-out at the new end, a split plays like
//! the whole placement through the cut, and a seek into a fade lands at its level. The engine
//! reads the file through the disk planner, served from the blobs ([`test_support::Disk`]).
//! Two listening files go to `.qa/renders/`: `1237-before.wav` and `1237-after.wav`.

use commands::export::{ExportBitDepth, ExportSettings};
use commands::project::Output as ProjectOutput;
use commands::{Command, Output, clip, track};
use project::{AudioMedia, ClipId, Frame, Hash, PlacementId, SampleRate};
use serde_json::{Value, json};
use test_support::export::{Exported, export_native_with_disk, export_wasm_with_disk};
use test_support::measure::{Target, measure};
use test_support::{Disk, PARITY_TOLERANCE, Render, SAMPLE_RATE, Session, render_native_with_disk};

fn cmd(v: Value) -> Command {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"))
}

const MEDIA: [u8; 32] = [0x5f; 32];
const RATE: u32 = 48_000;
/// 4 s of a steady 441 Hz tone (a whole number of periods in 10 ms windows).
const SECONDS: u64 = 4;
/// 120 bpm: a second is 1920 ticks, a beat 960.
const TICKS_PER_SECOND: i64 = 1920;
const BEAT: i64 = 960;
const HALF: f64 = core::f64::consts::FRAC_1_SQRT_2;

fn wav() -> Vec<u8> {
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
        let v = (f as f64 * 441.0 * core::f64::consts::TAU / f64::from(RATE)).sin() * 12_000.0;
        for _ in 0..2 {
            w.extend_from_slice(&(v as i16).to_le_bytes());
        }
    }
    w
}

fn disk() -> Disk {
    let mut d = Disk::default();
    d.blob(MEDIA, wav());
    d
}

/// An audio track with the tone placed whole at tick 0; the clip and its placement.
fn song() -> (Session, ClipId, PlacementId) {
    let mut s = Session::single_synth();
    let track = match s.exec(cmd(json!({"type": "track.create", "kind": "audio"}))) {
        Output::Track(track::Output::Create { track, .. }) => track,
        other => panic!("{other:?}"),
    };
    s.stage_media(AudioMedia {
        hash: Hash(MEDIA),
        sample_rate: SampleRate::new(RATE).expect("a rate"),
        channels: 2,
        frames: Frame::new(SECONDS * u64::from(RATE)),
        name: "tone.wav".into(),
    });
    match s.exec(cmd(json!({
        "type": "clip.import_audio", "track": track, "media": Hash(MEDIA).to_string(),
        "at": {"at": "arrangement", "start": 0}
    }))) {
        Output::Clip(clip::Output::ImportAudio {
            clip,
            placement: Some(p),
        }) => (s, clip, p),
        other => panic!("{other:?}"),
    }
}

/// [`song`] with a fade-in of two beats and a fade-out of four.
fn faded() -> (Session, ClipId, PlacementId) {
    let (mut s, clip, p) = song();
    s.run(cmd(json!({
        "type": "arrangement.set_fades", "placement": p,
        "fade_in": 2 * BEAT, "fade_out": 4 * BEAT
    })));
    (s, clip, p)
}

fn settings() -> ExportSettings {
    ExportSettings {
        bit_depth: ExportBitDepth::Float32,
        sample_rate: RATE,
        ..ExportSettings::default()
    }
}

fn exported(s: &Session) -> Exported {
    let e = export_native_with_disk(s.state(), settings(), &disk());
    assert!(e.missing.is_empty(), "{:?}", e.missing);
    assert_eq!((e.underruns, e.silenced), (0, 0));
    e
}

/// The level of `a` against `b` over 10 ms centred on `secs` seconds from `from`.
fn ratio(a: &Render, b: &Render, secs: f64) -> f64 {
    let window = (secs as f32 - 0.005)..(secs as f32 + 0.005);
    f64::from(a.rms_in(window.clone())) / f64::from(b.rms_in(window))
}

fn near(what: &str, got: f64, want: f64, tolerance: f64) {
    assert!(
        (got - want).abs() <= tolerance,
        "{what}: {got:.4}, expected {want:.4}"
    );
}

/// The level at the start, the middle and the end of each fade, against the unfaded file.
fn assert_fades(faded: &Render, plain: &Render) {
    assert!(
        ratio(faded, plain, 0.005) < 0.03,
        "start {}",
        ratio(faded, plain, 0.005)
    );
    near(
        "middle of the fade-in",
        ratio(faded, plain, 0.5),
        HALF,
        0.01,
    );
    near("end of the fade-in", ratio(faded, plain, 1.01), 1.0, 0.01);
    near("between the fades", ratio(faded, plain, 1.5), 1.0, 1e-4);
    near(
        "start of the fade-out",
        ratio(faded, plain, 1.99),
        1.0,
        0.01,
    );
    near(
        "middle of the fade-out",
        ratio(faded, plain, 3.0),
        HALF,
        0.01,
    );
    assert!(
        ratio(faded, plain, 3.995) < 0.03,
        "end {}",
        ratio(faded, plain, 3.995)
    );
}

#[test]
fn the_export_follows_the_fades_natively_and_through_the_wasm_engine() {
    let plain = exported(&song().0);
    let (s, _, _) = faded();
    let native = exported(&s);
    assert_eq!(native.body_frames, plain.body_frames);
    assert_eq!(native.body_frames, SECONDS * u64::from(RATE));
    let (file, reference) = (native.render(), plain.render());
    file.assert_clean();
    assert_fades(&file, &reference);
    let wasm = export_wasm_with_disk(s.state(), settings(), &disk());
    assert_eq!(wasm.underruns, 0);
    let wasm = wasm.render();
    file.assert_close(&wasm, PARITY_TOLERANCE);
    assert_fades(&wasm, &reference);
}

#[test]
fn the_playback_follows_the_fades_and_a_seek_lands_at_their_level() {
    // Played from the start after half a second stopped (the planner loads the clip).
    let play = |s: &mut Session| {
        s.render_secs(0.5);
        s.run(cmd(json!({"type": "transport.play"})));
        s.render_secs(4.2);
        let r = render_native_with_disk(s.scenario(), &disk());
        r.assert_clean();
        let start = (0.5 * SAMPLE_RATE) as usize;
        Render::new(
            r.sample_rate,
            r.left[start..].to_vec(),
            r.right[start..].to_vec(),
        )
    };
    let plain = play(&mut song().0);
    let fadedr = play(&mut faded().0);
    assert_fades(&fadedr, &plain);
    // After the placement's end: silence.
    fadedr.assert_silent(4.05..4.2);

    // A seek to 3 s, halfway through the fade-out, then play: -3 dB from the first ms.
    let seek = |s: &mut Session| {
        s.render_secs(0.5);
        s.run(cmd(
            json!({"type": "transport.seek", "tick": 3 * TICKS_PER_SECOND}),
        ));
        s.render_secs(0.5);
        s.run(cmd(json!({"type": "transport.play"})));
        s.render_secs(0.2);
        let r = render_native_with_disk(s.scenario(), &disk());
        let start = SAMPLE_RATE as usize;
        Render::new(
            r.sample_rate,
            r.left[start..].to_vec(),
            r.right[start..].to_vec(),
        )
    };
    let (plain, fadedr) = (seek(&mut song().0), seek(&mut faded().0));
    near("after the seek", ratio(&fadedr, &plain, 0.01), HALF, 0.01);
}

#[test]
fn a_trimmed_placement_keeps_its_fade_out_at_its_new_end() {
    // Trimmed to 3 s: the fade-out (2 s) ends at 3 s, the fade-in (1 s) is kept, the two
    // filling the placement.
    let trim = |s: &mut Session, p: &PlacementId| {
        s.run(cmd(json!({
            "type": "arrangement.resize", "placement": p, "edge": "end",
            "to": 3 * TICKS_PER_SECOND
        })));
    };
    let (mut plain, _, p) = song();
    trim(&mut plain, &p);
    let (mut s, _, p) = faded();
    trim(&mut s, &p);
    let (file, reference) = (exported(&s).render(), exported(&plain).render());
    near(
        "middle of the fade-in",
        ratio(&file, &reference, 0.5),
        HALF,
        0.01,
    );
    near(
        "middle of the fade-out",
        ratio(&file, &reference, 2.0),
        HALF,
        0.01,
    );
    assert!(ratio(&file, &reference, 2.995) < 0.03);
    // The song ends at the new end.
    assert_eq!(file.frames(), 3 * RATE as usize);
}

#[test]
fn a_split_placement_plays_its_fades_like_the_whole_one() {
    // Ctrl+E at 2 s, where neither fade is: the left part keeps the fade-in, the right part
    // the fade-out, and the split plays like the whole placement through the cut.
    let (whole, _, _) = faded();
    let (mut s, _, p) = faded();
    s.run(cmd(json!({
        "type": "arrangement.split", "placement": p, "at": 2 * TICKS_PER_SECOND
    })));
    let (cut, reference) = (exported(&s).render(), exported(&whole).render());
    let (diff, at) = cut.max_difference(&reference);
    assert!(diff < 1e-4, "the split differs by {diff} at frame {at}");
    // Split inside the fade-out, at 3 s: the edges of the cut start without a fade (the lead's
    // rule), so the left part plays at full level up to the cut, and the right part keeps the
    // fade-out, bounded to its one second: it falls from full level at the cut to 0 at 4 s.
    let (mut s, _, p) = faded();
    s.run(cmd(json!({
        "type": "arrangement.split", "placement": p, "at": 3 * TICKS_PER_SECOND
    })));
    let cut = exported(&s).render();
    let plain = exported(&song().0).render();
    near("before the cut", ratio(&cut, &plain, 2.5), 1.0, 1e-4);
    assert!(ratio(&cut, &plain, 3.01) > 0.98, "no dip at the cut");
    near(
        "the right part's fade-out",
        ratio(&cut, &plain, 3.5),
        HALF,
        0.01,
    );
}

#[test]
fn the_measure_hears_the_fades_natively_and_through_the_wasm_engine() {
    // Bar 1 (the first 2 s): 1 s of fade-in, whose mean power is half, then 1 s at full
    // level: 3/4 of the power, -1.25 dB.
    let rms = |s: &Session, target: Target| {
        let out = measure(s.state(), 1, 1, &[], &disk(), target).output;
        let Output::Project(ProjectOutput::MeasureAudio { mix, .. }) = out else {
            panic!("{out:?}")
        };
        mix.rms_db.expect("it sounds")
    };
    let plain = song().0;
    let (s, _, _) = faded();
    let expected = 10.0 * 0.75f64.log10();
    for target in [Target::Native, Target::Wasm] {
        let gap = rms(&s, target) - rms(&plain, target);
        println!("{target:?}: {gap:.4} dB (expected {expected:.4})");
        near("the fade-in's level", gap, expected, 0.02);
    }
}

#[test]
fn fades_longer_than_a_shortened_placement_play_bounded_as_they_are_drawn() {
    // The clip's range cut to 2 s: its placement follows (4 beats), its fades (2 + 4 beats)
    // stay as they were set. They play bounded as the arrangement draws them: the fade-in
    // whole, the fade-out on the 2 beats left, never the two curves multiplied (#1237).
    let shorten = |s: &mut Session, clip: &ClipId| {
        s.run(cmd(json!({
            "type": "clip.audio.set_range", "clip": clip, "start": 0, "frames": 2 * RATE
        })));
    };
    let (mut plain, clip, _) = song();
    shorten(&mut plain, &clip);
    let (mut s, clip, p) = faded();
    shorten(&mut s, &clip);
    let placement = s
        .state()
        .project
        .tracks
        .values()
        .find_map(|t| t.placements.get(&p))
        .expect("the placement");
    assert_eq!(
        (placement.fade_in.get(), placement.fade_out.get()),
        (2 * BEAT, 4 * BEAT),
        "the stored fades are kept"
    );
    let (file, reference) = (exported(&s).render(), exported(&plain).render());
    near(
        "middle of the fade-in",
        ratio(&file, &reference, 0.5),
        HALF,
        0.01,
    );
    near(
        "between the fades",
        ratio(&file, &reference, 1.0),
        1.0,
        0.01,
    );
    near(
        "middle of the fade-out",
        ratio(&file, &reference, 1.5),
        HALF,
        0.01,
    );
}

#[test]
fn the_fades_are_saved_with_the_project_and_reopened_as_they_were() {
    let (original, _, p) = faded();
    let state = original.state().clone();
    let mut fs = project::file::MemFs::new();
    project::file::save(
        &mut fs,
        &state.project,
        &mut project::file::SaveState::new(),
        None,
        &project::file::SaveOptions::default(),
    )
    .expect("the project saves");
    let mut opened = Session::single_synth();
    opened.stage(commands::contract::Folder::new("song", fs));
    opened.open("song");
    assert_eq!(opened.state().project, state.project);
    let placement = opened
        .state()
        .project
        .tracks
        .values()
        .find_map(|t| t.placements.get(&p))
        .expect("the placement is back");
    assert_eq!(
        (placement.fade_in.get(), placement.fade_out.get()),
        (2 * BEAT, 4 * BEAT)
    );
    // And it sounds the same.
    let (a, b) = (exported(&opened).render(), exported(&original).render());
    assert_eq!(a.max_difference(&b).0, 0.0);
}

#[test]
fn listening_renders_before_and_after_the_fades() {
    // For the founder's ear: the tone's first second looped and laid over four bars, without
    // fades, then with a two-beat fade-in and a four-beat fade-out.
    let (mut s, clip, p) = song();
    s.run(cmd(json!({
        "type": "clip.audio.set_loop", "clip": clip,
        "looping": {"start": 0, "end": RATE}
    })));
    s.run(cmd(json!({
        "type": "arrangement.resize", "placement": p, "edge": "end", "to": 4 * 3840
    })));
    let before = exported(&s);
    before.render().write_wav("1237-before");
    s.run(cmd(json!({
        "type": "arrangement.set_fades", "placement": p,
        "fade_in": 2 * BEAT, "fade_out": 4 * BEAT
    })));
    let after = exported(&s);
    let (a, b) = (after.render(), before.render());
    a.write_wav("1237-after");
    // 8 s: the fade-in over the first second, the fade-out over the last two.
    near("fade-in", ratio(&a, &b, 0.5), HALF, 0.01);
    near("between", ratio(&a, &b, 4.0), 1.0, 1e-4);
    near("fade-out", ratio(&a, &b, 7.0), HALF, 0.01);
}
