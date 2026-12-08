//! #1094: `arrangement.paste`: placements put down at a tick and, as a group, on other
//! tracks that keep their gap; independent or linked copies; a taken place refused and the
//! clip in the way named; the exact undo.

use crate::arrangement_examples;
use ::project::{ClipContent, PlacementId, Span, Tick, TrackId};
use arrangement_examples::{ArFx, a, fx, with_second_track};
use commands::arrangement::{self, CopiedClip, CopiedPlacement, IfOccupied};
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

/// What the page puts on its board when it copies placements (#1157): each placement as it
/// is, its track and its row among the copied tracks, and the content of their clips.
#[derive(Clone, Debug)]
struct Board {
    placements: Vec<CopiedPlacement>,
    clips: Vec<CopiedClip>,
}

fn copy(state: &State, ids: &[&PlacementId]) -> Board {
    let order: Vec<TrackId> = state
        .project
        .tracks_in_order()
        .into_iter()
        .map(|(id, _)| id.clone())
        .collect();
    let found: Vec<(TrackId, usize, ::project::Placement)> = ids
        .iter()
        .map(|id| {
            let (track, t) = state
                .project
                .tracks
                .iter()
                .find(|(_, t)| t.placements.contains_key(*id))
                .expect("a placement of the project");
            let row = order.iter().position(|x| x == track).unwrap();
            (track.clone(), row, t.placements[*id].clone())
        })
        .collect();
    let low = found.iter().map(|(_, r, _)| *r).min().unwrap_or(0);
    let mut clips: Vec<CopiedClip> = Vec::new();
    for (track, _, p) in &found {
        if !clips.iter().any(|c| c.id == p.clip) {
            clips.push(CopiedClip {
                id: p.clip.clone(),
                clip: state.project.tracks[track].clips[&p.clip].clone(),
            });
        }
    }
    Board {
        placements: found
            .into_iter()
            .map(|(track, row, placement)| CopiedPlacement {
                track,
                row: u32::try_from(row - low).unwrap(),
                placement,
            })
            .collect(),
        clips,
    }
}

/// The paste of a board.
fn paste_board(
    board: &Board,
    at: i64,
    track: Option<&TrackId>,
    linked: bool,
    if_occupied: IfOccupied,
) -> arrangement::Command {
    arrangement::Command::Paste {
        placements: board.placements.clone(),
        clips: if linked {
            Vec::new()
        } else {
            board.clips.clone()
        },
        at: Tick(at),
        track: track.cloned(),
        linked,
        if_occupied,
    }
}

/// A copy of `placements` made right before the paste (the board of #1094's tests).
#[derive(Clone, Debug)]
struct Paste {
    ids: Vec<PlacementId>,
    at: i64,
    track: Option<TrackId>,
    linked: bool,
    if_occupied: IfOccupied,
}

fn paste(
    placements: &[&PlacementId],
    at: i64,
    track: Option<&TrackId>,
    linked: bool,
    if_occupied: IfOccupied,
) -> Paste {
    Paste {
        ids: placements.iter().map(|p| (*p).clone()).collect(),
        at,
        track: track.cloned(),
        linked,
        if_occupied,
    }
}

/// A command, or a paste copied from the state it runs on.
trait On {
    fn on(self, state: &State) -> arrangement::Command;
}
impl On for arrangement::Command {
    fn on(self, _: &State) -> arrangement::Command {
        self
    }
}
impl On for Paste {
    fn on(self, state: &State) -> arrangement::Command {
        let ids: Vec<&PlacementId> = self.ids.iter().collect();
        paste_board(
            &copy(state, &ids),
            self.at,
            self.track.as_ref(),
            self.linked,
            self.if_occupied,
        )
    }
}

fn pasted(state: &mut State, command: impl On) -> arrangement::Output {
    let command = command.on(state);
    let outcome = run(&a(command), state, &mut fresh_context()).unwrap();
    state.project.validate().expect("the project stays valid");
    let Output::Arrangement(output) = outcome.output else {
        panic!("not an arrangement output")
    };
    output
}

fn refused(state: &State, command: impl On) -> CommandError {
    check_refusal(&a(command.on(state)), state, &fresh_context()).unwrap()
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
        match run(&a(command.on(&state)), &mut now, &mut fresh_context()) {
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
        let outcome = run(&a(command.clone().on(&state)), &mut now, &mut ctx).unwrap();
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
}

// --- #1157: the board holds what was copied ------------------------------------------------

fn track_mut<'a>(state: &'a mut State, id: &TrackId) -> &'a mut ::project::Track {
    state.project.tracks.get_mut(id).unwrap()
}

fn midi_length(clip: &::project::Clip) -> i64 {
    match &clip.content {
        ClipContent::Midi { length, .. } => length.get(),
        ClipContent::Audio { .. } => panic!("a MIDI clip"),
    }
}

fn the_copy<'a>(
    state: &'a State,
    track: &TrackId,
    out: &arrangement::Output,
) -> &'a ::project::Placement {
    let arrangement::Output::Paste { placements, .. } = out else {
        panic!("not a paste")
    };
    &state.project.tracks[track].placements[&placements[0]]
}

#[test]
fn a_source_lengthened_after_the_copy_pastes_as_it_was_copied() {
    let f = fx();
    let board = copy(&f.state, &[&f.a]);
    let copied_span = f.state.project.tracks[&f.track].placements[&f.a].span;
    let mut state = f.state.clone();
    // The placement now runs twice as long, and its clip too.
    let track = track_mut(&mut state, &f.track);
    track.placements.get_mut(&f.a).unwrap().span = Span::Ticks {
        length: Tick(7_680),
        offset: Tick(0),
    };
    if let ClipContent::Midi { length, .. } = &mut track.clips.get_mut(&f.looped).unwrap().content {
        *length = Tick(7_680);
    }
    state.project.validate().unwrap();
    for linked in [false, true] {
        let mut now = state.clone();
        let out = pasted(
            &mut now,
            paste_board(&board, 20_000, None, linked, IfOccupied::Refuse),
        );
        let pasted_one = the_copy(&now, &f.track, &out);
        assert_eq!(pasted_one.span, copied_span, "linked: {linked}");
        assert_eq!(pasted_one.start, Tick(20_000));
        let clip = &now.project.tracks[&f.track].clips[&pasted_one.clip];
        // An independent copy has the clip as it was copied; a linked one plays the live clip.
        assert_eq!(midi_length(clip), if linked { 7_680 } else { 3_840 });
    }
}

#[test]
fn a_source_shortened_after_the_copy_pastes_its_copied_content() {
    let f = fx();
    // C plays the straight clip from its tick 480.
    let board = copy(&f.state, &[&f.c]);
    let copied = f.state.project.tracks[&f.track].clips[&f.straight].clone();
    let mut state = f.state.clone();
    let track = track_mut(&mut state, &f.track);
    if let ClipContent::Midi { length, notes, .. } =
        &mut track.clips.get_mut(&f.straight).unwrap().content
    {
        *length = Tick(400);
        notes.retain(|n| n.start.get() + n.length.get() <= 400);
    }
    track.placements.get_mut(&f.c).unwrap().span = Span::Ticks {
        length: Tick(400),
        offset: Tick(0),
    };
    state.project.validate().unwrap();
    // Independent: the copied clip, whole.
    let mut now = state.clone();
    let out = pasted(
        &mut now,
        paste_board(&board, 20_000, None, false, IfOccupied::Refuse),
    );
    let pasted_one = the_copy(&now, &f.track, &out).clone();
    assert_eq!(
        pasted_one.span,
        f.state.project.tracks[&f.track].placements[&f.c].span
    );
    let clip = &now.project.tracks[&f.track].clips[&pasted_one.clip];
    assert_eq!(clip.content, copied.content);
    assert_eq!(clip.name, copied.name);
    // Linked: the live clip no longer holds the copied offset; refused, nothing changed, the
    // reason given.
    let error = refused(
        &state,
        paste_board(&board, 20_000, None, true, IfOccupied::Refuse),
    );
    let CommandError::Invalid { field, message } = error else {
        panic!("{error:?}")
    };
    assert_eq!(field, "linked");
    assert!(message.contains("independent"), "{message}");
}

#[test]
fn a_source_moved_after_the_copy_pastes_from_the_copied_starts() {
    let f = fx();
    // A at 0, C at 7680.
    let board = copy(&f.state, &[&f.a, &f.c]);
    let mut state = f.state.clone();
    track_mut(&mut state, &f.track)
        .placements
        .get_mut(&f.a)
        .unwrap()
        .start = Tick(30_000);
    state.project.validate().unwrap();
    let arrangement::Output::Paste { placements, .. } = pasted(
        &mut state,
        paste_board(&board, 50_000, None, false, IfOccupied::Refuse),
    ) else {
        panic!()
    };
    let track = &state.project.tracks[&f.track];
    assert_eq!(track.placements[&placements[0]].start, Tick(50_000));
    assert_eq!(track.placements[&placements[1]].start, Tick(57_680));
}

#[test]
fn a_deleted_placement_still_pastes_independent_and_linked() {
    let f = fx();
    let board = copy(&f.state, &[&f.a]);
    let mut state = f.state.clone();
    // The cut of the page: copied, then `arrangement.delete` (its clip stays in the pool).
    pasted(
        &mut state,
        arrangement::Command::Delete {
            placements: vec![f.a.clone()],
        },
    );
    for linked in [false, true] {
        let mut now = state.clone();
        let out = pasted(
            &mut now,
            paste_board(&board, 20_000, None, linked, IfOccupied::Refuse),
        );
        let p = the_copy(&now, &f.track, &out);
        assert_eq!(p.start, Tick(20_000));
        assert_eq!(p.clip == f.looped, linked, "linked: {linked}");
    }
}

#[test]
fn a_deleted_clip_pastes_an_independent_copy_and_refuses_a_linked_one() {
    let f = fx();
    let board = copy(&f.state, &[&f.c]);
    let copied = f.state.project.tracks[&f.track].clips[&f.straight].clone();
    let mut state = f.state.clone();
    commands::run(
        &commands::Command::Clip(commands::clip::Command::Delete {
            clip: f.straight.clone(),
        }),
        &mut state,
        &mut fresh_context(),
    )
    .unwrap();
    let mut now = state.clone();
    let out = pasted(
        &mut now,
        paste_board(&board, 20_000, None, false, IfOccupied::Refuse),
    );
    let p = the_copy(&now, &f.track, &out);
    assert_eq!(
        now.project.tracks[&f.track].clips[&p.clip].content,
        copied.content
    );
    let error = refused(
        &state,
        paste_board(&board, 20_000, None, true, IfOccupied::Refuse),
    );
    let CommandError::Invalid { field, message } = error else {
        panic!("{error:?}")
    };
    assert_eq!(field, "linked");
    assert!(message.contains("no longer exists"), "{message}");
}

#[test]
fn a_deleted_audio_clip_pastes_an_independent_copy_of_the_same_file() {
    let f = fx();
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
    let board = copy(&state, &[&placement]);
    let copied = state.project.tracks[&f.audio_track].clips[&f.audio_clip].clone();
    commands::run(
        &commands::Command::Clip(commands::clip::Command::Delete {
            clip: f.audio_clip.clone(),
        }),
        &mut state,
        &mut fresh_context(),
    )
    .unwrap();
    let out = pasted(
        &mut state,
        paste_board(&board, 40_000, None, false, IfOccupied::Refuse),
    );
    let p = the_copy(&state, &f.audio_track, &out);
    assert!(matches!(p.span, Span::Frames { .. }));
    assert_eq!(
        state.project.tracks[&f.audio_track].clips[&p.clip].content,
        copied.content
    );
}

#[test]
fn a_deleted_or_moved_track_leaves_the_rows_of_the_copy() {
    let (f, state, second, first_of_second) = two_tracks();
    let board = copy(&state, &[&f.a, &first_of_second]);
    let order = |s: &State| -> Vec<TrackId> {
        s.project
            .tracks_in_order()
            .into_iter()
            .map(|(id, _)| id.clone())
            .collect()
    };
    // When copied, the audio track sat between the two MIDI tracks: the copy spans three rows.
    let rows = order(&state);
    assert_eq!(
        rows,
        vec![f.track.clone(), f.audio_track.clone(), second.clone()]
    );
    assert_eq!(
        board.placements.iter().map(|p| p.row).collect::<Vec<_>>(),
        vec![0, 2]
    );
    // The audio track goes: the gaps of the copy stay those it was copied with, so from the
    // first track the lower copy falls off the list; each copy still goes back to its own
    // track, independent or linked.
    let mut moved = state.clone();
    moved.project.tracks.remove(&f.audio_track);
    assert_eq!(order(&moved), vec![f.track.clone(), second.clone()]);
    for linked in [false, true] {
        let error = refused(
            &moved,
            paste_board(&board, 30_000, Some(&f.track), linked, IfOccupied::Refuse),
        );
        assert!(
            matches!(error, CommandError::Invalid { ref field, .. } if field == "track"),
            "{error:?}"
        );
        let mut now = moved.clone();
        pasted(
            &mut now,
            paste_board(&board, 30_000, None, linked, IfOccupied::Refuse),
        );
        assert!(starts(&now, &f.track).contains(&30_000));
        assert!(starts(&now, &second).contains(&30_000));
    }
    // A linked copy named onto another track than its own is refused.
    let error = refused(
        &state,
        paste_board(
            &copy(&state, &[&f.a]),
            30_000,
            Some(&second),
            true,
            IfOccupied::Refuse,
        ),
    );
    assert!(
        matches!(error, CommandError::Invalid { ref field, .. } if field == "linked"),
        "{error:?}"
    );
    // The second track is gone: an independent copy of its placement still lands on a named
    // track; without one, its own track is missing.
    let only_second = copy(&state, &[&first_of_second]);
    let mut gone = state.clone();
    gone.project.tracks.remove(&second);
    let mut now = gone.clone();
    pasted(
        &mut now,
        paste_board(
            &only_second,
            30_000,
            Some(&f.track),
            false,
            IfOccupied::Refuse,
        ),
    );
    assert!(starts(&now, &f.track).contains(&30_000));
    let error = refused(
        &gone,
        paste_board(&only_second, 30_000, None, false, IfOccupied::Refuse),
    );
    assert!(matches!(error, CommandError::NotFound { .. }), "{error:?}");
}

#[test]
fn a_cut_then_a_paste_undo_back_to_the_start() {
    let f = fx();
    let start = f.state.clone();
    let board = copy(&start, &[&f.a, &f.b]);
    let mut state = start.clone();
    let mut ctx = fresh_context();
    let cut = run(
        &a(arrangement::Command::Delete {
            placements: vec![f.a.clone(), f.b.clone()],
        }),
        &mut state,
        &mut ctx,
    )
    .unwrap();
    let after_cut = state.clone();
    let put = run(
        &a(paste_board(&board, 20_000, None, false, IfOccupied::Refuse)),
        &mut state,
        &mut ctx,
    )
    .unwrap();
    state.project.validate().unwrap();
    let (Undo::Inverse(undo_put), Undo::Inverse(undo_cut)) = (put.undo, cut.undo) else {
        panic!("no inverse")
    };
    undo_put.apply(&mut state, &mut ctx).unwrap();
    assert_eq!(state.project, after_cut.project);
    undo_cut.apply(&mut state, &mut ctx).unwrap();
    assert_eq!(state.project, start.project);
}

#[test]
fn a_board_that_breaks_a_rule_is_refused_and_changes_nothing() {
    let f = fx();
    let board = copy(&f.state, &[&f.a]);
    let mut cases: Vec<(Board, &str)> = Vec::new();
    // No content for the copied clip.
    let mut b = board.clone();
    b.clips.clear();
    cases.push((b, "clips"));
    // The same clip given twice.
    let mut b = board.clone();
    b.clips.push(b.clips[0].clone());
    cases.push((b, "clips"));
    // A clip whose notes and loop leave its length.
    let mut b = board.clone();
    if let ClipContent::Midi { length, .. } = &mut b.clips[0].clip.content {
        *length = Tick(100);
    }
    b.placements[0].placement.span = Span::Ticks {
        length: Tick(100),
        offset: Tick(0),
    };
    cases.push((b, "clips[0]"));
    // A span of frames for a MIDI clip.
    let mut b = board.clone();
    b.placements[0].placement.span = Span::Frames {
        length: ::project::Frame::new(10),
        offset: ::project::Frame::new(0),
    };
    cases.push((b, "placements[0]"));
    // An offset past the clip.
    let mut b = board.clone();
    b.placements[0].placement.span = Span::Ticks {
        length: Tick(960),
        offset: Tick(5_000),
    };
    cases.push((b, "placements[0]"));
    // A start off the timeline (no overflow on the way).
    let mut b = board.clone();
    b.placements[0].placement.start = Tick(i64::MIN);
    cases.push((b, "placements[0]"));
    // The same placement given twice: the copies would carve each other, in either mode.
    let mut b = board.clone();
    b.placements.push(b.placements[0].clone());
    cases.push((b, "placements"));
    for (b, field) in cases {
        for if_occupied in [IfOccupied::Refuse, IfOccupied::Replace] {
            let error = refused(&f.state, paste_board(&b, 20_000, None, false, if_occupied));
            let CommandError::Invalid {
                field: ref got,
                ref message,
            } = error
            else {
                panic!("{field}: {error:?}")
            };
            assert!(got.starts_with(field), "{field}: {error:?}");
            // An independent paste is never told to paste an independent copy.
            assert!(!message.contains("independent"), "{message}");
        }
    }
}

#[test]
fn an_audio_board_is_checked_against_its_clip() {
    let f = fx();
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
    let board = copy(&state, &[&placement]);
    let frames_of = |b: &Board| match b.clips[0].clip.content {
        ClipContent::Audio { frames, .. } => frames.get(),
        ClipContent::Midi { .. } => panic!("audio"),
    };
    let clip_frames = frames_of(&board);
    let span = |length: u64, offset: u64| Span::Frames {
        length: ::project::Frame::new(length),
        offset: ::project::Frame::new(offset),
    };
    let mut cases: Vec<(Board, &str)> = Vec::new();
    // No frame played.
    let mut b = board.clone();
    b.placements[0].placement.span = span(0, 0);
    cases.push((b, "placements[0]"));
    // Past a clip without a loop.
    let mut b = board.clone();
    b.placements[0].placement.span = span(clip_frames, 1);
    cases.push((b, "placements[0]"));
    // Content whose range leaves its file.
    let mut b = board.clone();
    if let ClipContent::Audio { frames, media, .. } = &mut b.clips[0].clip.content {
        *frames = ::project::Frame::new(media.frames.get() + 1);
    }
    cases.push((b, "clips[0]"));
    // A gain `clip.audio.set_gain` would refuse.
    let mut b = board.clone();
    if let ClipContent::Audio { gain_db, .. } = &mut b.clips[0].clip.content {
        *gain_db = 200.0;
    }
    cases.push((b, "clips[0].gain_db"));
    for (b, field) in cases {
        let error = refused(
            &state,
            paste_board(&b, 40_000, None, false, IfOccupied::Refuse),
        );
        assert!(
            matches!(error, CommandError::Invalid { field: ref got, .. } if got.starts_with(field)),
            "{field}: {error:?}"
        );
    }
    // With a loop the copy may play past the clip's end, round the loop.
    let mut b = board.clone();
    if let ClipContent::Audio { looping, .. } = &mut b.clips[0].clip.content {
        *looping = Some(::project::FrameLoop {
            start: ::project::Frame::new(0),
            end: ::project::Frame::new(clip_frames),
        });
    }
    b.placements[0].placement.span = span(clip_frames * 2, 1);
    let mut now = state.clone();
    pasted(
        &mut now,
        paste_board(&b, 40_000, None, false, IfOccupied::Refuse),
    );
    // The live clip trimmed after the copy: a linked paste no longer fits, and says so.
    let mut trimmed = state.clone();
    let track = track_mut(&mut trimmed, &f.audio_track);
    if let ClipContent::Audio { frames, .. } =
        &mut track.clips.get_mut(&f.audio_clip).unwrap().content
    {
        *frames = ::project::Frame::new(clip_frames / 2);
    }
    track.placements.get_mut(&placement).unwrap().span = span(clip_frames / 2, 0);
    trimmed.project.validate().unwrap();
    let error = refused(
        &trimmed,
        paste_board(&board, 40_000, None, true, IfOccupied::Refuse),
    );
    let CommandError::Invalid { field, message } = error else {
        panic!("{error:?}")
    };
    assert_eq!(field, "linked");
    assert!(message.contains("independent"), "{message}");
}

#[test]
fn the_history_names_the_copied_clips_even_when_they_are_gone() {
    let f = fx();
    let board = copy(&f.state, &[&f.c]);
    let name = f.state.project.tracks[&f.track].clips[&f.straight]
        .name
        .clone();
    let mut state = f.state.clone();
    commands::run(
        &commands::Command::Clip(commands::clip::Command::Delete {
            clip: f.straight.clone(),
        }),
        &mut state,
        &mut fresh_context(),
    )
    .unwrap();
    let subject = commands::describe::before(
        &a(paste_board(&board, 20_000, None, false, IfOccupied::Refuse)),
        &state.project,
    )
    .expect("a subject");
    assert_eq!(subject.count, 1);
    assert_eq!(subject.objects, vec![name]);
    assert_eq!(subject.within.len() + subject.within_unnamed.len(), 1);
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
