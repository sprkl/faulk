//! Key changes (#953) through the command layer and the engine: Lattice puts a clip's notes on
//! the key in force where they play, from the very first note of the bar the change starts, the
//! same natively and in WASM; a project opened with key changes follows them from the first
//! block, played live at the playhead too; a key change crossed under a moving automation lane
//! or across a loop's wrap, where the track's blocks are cut, lands on its frame whatever the
//! block size (#1107).

use commands::testing::{context, fixture};
use commands::{Command, Output, arrangement, clip, device, live, project as p, transport};
use project::{DeviceId, Note, ScaleKind, Tick, TrackId};
use test_support::{Render, Session, key_change, parity, parity_with_block};

fn set(s: &mut Session, fx: &DeviceId, param: &str, value: f64) {
    s.run(Command::Device(device::Command::SetParam {
        device: fx.clone(),
        param: param.into(),
        value,
    }));
}

/// A session on the fixture's synth track, in C major with a change to D major at bar 2, Lattice
/// before the synth at its defaults (the project's scale, the nearest note).
fn session() -> (Session, DeviceId, TrackId) {
    let f = fixture();
    let mut s = Session::from_state(f.state.clone(), context());
    s.run(Command::Project(p::Command::SetScale {
        root: 0,
        mode: ScaleKind::Major,
    }));
    let out = s.exec(Command::Device(device::Command::Insert {
        track: Some(f.track.clone()),
        master: false,
        kind: "faulk.lattice".into(),
        index: 0,
    }));
    let Output::Device(device::Output::Insert { device: fx }) = out else {
        panic!("{out:?}")
    };
    set(&mut s, &f.device, "release", 0.2);
    set(&mut s, &f.device, "gain", 0.5);
    s.run(Command::Arrangement(arrangement::Command::SetKeyChange {
        tick: Tick(3840),
        root: 2,
        mode: ScaleKind::Major,
    }));
    (s, fx, f.track)
}

fn hz(key: u8) -> f32 {
    440.0 * 2f32.powf((f32::from(key) - 69.0) / 12.0)
}

fn level_at(r: &Render, window: std::ops::Range<f32>, key: u8) -> f32 {
    let f = hz(key);
    r.spectrum(window).peak_in(f * 0.97..f * 1.03)
}

/// C#4 at bar 1 (C major) plays C4, the same C#4 on the downbeat of bar 2 (D major, where C# is a
/// note of the scale) plays C#4.
#[test]
fn a_key_change_on_a_downbeat_applies_to_the_first_note_of_the_bar_on_both_targets() {
    let (mut s, _, track) = session();
    let Output::Clip(clip::Output::Create { clip: c, .. }) =
        s.exec(Command::Clip(clip::Command::Create {
            track: track.clone(),
            at: clip::ClipTarget::Arrangement { start: Tick(0) },
            length: Some(Tick(7680)),
            name: None,
        }))
    else {
        panic!("a clip")
    };
    let note = |start: i64| Note {
        start: Tick(start),
        pitch: 61,
        length: Tick(1920),
        velocity: 110,
        cents: 0,
        chance: Note::DEFAULT_CHANCE,
        repeat: Note::DEFAULT_REPEAT,
    };
    s.run(Command::Clip(clip::Command::NotesAdd {
        clip: c,
        notes: vec![note(0), note(3840)],
    }));
    s.run(Command::Transport(transport::Command::Seek {
        tick: Tick(0),
    }));
    s.run(Command::Transport(transport::Command::Play {}));
    s.render_secs(4.5);
    let r = parity(s.scenario());
    r.assert_clean();
    let (first, second) = (0.1..0.9, 2.1..2.9);
    assert!(level_at(&r, first.clone(), 60) > 10.0 * level_at(&r, first, 61));
    assert!(level_at(&r, second.clone(), 61) > 10.0 * level_at(&r, second, 60));
}

/// A project opened with key changes (a `Reset` then the snapshot), a note played live with the
/// playhead in the second bar: the key at the playhead.
#[test]
fn a_project_opened_with_key_changes_follows_them_for_a_live_note() {
    let (s0, _, track) = session();
    // Rebuild a session from the state the commands produced: the engine gets the snapshot.
    let mut s = Session::from_state(s0.state().clone(), context());
    s.run(Command::Transport(transport::Command::Seek {
        tick: Tick(3840),
    }));
    s.run(Command::Transport(transport::Command::Play {}));
    s.run(Command::Live(live::Command::NoteOn {
        track: track.clone(),
        note: 61,
        velocity: 100,
    }));
    s.render_secs(0.4);
    s.run(Command::Live(live::Command::NoteOff { track, note: 61 }));
    s.render_secs(0.6);
    let r = parity(s.scenario());
    r.assert_clean();
    let w = 0.05..0.35;
    assert!(level_at(&r, w.clone(), 61) > 10.0 * level_at(&r, w, 60));
}

/// The blocks the cut renders are made of: the AudioWorklet's 128 frames, where the key change
/// (96 000) and the loop's wrap (192 000) fall on a block's first frame, and 97 and 333, where
/// they fall inside a block, after a cut of the track's blocks (#1107).
const BLOCKS: [usize; 3] = [128, 97, 333];

/// The song of `test_support::key_change` at each block size, on both targets: the first note
/// in C major (C4), the one on the downbeat of the change in D major (C#4), whatever the cuts.
fn assert_follows_the_key(cuts: key_change::Cuts, check: impl Fn(&Render, usize)) {
    let scenario = key_change::song(cuts);
    for block in BLOCKS {
        let r = parity_with_block(&scenario, block);
        r.assert_clean();
        let (first, second) = (0.1..0.9, 2.1..2.9);
        assert!(
            level_at(&r, first.clone(), key_change::IN_C)
                > 10.0 * level_at(&r, first, key_change::PLAYED),
            "bar 1 in C major, block {block}"
        );
        assert!(
            level_at(&r, second.clone(), key_change::PLAYED)
                > 10.0 * level_at(&r, second, key_change::IN_C),
            "bar 2 in D major from its downbeat, block {block}"
        );
        check(&r, block);
    }
}

/// A gain lane that moves over the whole song cuts the track's blocks at every control frame,
/// the key change's frame among them: the note on it still plays in the new key (#1107).
#[test]
fn a_key_change_under_a_moving_lane_lands_on_its_frame_whatever_the_block_size() {
    assert_follows_the_key(
        key_change::Cuts {
            lane: true,
            looped: false,
        },
        |_, _| {},
    );
}

/// After the loop's wrap, the first note of the second pass plays in C major again.
fn c_major_after_the_wrap(r: &Render, block: usize) {
    let again = 4.1..4.9;
    assert!(
        level_at(r, again.clone(), key_change::IN_C)
            > 10.0 * level_at(r, again, key_change::PLAYED),
        "bar 1 in C major after the wrap, block {block}"
    );
}

/// A loop over both bars wraps from D major back into C major inside a block: the first note of
/// the second pass plays in C major again (#1107).
#[test]
fn a_loop_wrap_back_into_the_first_key_lands_on_its_frame_whatever_the_block_size() {
    assert_follows_the_key(
        key_change::Cuts {
            lane: false,
            looped: true,
        },
        c_major_after_the_wrap,
    );
}

/// Both at once: the wrap falls inside a piece of the moving lane, the key change on one of its
/// control frames (#1107).
#[test]
fn a_loop_wrap_under_a_moving_lane_lands_on_its_frame_whatever_the_block_size() {
    assert_follows_the_key(
        key_change::Cuts {
            lane: true,
            looped: true,
        },
        c_major_after_the_wrap,
    );
}
