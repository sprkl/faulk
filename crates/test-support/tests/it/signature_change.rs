//! Time-signature changes (#990) through the command layer and the engine: the metronome
//! clicks every beat of the signature in force and accents each bar start of the meter, the
//! same natively and in WASM; the
//! engine the live stream left equals the one the project's snapshot builds, through an undo.
//!
//! The effects whose divisions count bars follow the signature in force and restart at each
//! change (#997): a Filter's synced LFO of two bars, Hiccup every bar, Trim of half a bar,
//! built by commands and played by the transport, rendered natively at three block sizes (the
//! same samples) and in WASM at two (the parity), with the signal asserted; a change added
//! while playing gives the render of a project that had it from the start. The renders are
//! written to `.qa/renders/997-*.wav` for the ear.

use commands::testing::{context, fixture};
use commands::{Command, Output, arrangement, clip, device, history, transport};
use engine::devices::{hiccup, trim};
use engine::dsp::lfo::{DIVISION_KEYS, SHAPE_KEYS};
use engine::metronome::{ACCENT_PEAK, BEAT_PEAK};
use project::{Note, Tick};
use test_support::{
    EngineView, Render, SAMPLE_RATE, Session, parity, parity_with_block, render_native,
    render_native_with_block,
};

/// 120 BPM at 48 kHz: 25 samples a tick, so every beat falls on an exact sample.
const SAMPLES_PER_TICK: usize = 25;

/// The fixture (its synth silent: no clip), the metronome on at 0 dB, 4/4 with 6/8 from bar
/// 3 (tick 7680) and 4/4 again from bar 5 (tick 7680 + 2 × 2880 = 13440).
fn session() -> Session {
    let f = fixture();
    let mut s = Session::from_state(f.state.clone(), context());
    s.run(Command::Transport(transport::Command::SetMetronome {
        enabled: Some(true),
        gain_db: Some(Some(0.0)),
        count_in_bars: None,
    }));
    s.run(Command::Arrangement(
        arrangement::Command::SetTimeSignatureChange {
            tick: Tick(7680),
            numerator: 6,
            denominator: 8,
        },
    ));
    s.run(Command::Arrangement(
        arrangement::Command::SetTimeSignatureChange {
            tick: Tick(13440),
            numerator: 4,
            denominator: 4,
        },
    ));
    s
}

/// The onsets of the left channel: (tick, accent).
fn clicks(left: &[f32]) -> Vec<(i64, bool)> {
    let mut out = Vec::new();
    let mut quiet = usize::MAX;
    for (i, v) in left.iter().enumerate() {
        if *v != 0.0 {
            if quiet > 2000 {
                assert_eq!(i % SAMPLES_PER_TICK, 0, "a click off a tick at sample {i}");
                let accent = (f64::from(*v) - ACCENT_PEAK).abs() < 1e-5;
                let beat = (f64::from(*v) - BEAT_PEAK).abs() < 1e-5;
                assert!(accent || beat, "an onset of {v} at sample {i}");
                out.push(((i / SAMPLES_PER_TICK) as i64, accent));
            }
            quiet = 0;
        } else {
            quiet = quiet.saturating_add(1);
        }
    }
    out
}

#[test]
fn the_metronome_follows_the_signature_in_force_on_both_targets() {
    let mut s = session();
    s.run(Command::Transport(transport::Command::Seek {
        tick: Tick(0),
    }));
    s.run(Command::Transport(transport::Command::Play {}));
    // 20 000 ticks at 25 samples a tick: 10.4 s.
    s.render_secs(10.5);
    let r = parity(s.scenario());
    r.assert_clean();
    let found: Vec<_> = clicks(&r.left)
        .into_iter()
        .filter(|(t, _)| *t < 20_000)
        .collect();
    let mut expected = Vec::new();
    // Bars 1 and 2: quarter notes.
    expected.extend((0..8).map(|k| (k * 960, k % 4 == 0)));
    // Bars 3 and 4 in 6/8: twelve eighth notes, accents on 7680 and 10560.
    expected.extend((0..12).map(|k| (7680 + k * 480, k % 6 == 0)));
    // From bar 5, quarter notes again.
    expected.extend((0..7).map(|k| (13440 + k * 960, k % 4 == 0)));
    assert_eq!(found, expected);
}

#[test]
fn the_engine_follows_the_changes_through_an_undo_and_a_snapshot() {
    let mut s = session();
    let in_sync = |s: &Session, what: &str| {
        let state = s.state();
        assert_eq!(
            EngineView::of_stream(s.scenario(), &s.ctx().engine),
            EngineView::of_project(&state.project, &state.session),
            "{what}"
        );
    };
    in_sync(&s, "after two changes");
    s.run(Command::Arrangement(
        arrangement::Command::MoveTimeSignatureChange {
            from_tick: Tick(13440),
            to_tick: Tick(16320),
        },
    ));
    in_sync(&s, "after a move");
    s.run(Command::History(history::Command::Undo {}));
    in_sync(&s, "after the undo");
    assert_eq!(s.state().project.signature_changes().len(), 2);
    // A project opened with the changes: its snapshot carries them.
    let reopened = Session::from_state(s.state().clone(), context());
    in_sync(&reopened, "a reopened project");
}

/// A time edit moves the changes (#962): the metronome counts the inserted bar in the signature
/// before it, the 6/8 section starts a bar later, the same natively and in WASM; the engine the
/// live stream left equals the project's after a deletion that makes the change the starting
/// signature, and after the undos.
#[test]
fn the_metronome_and_the_engine_follow_a_time_edit() {
    let mut s = session();
    let in_sync = |s: &Session, what: &str| {
        let state = s.state();
        assert_eq!(
            EngineView::of_stream(s.scenario(), &s.ctx().engine),
            EngineView::of_project(&state.project, &state.session),
            "{what}"
        );
    };
    s.run(Command::Arrangement(arrangement::Command::DeleteTime {
        from: Tick(0),
        to: Tick(7680),
    }));
    assert_eq!(s.state().project.time_signature().numerator(), 6);
    in_sync(&s, "the 6/8 change is the starting signature");
    s.run(Command::History(history::Command::Undo {}));
    in_sync(&s, "after the undo of the deletion");
    s.run(Command::Arrangement(arrangement::Command::InsertTime {
        at: Tick(7680),
        length: Tick(3840),
    }));
    in_sync(&s, "after the insertion");
    s.run(Command::Transport(transport::Command::Seek {
        tick: Tick(0),
    }));
    s.run(Command::Transport(transport::Command::Play {}));
    s.render_secs(10.5);
    let r = parity(s.scenario());
    r.assert_clean();
    let found: Vec<_> = clicks(&r.left)
        .into_iter()
        .filter(|(t, _)| *t < 20_000)
        .collect();
    // Three bars of quarter notes, two of 6/8 from tick 11520, then quarter notes from 17280.
    let mut expected: Vec<_> = (0..12).map(|k| (k * 960, k % 4 == 0)).collect();
    expected.extend((0..12).map(|k| (11_520 + k * 480, k % 6 == 0)));
    expected.extend((0..3).map(|k| (17_280 + k * 960, k % 4 == 0)));
    assert_eq!(found, expected);
    s.run(Command::History(history::Command::Undo {}));
    in_sync(&s, "after the undo of the insertion");
}

// ---------------------------------------------------------------- the effects (#997)

/// Frames of a tick at 120 BPM and 48 kHz.
const FRAMES_PER_TICK: usize = SAMPLES_PER_TICK;
/// The block sizes the effects are rendered at: the worklet's quantum, a smaller one and a
/// larger one that 128 does not divide.
const BLOCKS: [usize; 3] = [128, 64, 1000];

/// The fixture (its synth, no metronome) with 6/8 from bar 3 (tick 7680) and 4/4 again from
/// bar 5 (tick 13440), when `changes`.
fn effects_session(changes: bool) -> (Session, project::TrackId) {
    let f = fixture();
    let mut s = Session::from_state(f.state.clone(), context());
    if changes {
        set_changes(&mut s);
    }
    (s, f.track)
}

fn set_changes(s: &mut Session) {
    for (tick, numerator, denominator) in [(7680, 6, 8), (13440, 4, 4)] {
        s.run(Command::Arrangement(
            arrangement::Command::SetTimeSignatureChange {
                tick: Tick(tick),
                numerator,
                denominator,
            },
        ));
    }
}

fn insert(s: &mut Session, track: &project::TrackId, kind: &str) -> project::DeviceId {
    let out = s.exec(Command::Device(device::Command::Insert {
        track: Some(track.clone()),
        master: false,
        kind: kind.into(),
        index: 0,
    }));
    let Output::Device(device::Output::Insert { device: fx }) = out else {
        panic!("{out:?}")
    };
    fx
}

fn set(s: &mut Session, fx: &project::DeviceId, param: &str, value: f64) {
    s.run(Command::Device(device::Command::SetParam {
        device: fx.clone(),
        param: param.into(),
        value,
    }));
}

/// A clip in the arrangement from tick 0 holding `notes` (start, pitch, length).
fn clip_of(s: &mut Session, track: &project::TrackId, length: i64, notes: &[(i64, u8, i64)]) {
    let Output::Clip(clip::Output::Create { clip, .. }) =
        s.exec(Command::Clip(clip::Command::Create {
            track: track.clone(),
            at: clip::ClipTarget::Arrangement { start: Tick(0) },
            length: Some(Tick(length)),
            name: None,
        }))
    else {
        panic!("a clip")
    };
    let notes = notes
        .iter()
        .map(|&(start, pitch, length)| Note {
            start: Tick(start),
            pitch,
            length: Tick(length),
            velocity: 100,
            cents: 0,
            chance: Note::DEFAULT_CHANCE,
            repeat: Note::DEFAULT_REPEAT,
        })
        .collect();
    s.run(Command::Clip(clip::Command::NotesAdd { clip, notes }));
}

fn play_from_0(s: &mut Session) {
    s.run(Command::Transport(transport::Command::Seek {
        tick: Tick(0),
    }));
    s.run(Command::Transport(transport::Command::Play {}));
}

/// Renders the scenario natively at each of [`BLOCKS`] (the same samples to the bit), in
/// WASM at the first and the last (within the parity tolerance), and returns the native
/// render of the first.
fn every_block_size(scenario: &test_support::Scenario) -> Render {
    let reference = parity_with_block(scenario, BLOCKS[0]);
    reference.assert_clean();
    for block in &BLOCKS[1..] {
        let other = render_native_with_block(scenario, *block);
        assert_eq!(other.left, reference.left, "blocks of {block}");
        assert_eq!(other.right, reference.right, "blocks of {block}");
    }
    parity_with_block(scenario, BLOCKS[BLOCKS.len() - 1]);
    reference
}

fn rms_ticks(r: &Render, from: i64, to: i64) -> f32 {
    r.rms_in(tick_secs(from)..tick_secs(to))
}

fn tick_secs(tick: i64) -> f32 {
    tick as f32 / 1920.0
}

fn db(ratio: f32) -> f32 {
    20.0 * ratio.log10()
}

/// The Filter after the synth, its LFO a synced square of two bars, 3 octaves deep around
/// 300 Hz, over a held low saw: two bars bright, two dark... in the signature in force.
fn filter_sweep(s: &mut Session, track: &project::TrackId) -> project::DeviceId {
    let fx = insert(s, track, "faulk.filter");
    set(s, &fx, "mode", 0.0);
    set(s, &fx, "cutoff", 300.0);
    set(s, &fx, "lfo_sync", 1.0);
    let two_bars = DIVISION_KEYS.iter().position(|k| *k == "two_bars").unwrap();
    set(s, &fx, "lfo_division", two_bars as f64);
    let square = SHAPE_KEYS.iter().position(|k| *k == "square").unwrap();
    set(s, &fx, "lfo_shape", square as f64);
    set(s, &fx, "lfo_depth", 3.0);
    clip_of(s, track, 20_000, &[(0, 40, 19_000)]);
    fx
}

#[test]
fn a_filter_lfo_of_two_bars_follows_the_signature_in_force_at_every_block_size() {
    let (mut s, track) = effects_session(true);
    filter_sweep(&mut s, &track);
    play_from_0(&mut s);
    s.render_secs(9.5);
    let r = every_block_size(s.scenario());
    r.write_wav("997-filter-lfo");
    // Two bars of 4/4 (7680 ticks) bright then two dark; from the change at 7680 two bars of
    // 6/8 (5760 ticks): bright to 10560, dark to 13440; from 13440 4/4 again: bright to 17280.
    // Each window keeps 100 ticks (52 ms) away from the edges and the slew of the square.
    let bright_44 = rms_ticks(&r, 400, 3700);
    let dark_44 = rms_ticks(&r, 4000, 7500);
    let bright_68 = rms_ticks(&r, 7800, 10400);
    let dark_68 = rms_ticks(&r, 10700, 13300);
    let bright_back = rms_ticks(&r, 13600, 17100);
    println!(
        "rms: 4/4 {bright_44:.4} / {dark_44:.4}, 6/8 {bright_68:.4} / {dark_68:.4}, 4/4 again {bright_back:.4}"
    );
    for (what, bright, dark) in [
        ("4/4", bright_44, dark_44),
        ("6/8", bright_68, dark_68),
        ("back in 4/4", bright_back, dark_68),
    ] {
        assert!(
            db(bright / dark) > 6.0,
            "{what}: bright {bright} against dark {dark}"
        );
    }
    // Under the starting signature's grid, 10560 to 11520 would still be bright and 13440 to
    // 15360 dark: the section in force decides.
    assert!(db(rms_ticks(&r, 10700, 11400) / bright_68) < -6.0);
    assert!(db(rms_ticks(&r, 13600, 15200) / dark_68) > 6.0);
}

#[test]
fn a_change_added_while_playing_moves_the_lfo_as_one_there_from_the_start() {
    // The engine receives the new table during the render: from then on the LFO is the one
    // of the project that had the changes from the start (no state kept from before).
    let (mut from_start, track) = effects_session(true);
    filter_sweep(&mut from_start, &track);
    play_from_0(&mut from_start);
    from_start.render_secs(9.5);
    let (mut late, track) = effects_session(false);
    filter_sweep(&mut late, &track);
    play_from_0(&mut late);
    late.render_secs(2.0);
    set_changes(&mut late);
    late.render_secs(7.5);
    let a = render_native(from_start.scenario());
    let b = render_native(late.scenario());
    assert_eq!(a.left.len(), b.left.len());
    let from = (2.0 * SAMPLE_RATE) as usize + 2 * test_support::QUANTUM as usize;
    assert_eq!(a.left[from..], b.left[from..]);
    assert_eq!(a.right[from..], b.right[from..]);
}

#[test]
fn hiccup_every_bar_captures_on_each_bar_of_the_signature_in_force() {
    // Eighth notes, each a different pitch, through Hiccup: every bar, a quarter-note slice
    // repeated for the rest of the bar. Its bars: 0, 3840 and 7680 in 4/4, 10560 in 6/8
    // (not 11520), 13440 in 4/4 again.
    let (mut s, track) = effects_session(true);
    let notes: Vec<(i64, u8, i64)> = (0..32)
        .map(|k| (k * 480, 48 + (k * 7 % 24) as u8, 400))
        .collect();
    clip_of(&mut s, &track, 32 * 480, &notes);
    let fx = insert(&mut s, &track, "faulk.hiccup");
    set(&mut s, &fx, "interval", f64::from(hiccup::EVERY_BAR));
    set(&mut s, &fx, "size", f64::from(hiccup::SIZE_1_4));
    set(&mut s, &fx, "gate", 100.0);
    play_from_0(&mut s);
    s.render_secs(8.2);
    let r = every_block_size(s.scenario());
    r.write_wav("997-hiccup-bars");
    // The first repeat of each capture is its slice again: the output a quarter after the
    // bar line is the output at the bar line (away from the 3 ms fades).
    let margin = 200 * FRAMES_PER_TICK;
    let quarter = 960 * FRAMES_PER_TICK;
    let gap = |a: i64, b: i64| {
        let (a, b) = (a as usize * FRAMES_PER_TICK, b as usize * FRAMES_PER_TICK);
        r.left[a + margin..a + quarter - margin]
            .iter()
            .zip(&r.left[b + margin..b + quarter - margin])
            .map(|(x, y)| (x - y).abs())
            .fold(0f32, f32::max)
    };
    for bar in [0, 3840, 7680, 10560, 13440] {
        let g = gap(bar, bar + 960);
        assert!(g < 1e-5, "bar at {bar}: the slice repeats (gap {g})");
    }
    // The capture at 10560 is a new slice, not the repeats of 7680's (the starting
    // signature's grid would have kept 7680's window until 11520).
    assert!(gap(7680, 10560) > 0.01);
}

#[test]
fn trim_of_a_bar_lasts_a_bar_of_the_signature_in_force() {
    // Short notes on each bar line, Trim at half a bar: they last 1920 ticks in 4/4 and 1440
    // in 6/8, as the same notes written at those lengths without Trim.
    let bars = [0i64, 3840, 7680, 10560, 13440];
    let render = |trim: bool| {
        let (mut s, track) = effects_session(true);
        let notes: Vec<(i64, u8, i64)> = bars
            .iter()
            .enumerate()
            .map(|(i, &b)| {
                let half = if (7680..13440).contains(&b) {
                    1440
                } else {
                    1920
                };
                (b, 52 + 2 * i as u8, if trim { 60 } else { half })
            })
            .collect();
        clip_of(&mut s, &track, 17_280, &notes);
        if trim {
            let fx = insert(&mut s, &track, "faulk.trim");
            set(&mut s, &fx, "division", f64::from(trim::DIV_1_BAR));
            set(&mut s, &fx, "gate", 50.0);
        }
        play_from_0(&mut s);
        s.render_secs(8.5);
        s
    };
    let trimmed = render(true);
    let r = every_block_size(trimmed.scenario());
    r.write_wav("997-trim-bars");
    let written = render_native(render(false).scenario());
    r.assert_close(&written, 1e-6);
}

/// The example for the ear (#997): three synth tracks through 4/4, two bars of 6/8 and 4/4
/// again, a pad through the Filter's two-bar LFO, eighth notes through Hiccup every bar, and
/// plucks on each bar line through Trim at half a bar. Written as a pack to import
/// (`.qa/renders/997-example.faulkpack`) and as the render of its first 11 s
/// (`.qa/renders/997-example.wav`), which the test checks is clean and audible.
#[test]
fn the_example_project_is_written_for_the_ear() {
    let (mut s, pad) = effects_session(true);
    filter_sweep(&mut s, &pad);
    let new_track = |s: &mut Session, name: &str| {
        let Output::Track(commands::track::Output::Create { track, .. }) =
            s.exec(Command::Track(commands::track::Command::Create {
                kind: project::TrackKind::Midi,
                instrument: None,
                name: Some(name.into()),
                color: None,
            }))
        else {
            panic!("a track")
        };
        track
    };
    let stutter = new_track(&mut s, "Stutter");
    let notes: Vec<(i64, u8, i64)> = (0..40)
        .map(|k| (k * 480, 60 + (k * 5 % 12) as u8, 400))
        .collect();
    clip_of(&mut s, &stutter, 40 * 480, &notes);
    let fx = insert(&mut s, &stutter, "faulk.hiccup");
    set(&mut s, &fx, "interval", f64::from(hiccup::EVERY_BAR));
    set(&mut s, &fx, "size", f64::from(hiccup::SIZE_1_4));
    set(&mut s, &fx, "gate", 100.0);
    let pluck = new_track(&mut s, "Pluck");
    let bars = [0i64, 3840, 7680, 10560, 13440, 17280];
    let notes: Vec<(i64, u8, i64)> = bars.iter().map(|&b| (b, 48, 60)).collect();
    clip_of(&mut s, &pluck, 21_120, &notes);
    let fx = insert(&mut s, &pluck, "faulk.trim");
    set(&mut s, &fx, "division", f64::from(trim::DIV_1_BAR));
    set(&mut s, &fx, "gate", 50.0);
    for (track, gain_db) in [(&pad, -6.0), (&stutter, -12.0), (&pluck, -6.0)] {
        s.run(Command::Mixer(commands::mixer::Command::SetVolume {
            track: track.clone(),
            gain_db: Some(gain_db),
        }));
    }
    let state = s.state().clone();
    let mut fs = project::file::MemFs::new();
    project::file::save(
        &mut fs,
        &state.project,
        &mut project::file::SaveState::new(),
        None,
        &project::file::SaveOptions::default(),
    )
    .expect("the project is saved");
    let mut pack = std::io::Cursor::new(Vec::new());
    project::file::export_pack(&fs, &mut pack).expect("the pack is written");
    let dir = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../.qa/renders");
    std::fs::create_dir_all(&dir).expect("the renders folder");
    std::fs::write(dir.join("997-example.faulkpack"), pack.into_inner()).expect("the pack");
    play_from_0(&mut s);
    s.render_secs(11.0);
    let r = render_native(s.scenario());
    r.assert_clean();
    r.assert_audible(0.5..11.0, 0.05);
    r.write_wav("997-example");
}

// ---------------------------------------------------------------- one bar (#1163)

/// The fixture (its synth, no metronome) with one bar of 2/4 at tick 7680 between 4/4.
fn two_four_session() -> (Session, project::TrackId) {
    let f = fixture();
    let mut s = Session::from_state(f.state.clone(), context());
    for (tick, numerator, denominator) in [(7680, 2, 4), (9600, 4, 4)] {
        s.run(Command::Arrangement(
            arrangement::Command::SetTimeSignatureChange {
                tick: Tick(tick),
                numerator,
                denominator,
            },
        ));
    }
    (s, f.track)
}

fn division_index(key: &str) -> f64 {
    DIVISION_KEYS.iter().position(|k| *k == key).unwrap() as f64
}

/// [`filter_sweep`] at the division `key`: a synced square, bright on the first half of each
/// cycle and dark on the second.
fn filter_at(s: &mut Session, track: &project::TrackId, key: &str) {
    let fx = filter_sweep(s, track);
    set(s, &fx, "lfo_division", division_index(key));
}

/// Asserts each `(from, to)` half bar in ticks is bright (`true`) or dark against the
/// brightest half: more than 6 dB apart. Each window keeps 100 ticks off its edges.
fn assert_halves(r: &Render, halves: &[(i64, i64, bool)]) {
    let rms: Vec<f32> = halves
        .iter()
        .map(|&(from, to, _)| rms_ticks(r, from + 100, to - 100))
        .collect();
    let bright = halves
        .iter()
        .zip(&rms)
        .filter(|(h, _)| h.2)
        .map(|(_, v)| *v)
        .fold(f32::MAX, f32::min);
    for ((from, to, is_bright), v) in halves.iter().zip(&rms) {
        if *is_bright {
            assert!(
                db(*v / bright) > -3.0,
                "{from}..{to} bright: {v} (rms {rms:?})"
            );
        } else {
            assert!(
                db(bright / *v) > 6.0,
                "{from}..{to} dark: {v} against {bright} (rms {rms:?})"
            );
        }
    }
}

#[test]
fn a_filter_lfo_of_one_bar_restarts_on_every_bar_line_through_a_two_four_bar() {
    // Bars at 0, 3840, 7680 (2/4: 1920 ticks), 9600, 13440: bright on the first half of each.
    let (mut s, track) = two_four_session();
    filter_at(&mut s, &track, "bar");
    play_from_0(&mut s);
    s.render_secs(9.5);
    let r = every_block_size(s.scenario());
    r.write_wav("1163-one-bar");
    assert_halves(
        &r,
        &[
            (0, 1920, true),
            (1920, 3840, false),
            (3840, 5760, true),
            (5760, 7680, false),
            (7680, 8640, true),
            (8640, 9600, false),
            (9600, 11520, true),
            (11520, 13440, false),
            (13440, 15360, true),
            (15360, 17280, false),
        ],
    );
    // The whole note keeps the grid of tick 0: after the 2/4 bar its bright half is the second
    // half of each bar (the issue's report).
    let (mut s, track) = two_four_session();
    filter_at(&mut s, &track, "whole");
    play_from_0(&mut s);
    s.render_secs(9.5);
    let whole = render_native(s.scenario());
    assert_halves(
        &whole,
        &[
            (0, 1920, true),
            (1920, 3840, false),
            (9600, 11520, false),
            (11520, 13440, true),
        ],
    );
}

#[test]
fn a_filter_lfo_of_one_bar_restarts_on_every_bar_line_through_six_eight() {
    // 4/4 to 7680, 6/8 bars of 2880 ticks at 7680 and 10560, 4/4 again from 13440.
    let (mut s, track) = effects_session(true);
    filter_at(&mut s, &track, "bar");
    play_from_0(&mut s);
    s.render_secs(9.5);
    let r = every_block_size(s.scenario());
    assert_halves(
        &r,
        &[
            (3840, 5760, true),
            (5760, 7680, false),
            (7680, 9120, true),
            (9120, 10560, false),
            (10560, 12000, true),
            (12000, 13440, false),
            (13440, 15360, true),
            (15360, 17280, false),
        ],
    );
}

#[test]
fn ripple_and_bloom_at_one_bar_render_the_same_at_every_block_size_and_on_both_targets() {
    for kind in ["faulk.ripple", "faulk.bloom"] {
        let (mut s, track) = two_four_session();
        let fx = insert(&mut s, &track, kind);
        if kind == "faulk.ripple" {
            set(&mut s, &fx, "lfo_sync", 1.0);
            set(&mut s, &fx, "lfo_division", division_index("bar"));
        } else {
            set(&mut s, &fx, "sync", 1.0);
            set(&mut s, &fx, "division", division_index("bar"));
            set(&mut s, &fx, "depth", 100.0);
        }
        clip_of(&mut s, &track, 20_000, &[(0, 40, 19_000)]);
        play_from_0(&mut s);
        s.render_secs(6.0);
        let r = every_block_size(s.scenario());
        r.assert_audible(0.5..6.0, 0.01);
    }
}
