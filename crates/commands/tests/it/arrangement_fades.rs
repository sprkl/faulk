//! #1237: the fades of an audio placement. `arrangement.set_fades` sets one or both (the one
//! given pushes the other, they never overlap), refuses what the placement cannot hold, and is
//! undone exactly; the arrangement commands carry them: a trim keeps both (bounded, the moved
//! edge's first), a split gives the left part the fade-in and the right part the fade-out, a
//! cut by another placement or by a time edit leaves no fade at the cut, a copy and a move
//! keep them, and every undo brings them back. The engine receives them with the placement,
//! and the project saves and reopens them.

use crate::arrangement_examples::{ArFx, a, fx, with_audio_placement, with_faded_audio_placement};
use ::project::{Placement, PlacementId, Span, Tick, TrackId};
use commands::arrangement::{self, Edge};
use commands::testing::{check, check_refusal, context};
use commands::{Command, CommandError, Output, State, Undo, run};

/// The audio placement of the fixture lasts 960 ticks (22 050 frames at 44.1 kHz, 120 bpm),
/// from tick 3840.
const LENGTH: i64 = 960;

fn set(placement: &PlacementId, fade_in: Option<i64>, fade_out: Option<i64>) -> Command {
    a(arrangement::Command::SetFades {
        placement: placement.clone(),
        fade_in: fade_in.map(Tick),
        fade_out: fade_out.map(Tick),
    })
}

/// Runs `command` on `state`, checks the project stays valid and the inverse gives back the
/// state before; returns the outcome's output.
fn ok(state: &mut State, command: &Command) -> Output {
    let before = state.project.clone();
    let outcome = run(command, state, &mut context()).unwrap_or_else(|e| panic!("{e:?}"));
    state.project.validate().unwrap();
    if let Undo::Inverse(inverse) = &outcome.undo {
        let mut undone = state.clone();
        inverse.apply(&mut undone, &mut context()).unwrap();
        assert_eq!(undone.project, before, "the undo is exact");
    }
    outcome.output
}

fn placements(state: &State, track: &TrackId) -> Vec<(PlacementId, Placement)> {
    let mut all: Vec<_> = state.project.tracks[track]
        .placements
        .iter()
        .map(|(id, p)| (id.clone(), p.clone()))
        .collect();
    all.sort_by_key(|(_, p)| p.start);
    all
}

fn fades(p: &Placement) -> (i64, i64) {
    (p.fade_in.get(), p.fade_out.get())
}

fn placement<'a>(state: &'a State, f: &ArFx, id: &PlacementId) -> &'a Placement {
    &state.project.tracks[&f.audio_track].placements[id]
}

#[test]
fn both_fades_are_set_and_undone() {
    let f = fx();
    let (mut state, id) = with_audio_placement(&f);
    check(&set(&id, Some(240), Some(480)), &state, &context()).unwrap();
    let out = ok(&mut state, &set(&id, Some(240), Some(480)));
    assert_eq!(
        out,
        Output::Arrangement(arrangement::Output::SetFades {
            fade_in: Tick(240),
            fade_out: Tick(480),
        })
    );
    assert_eq!(fades(placement(&state, &f, &id)), (240, 480));
    // The same values again change nothing: no history entry.
    let outcome = run(&set(&id, Some(240), None), &mut state, &mut context()).unwrap();
    assert!(matches!(outcome.undo, Undo::None), "{:?}", outcome.undo);
}

#[test]
fn the_fade_given_pushes_the_other_one() {
    let f = fx();
    let (mut state, id) = with_faded_audio_placement(&f);
    // A fade-in of 800 leaves 160 ticks for the fade-out (480 before).
    ok(&mut state, &set(&id, Some(800), None));
    assert_eq!(fades(placement(&state, &f, &id)), (800, 160));
    // A fade-out of the whole length leaves no fade-in.
    ok(&mut state, &set(&id, None, Some(LENGTH)));
    assert_eq!(fades(placement(&state, &f, &id)), (0, LENGTH));
    // Both at once, exactly the length together.
    ok(&mut state, &set(&id, Some(300), Some(LENGTH - 300)));
    assert_eq!(fades(placement(&state, &f, &id)), (300, LENGTH - 300));
}

#[test]
fn a_fade_beyond_what_the_placement_holds_or_on_a_midi_placement_is_refused() {
    let f = fx();
    let (state, id) = with_faded_audio_placement(&f);
    let refused = |command: Command| check_refusal(&command, &state, &context()).unwrap();
    for (command, field) in [
        (set(&id, None, None), "fade_in"),
        (set(&id, Some(-1), None), "fade_in"),
        (set(&id, None, Some(-1)), "fade_out"),
        (set(&id, Some(LENGTH + 1), None), "fade_in"),
        (set(&id, None, Some(LENGTH + 1)), "fade_out"),
        (set(&id, Some(500), Some(LENGTH - 499)), "fade_out"),
        (set(&f.a, Some(240), None), "placement"),
    ] {
        match refused(command.clone()) {
            CommandError::Invalid { field: got, .. } => assert_eq!(got, field, "{command:?}"),
            other => panic!("{command:?}: {other:?}"),
        }
    }
    let unknown = PlacementId::parse("0000000000000000000000ZZZZ").unwrap();
    assert!(matches!(
        refused(set(&unknown, Some(1), None)),
        CommandError::NotFound { .. }
    ));
}

#[test]
fn a_trim_keeps_both_fades_bounded_the_moved_edge_first() {
    let f = fx();
    // Trimming the end to 600 ticks: the fade-out (480) stays at the new end, the fade-in
    // (240) shrinks to the 120 left.
    let (mut state, id) = with_faded_audio_placement(&f);
    ok(
        &mut state,
        &a(arrangement::Command::Resize {
            placement: id.clone(),
            edge: Edge::End,
            to: Tick(3840 + 600),
            if_occupied: Default::default(),
            clip_length: None,
            exact: false,
        }),
    );
    let p = placement(&state, &f, &id);
    let Span::Frames { length, .. } = p.span else {
        panic!()
    };
    assert_eq!(
        length.get(),
        13_781,
        "600 ticks of 44.1 kHz at 120 bpm, floored"
    );
    assert_eq!(fades(p), (120, 480));
    // A short trim keeps both as they are.
    let (mut state, id) = with_faded_audio_placement(&f);
    ok(
        &mut state,
        &a(arrangement::Command::Resize {
            placement: id.clone(),
            edge: Edge::End,
            to: Tick(3840 + 900),
            if_occupied: Default::default(),
            clip_length: None,
            exact: false,
        }),
    );
    assert_eq!(fades(placement(&state, &f, &id)), (240, 480));
    // Trimming the start: the fade-in stays at the new start, the fade-out gives way.
    let (mut state, id) = with_faded_audio_placement(&f);
    ok(
        &mut state,
        &a(arrangement::Command::Resize {
            placement: id.clone(),
            edge: Edge::Start,
            to: Tick(3840 + 400),
            if_occupied: Default::default(),
            clip_length: None,
            exact: false,
        }),
    );
    let p = placement(&state, &f, &id);
    assert_eq!(p.start, Tick(3840 + 400));
    assert_eq!(fades(p), (240, 320));
    // Growing the start back to the left keeps both.
    ok(
        &mut state,
        &a(arrangement::Command::Resize {
            placement: id.clone(),
            edge: Edge::Start,
            to: Tick(3840 + 100),
            if_occupied: Default::default(),
            clip_length: None,
            exact: false,
        }),
    );
    assert_eq!(fades(placement(&state, &f, &id)), (240, 320));
}

#[test]
fn a_split_gives_each_part_the_fade_of_its_outer_edge() {
    let f = fx();
    let (mut state, id) = with_faded_audio_placement(&f);
    let Output::Arrangement(arrangement::Output::Split { placement: right }) = ok(
        &mut state,
        &a(arrangement::Command::Split {
            placement: id.clone(),
            at: Tick(3840 + 480),
        }),
    ) else {
        panic!()
    };
    assert_eq!(fades(placement(&state, &f, &id)), (240, 0));
    assert_eq!(fades(placement(&state, &f, &right)), (0, 480));
    // A split closer to the start than the fade-in: the left part's fade-in is bounded to it.
    let (mut state, id) = with_faded_audio_placement(&f);
    let Output::Arrangement(arrangement::Output::Split { placement: right }) = ok(
        &mut state,
        &a(arrangement::Command::Split {
            placement: id.clone(),
            at: Tick(3840 + 100),
        }),
    ) else {
        panic!()
    };
    let left = placement(&state, &f, &id);
    assert!(
        left.fade_in.get() <= 100 && left.fade_in.get() >= 99,
        "{left:?}"
    );
    assert_eq!(left.fade_out.get(), 0);
    assert_eq!(fades(placement(&state, &f, &right)), (0, 480));
}

#[test]
fn a_cut_by_another_placement_or_a_time_edit_leaves_no_fade_at_the_cut() {
    let f = fx();
    let track = f.audio_track.clone();
    // Delete the time inside the placement: the left part keeps the fade-in, the right part
    // the fade-out, nothing at the cut.
    let (mut state, _) = with_faded_audio_placement(&f);
    ok(
        &mut state,
        &a(arrangement::Command::DeleteTime {
            from: Tick(3840 + 300),
            to: Tick(3840 + 500),
        }),
    );
    let parts = placements(&state, &track);
    assert_eq!(parts.len(), 2, "{parts:?}");
    assert_eq!(fades(&parts[0].1), (240, 0));
    // The right part lasts 460 ticks: its fade-out is bounded to it.
    assert_eq!(fades(&parts[1].1), (0, 460));
    // A copy dropped on its second half: what is left of it ends at the copy, without a
    // fade-out; the copy has both.
    let (mut state, id) = with_faded_audio_placement(&f);
    ok(
        &mut state,
        &a(arrangement::Command::Duplicate {
            placements: vec![id.clone()],
            linked: true,
            by: Some(Tick(600)),
            if_occupied: Default::default(),
        }),
    );
    let parts = placements(&state, &track);
    assert_eq!(parts.len(), 2, "{parts:?}");
    assert_eq!(parts[0].0, id);
    assert_eq!(fades(&parts[0].1), (240, 0));
    assert_eq!(fades(&parts[1].1), (240, 480));
    // Insert time inside it: the same.
    let (mut state, _) = with_faded_audio_placement(&f);
    ok(
        &mut state,
        &a(arrangement::Command::InsertTime {
            at: Tick(3840 + 300),
            length: Tick(960),
        }),
    );
    let parts = placements(&state, &track);
    assert_eq!(parts.len(), 2, "{parts:?}");
    assert_eq!(fades(&parts[0].1), (240, 0));
    assert_eq!(fades(&parts[1].1), (0, 480));
}

#[test]
fn a_copy_a_move_and_a_repeat_keep_the_fades() {
    let f = fx();
    let track = f.audio_track.clone();
    let (mut state, id) = with_faded_audio_placement(&f);
    ok(
        &mut state,
        &a(arrangement::Command::Move {
            placements: vec![id.clone()],
            by: Tick(960),
            if_occupied: Default::default(),
        }),
    );
    assert_eq!(fades(placement(&state, &f, &id)), (240, 480));
    ok(
        &mut state,
        &a(arrangement::Command::Duplicate {
            placements: vec![id.clone()],
            linked: true,
            by: None,
            if_occupied: Default::default(),
        }),
    );
    let all = placements(&state, &track);
    assert_eq!(all.len(), 2);
    assert!(all.iter().all(|(_, p)| fades(p) == (240, 480)), "{all:?}");
    // A repeat: whole copies keep both; the last one, cut at `until`, keeps its fade-in.
    let (mut state, _) = with_faded_audio_placement(&f);
    let id = placements(&state, &track)[0].0.clone();
    ok(
        &mut state,
        &a(arrangement::Command::Repeat {
            placement: id,
            until: Tick(3840 + LENGTH * 2 + 500),
            if_occupied: Default::default(),
        }),
    );
    let all = placements(&state, &track);
    assert_eq!(all.len(), 3, "{all:?}");
    assert_eq!(fades(&all[1].1), (240, 480));
    assert_eq!(fades(&all[2].1), (240, 0));
}

#[test]
fn deleting_the_clip_and_undoing_it_brings_the_fades_back() {
    let f = fx();
    let (mut state, id) = with_faded_audio_placement(&f);
    let before = state.project.clone();
    let outcome = run(
        &Command::Clip(commands::clip::Command::Delete {
            clip: f.audio_clip.clone(),
        }),
        &mut state,
        &mut context(),
    )
    .unwrap();
    assert!(
        !state.project.tracks[&f.audio_track]
            .placements
            .contains_key(&id)
    );
    let Undo::Inverse(inverse) = outcome.undo else {
        panic!("no inverse")
    };
    inverse.apply(&mut state, &mut context()).unwrap();
    assert_eq!(state.project, before);
    assert_eq!(fades(placement(&state, &f, &id)), (240, 480));
}

#[test]
fn a_restore_refuses_a_fade_on_a_midi_record_and_a_negative_one() {
    let f = fx();
    let (state, id) = with_faded_audio_placement(&f);
    let record = |track: &TrackId, id: &PlacementId, p: &Placement| {
        let mut r = arrangement::PlacementRecord {
            id: id.clone(),
            clip: p.clip.clone(),
            start: p.start,
            length: Tick(0),
            offset: Tick(0),
            frames: None,
            fade_in: p.fade_in,
            fade_out: p.fade_out,
        };
        match p.span {
            Span::Ticks { length, offset } => {
                r.length = length;
                r.offset = offset;
            }
            Span::Frames { length, offset } => {
                r.frames = Some(arrangement::FrameSpan {
                    length: length.get(),
                    offset: offset.get(),
                });
            }
        }
        arrangement::TrackEdit {
            track: track.clone(),
            put: vec![r],
            remove: vec![],
            clips: vec![],
            audio_clips: vec![],
            remove_clips: vec![],
        }
    };
    let restore = |edit| {
        a(arrangement::Command::Restore {
            edits: vec![edit],
            exact: false,
        })
    };
    // A MIDI placement given a fade.
    let mut midi = state.project.tracks[&f.track].placements[&f.a].clone();
    midi.fade_in = Tick(10);
    assert!(matches!(
        check_refusal(&restore(record(&f.track, &f.a, &midi)), &state, &context()).unwrap(),
        CommandError::Invalid { .. }
    ));
    // An audio one with a negative fade.
    let mut audio = placement(&state, &f, &id).clone();
    audio.fade_out = Tick(-5);
    assert!(matches!(
        check_refusal(
            &restore(record(&f.audio_track, &id, &audio)),
            &state,
            &context()
        )
        .unwrap(),
        CommandError::Invalid { .. }
    ));
}

#[test]
fn the_engine_receives_the_fades_with_the_placement() {
    let f = fx();
    let (state, _) = with_faded_audio_placement(&f);
    let (msgs, _) = commands::engine_msgs::snapshot(&state.project, &state.session);
    let faded: Vec<_> = msgs
        .iter()
        .filter_map(|m| match m {
            engine::msg::ControlMsg::TrackPlacementsUpload { placements, .. } => Some(placements),
            _ => None,
        })
        .flatten()
        .filter(|p| p.fade_in.get() != 0 || p.fade_out.get() != 0)
        .map(|p| (p.fade_in.get(), p.fade_out.get()))
        .collect();
    assert_eq!(faded, vec![(240, 480)]);
}
