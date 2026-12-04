//! #1094: `arrangement.paste`: placements put down at a tick and, as a group, on other
//! tracks that keep their gap; independent or linked copies; a taken place refused and the
//! clip in the way named; the exact undo.

use crate::arrangement_examples;
use ::project::{PlacementId, Span, Tick, TrackId};
use arrangement_examples::{ArFx, a, fx, with_second_track};
use commands::arrangement::{self, IfOccupied};
use commands::testing::check_refusal;
use commands::{CommandError, Output, State, Undo, run};

fn fresh_context() -> commands::Context {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    commands::Context::new(
        commands::Author::User,
        ::project::IdGenerator::new(
            1_692_000_000_000 + n,
            0x00AC_0000_0000_0000_0000 + u128::from(n),
        ),
    )
}

fn paste(
    placements: &[&PlacementId],
    at: i64,
    track: Option<&TrackId>,
    linked: bool,
    if_occupied: IfOccupied,
) -> arrangement::Command {
    arrangement::Command::Paste {
        placements: placements.iter().map(|p| (*p).clone()).collect(),
        at: Tick(at),
        track: track.cloned(),
        linked,
        if_occupied,
    }
}

fn pasted(state: &mut State, command: arrangement::Command) -> arrangement::Output {
    let outcome = run(&a(command), state, &mut fresh_context()).unwrap();
    state.project.validate().expect("the project stays valid");
    let Output::Arrangement(output) = outcome.output else {
        panic!("not an arrangement output")
    };
    output
}

fn refused(state: &State, command: arrangement::Command) -> CommandError {
    check_refusal(&a(command), state, &fresh_context()).unwrap()
}

/// The first placement of the second track (the copy of `a`), and the rest of its state.
fn two_tracks() -> (ArFx, State, TrackId, PlacementId) {
    let f = fx();
    let (state, second) = with_second_track(&f);
    let first = state.project.tracks[&second]
        .placements
        .iter()
        .min_by_key(|(_, p)| p.start.get())
        .map(|(id, _)| id.clone())
        .unwrap();
    (f, state, second, first)
}

fn starts(state: &State, track: &TrackId) -> Vec<i64> {
    let mut v: Vec<i64> = state.project.tracks[track]
        .placements
        .values()
        .map(|p| p.start.get())
        .collect();
    v.sort();
    v
}

#[test]
fn a_paste_on_free_ground_puts_an_independent_copy_at_the_tick() {
    let f = fx();
    let mut state = f.state.clone();
    let clips_before = state.project.tracks[&f.track].clips.len();
    let arrangement::Output::Paste {
        placements,
        clips,
        overwritten,
    } = pasted(
        &mut state,
        paste(&[&f.a], 20_000, None, false, IfOccupied::Refuse),
    )
    else {
        panic!("not a paste")
    };
    assert_eq!((placements.len(), clips.len(), overwritten), (1, 1, 0));
    let track = &state.project.tracks[&f.track];
    assert_eq!(track.clips.len(), clips_before + 1);
    let copy = &track.placements[&placements[0]];
    assert_eq!(copy.start, Tick(20_000));
    assert_eq!(copy.clip, clips[0]);
    assert_ne!(
        copy.clip, track.placements[&f.a].clip,
        "an independent clip"
    );
    assert_eq!(
        copy.span, track.placements[&f.a].span,
        "same length and offset"
    );
    assert_eq!(track.clips[&clips[0]].slot, None, "not in the launch grid");
    assert_eq!(
        track.clips[&clips[0]].name,
        track.clips[&track.placements[&f.a].clip].name
    );
}

#[test]
fn a_group_keeps_the_gaps_between_its_placements_in_time() {
    let f = fx();
    let mut state = f.state.clone();
    // A starts at 0, B at 3840: the group lands from 20 000 with the same 3 840 between them.
    let arrangement::Output::Paste {
        placements, clips, ..
    } = pasted(
        &mut state,
        paste(&[&f.b, &f.a], 20_000, None, false, IfOccupied::Refuse),
    )
    else {
        panic!()
    };
    assert_eq!(placements.len(), 2);
    let track = &state.project.tracks[&f.track];
    assert_eq!(
        track.placements[&placements[0]].start,
        Tick(23_840),
        "B, in the order of the list"
    );
    assert_eq!(track.placements[&placements[1]].start, Tick(20_000), "A");
    // A and B share one clip: they stay linked among the copies, one clip made.
    assert_eq!(clips.len(), 1);
    assert_eq!(
        track.placements[&placements[0]].clip,
        track.placements[&placements[1]].clip
    );
}

#[test]
fn several_tracks_keep_their_gap_and_land_on_the_chosen_track() {
    let (f, mut state, second, first_of_second) = two_tracks();
    let order: Vec<TrackId> = state
        .project
        .tracks_in_order()
        .into_iter()
        .map(|(id, _)| id.clone())
        .collect();
    let row = |t: &TrackId| order.iter().position(|x| x == t).unwrap();
    // Without `track` each placement stays on its track.
    let mut plain = state.clone();
    pasted(
        &mut plain,
        paste(
            &[&f.a, &first_of_second],
            30_000,
            None,
            false,
            IfOccupied::Refuse,
        ),
    );
    assert!(starts(&plain, &f.track).contains(&30_000));
    assert!(starts(&plain, &second).contains(&30_000));
    // Whatever track is named, the two sources keep their gap of rows, or the paste is refused
    // whole: over every track of the project, at least one success and one refusal.
    let (mut done, mut turned_down) = (0, 0);
    for target in &order {
        let command = paste(
            &[&f.a, &first_of_second],
            30_000,
            Some(target),
            false,
            IfOccupied::Replace,
        );
        let mut now = state.clone();
        match run(&a(command), &mut now, &mut fresh_context()) {
            Ok(_) => {
                done += 1;
                let shift = row(target) as i64 - row(&f.track) as i64;
                for from in [&f.track, &second] {
                    let landed = &order[(row(from) as i64 + shift) as usize];
                    assert!(
                        starts(&now, landed).contains(&30_000),
                        "{from:?} to {landed:?}"
                    );
                }
            }
            Err(_) => {
                turned_down += 1;
                assert_eq!(now, state, "a refusal changes nothing");
            }
        }
    }
    assert!(
        done >= 1 && turned_down >= 1,
        "{done} done, {turned_down} refused"
    );
    // A alone goes to the second track.
    let before = starts(&state, &f.track);
    pasted(
        &mut state,
        paste(&[&f.a], 30_000, Some(&second), false, IfOccupied::Refuse),
    );
    assert_eq!(
        starts(&state, &f.track),
        before,
        "the source track is untouched"
    );
    assert!(starts(&state, &second).contains(&30_000));
}

#[test]
fn a_selection_cannot_leave_the_list_of_tracks() {
    let (f, state, _second, first_of_second) = two_tracks();
    let last = state
        .project
        .tracks_in_order()
        .last()
        .map(|(id, _)| (*id).clone())
        .unwrap();
    // The upper placement goes to the last track, so the lower one would fall off the list.
    let error = refused(
        &state,
        paste(
            &[&f.a, &first_of_second],
            30_000,
            Some(&last),
            false,
            IfOccupied::Refuse,
        ),
    );
    assert!(
        matches!(error, CommandError::Invalid { ref field, .. } if field == "track"),
        "{error:?}"
    );
}

#[test]
fn a_taken_place_is_refused_and_names_the_clip_in_the_way() {
    let f = fx();
    let before = f.state.clone();
    let name = before.project.tracks[&f.track].clips
        [&before.project.tracks[&f.track].placements[&f.b].clip]
        .name
        .clone();
    // B plays from 3840 to 5760: pasting A (3840 long) at 4000 lands on it.
    let error = refused(
        &before,
        paste(&[&f.b], 4_000, None, false, IfOccupied::Refuse),
    );
    let CommandError::Invalid { field, message } = error else {
        panic!("{error:?}")
    };
    assert_eq!(
        field, "if_occupied",
        "the page maps this field to the taken-place text"
    );
    assert!(message.contains(&format!("\"{name}\"")), "{message}");
    // The same paste with the default replaces: B is carved.
    let mut state = before.clone();
    let arrangement::Output::Paste { overwritten, .. } = pasted(
        &mut state,
        paste(&[&f.b], 4_000, None, false, IfOccupied::Replace),
    ) else {
        panic!()
    };
    assert!(overwritten >= 1);
}

#[test]
fn an_unknown_target_track_is_refused() {
    let f = fx();
    let unknown = TrackId::generate(&mut ::project::IdGenerator::new(1, 9));
    let error = refused(
        &f.state,
        paste(&[&f.a], 20_000, Some(&unknown), false, IfOccupied::Refuse),
    );
    assert!(matches!(error, CommandError::NotFound { .. }), "{error:?}");
}

#[test]
fn skip_is_refused() {
    let f = fx();
    let error = refused(
        &f.state,
        paste(&[&f.a], 20_000, None, false, IfOccupied::Skip),
    );
    assert!(matches!(error, CommandError::Invalid { ref field, .. } if field == "if_occupied"));
}

#[test]
fn a_linked_paste_makes_new_placements_of_the_same_clip() {
    let f = fx();
    let mut state = f.state.clone();
    let clips_before = state.project.tracks[&f.track].clips.len();
    let arrangement::Output::Paste {
        placements, clips, ..
    } = pasted(
        &mut state,
        paste(&[&f.a], 20_000, None, true, IfOccupied::Refuse),
    )
    else {
        panic!()
    };
    assert!(clips.is_empty());
    let track = &state.project.tracks[&f.track];
    assert_eq!(track.clips.len(), clips_before);
    assert_eq!(
        track.placements[&placements[0]].clip,
        track.placements[&f.a].clip
    );
}

#[test]
fn a_linked_paste_stays_on_the_clips_own_track() {
    let (f, state, second, _) = two_tracks();
    let error = refused(
        &state,
        paste(&[&f.a], 20_000, Some(&second), true, IfOccupied::Refuse),
    );
    assert!(
        matches!(error, CommandError::Invalid { ref field, .. } if field == "linked"),
        "{error:?}"
    );
    // Naming its own track is no move: allowed.
    let mut state = state;
    pasted(
        &mut state,
        paste(&[&f.a], 20_000, Some(&f.track), true, IfOccupied::Refuse),
    );
}

#[test]
fn undo_gives_back_the_carved_placements_and_removes_the_copies_exactly() {
    let (f, state, second, first_of_second) = two_tracks();
    for command in [
        paste(&[&f.a], 20_000, None, false, IfOccupied::Refuse),
        paste(&[&f.a], 20_000, None, true, IfOccupied::Refuse),
        paste(
            &[&f.a, &first_of_second],
            4_000,
            None,
            false,
            IfOccupied::Replace,
        ),
        paste(&[&f.b], 100, Some(&second), false, IfOccupied::Replace),
    ] {
        let mut now = state.clone();
        let mut ctx = fresh_context();
        let outcome = run(&a(command.clone()), &mut now, &mut ctx).unwrap();
        assert_ne!(now.project, state.project, "{command:?}");
        let Undo::Inverse(inverse) = outcome.undo else {
            panic!("no inverse")
        };
        let redo = inverse.apply(&mut now, &mut ctx).unwrap();
        assert_eq!(now.project, state.project, "{command:?}");
        let Undo::Inverse(redo) = redo.undo else {
            panic!("no redo")
        };
        redo.apply(&mut now, &mut ctx).unwrap();
        now.project.validate().unwrap();
    }
}

#[test]
fn the_list_the_tick_and_the_timeline_are_checked() {
    let f = fx();
    for (command, field) in [
        (paste(&[], 0, None, false, IfOccupied::Refuse), "placements"),
        (
            paste(&[&f.a, &f.a], 0, None, false, IfOccupied::Refuse),
            "placements",
        ),
        (paste(&[&f.a], -1, None, false, IfOccupied::Refuse), "at"),
        (
            paste(&[&f.a], (1 << 40) - 10, None, false, IfOccupied::Refuse),
            "at",
        ),
    ] {
        let error = refused(&f.state, command.clone());
        assert!(
            matches!(error, CommandError::Invalid { field: ref got, .. } if got == field),
            "{command:?}: {error:?}"
        );
    }
    let unknown = PlacementId::generate(&mut ::project::IdGenerator::new(1, 7));
    let error = refused(
        &f.state,
        paste(&[&unknown], 0, None, false, IfOccupied::Refuse),
    );
    assert!(matches!(error, CommandError::NotFound { .. }), "{error:?}");
}

#[test]
fn an_audio_placement_pastes_to_an_audio_track_only() {
    let f = fx();
    // Place the audio clip, then paste it.
    let mut state = f.state.clone();
    let arrangement::Output::Place { placement, .. } = pasted(
        &mut state,
        arrangement::Command::Place {
            clip: f.audio_clip.clone(),
            start: Tick(0),
            length: None,
            offset: None,
            if_occupied: IfOccupied::Replace,
            copy: false,
        },
    ) else {
        panic!()
    };
    let out = pasted(
        &mut state,
        paste(&[&placement], 40_000, None, false, IfOccupied::Refuse),
    );
    let arrangement::Output::Paste {
        placements, clips, ..
    } = out
    else {
        panic!()
    };
    let track = &state.project.tracks[&f.audio_track];
    assert_eq!(track.placements[&placements[0]].start, Tick(40_000));
    assert!(matches!(
        track.placements[&placements[0]].span,
        Span::Frames { .. }
    ));
    assert_eq!(clips.len(), 1);
    // Onto the MIDI track: refused.
    let error = refused(
        &state,
        paste(
            &[&placement],
            40_000,
            Some(&f.track),
            false,
            IfOccupied::Refuse,
        ),
    );
    assert!(
        matches!(error, CommandError::Invalid { ref field, .. } if field == "track"),
        "{error:?}"
    );
}

#[test]
fn only_the_target_track_counts_for_a_taken_place() {
    let (f, mut state, second, _) = two_tracks();
    // The second track is busy at 30 000, the first one is free there.
    pasted(
        &mut state,
        paste(&[&f.a], 30_000, Some(&second), false, IfOccupied::Refuse),
    );
    let error = refused(
        &state,
        paste(&[&f.a], 30_000, Some(&second), false, IfOccupied::Refuse),
    );
    let CommandError::Invalid { field, message } = error else {
        panic!("{error:?}")
    };
    assert_eq!(field, "if_occupied");
    assert!(
        message.contains(
            &format!("{second:?}")
                .replace("TrackId(Id(\"", "")
                .replace("\"))", "")
        ),
        "{message}"
    );
    // Free on its own track: it goes through.
    pasted(
        &mut state,
        paste(&[&f.a], 30_000, None, false, IfOccupied::Refuse),
    );
}
