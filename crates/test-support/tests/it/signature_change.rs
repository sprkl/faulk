//! Time-signature changes (#990) through the command layer and the engine: the metronome
//! clicks every beat of the signature in force and accents each bar start of the meter, the
//! same natively and in WASM (the render runs under the allocation detector natively); the
//! engine the live stream left equals the one the project's snapshot builds, through an undo.

use commands::testing::{context, fixture};
use commands::{Command, arrangement, history, transport};
use engine::metronome::{ACCENT_PEAK, BEAT_PEAK};
use project::Tick;
use test_support::{EngineView, Session, parity};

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
