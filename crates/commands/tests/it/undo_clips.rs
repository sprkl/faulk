//! #1039, #1040: the undo of a clip edit puts back exactly the state before, whatever overlap a
//! project that opens may hold between placements (`Project::validate` accepts it): the deletion
//! of an audio clip whose placements overlap or end past the clip, the resize of an empty MIDI
//! clip whose original end another placement covers. An inverse sent by hand keeps every check.

use crate::arrangement_examples::{self, a, after, fx, with_audio_placement};
use ::project::{ClipContent, Placement, PlacementId, Span, Tick};
use commands::arrangement::{self, Edge, IfOccupied};
use commands::testing::{check, check_refusal, context};
use commands::{Author, Command, CommandError, Context, State, clip, history, run};
use serde_json::{Value, json};

fn fresh() -> Context {
    Context::new(
        Author::User,
        ::project::IdGenerator::new(1_690_000_000_000, 0x00AA_0000_0000_0000_0000),
    )
}

fn h(command: history::Command) -> Command {
    Command::History(command)
}

fn undo(s: &mut State) -> Result<(), CommandError> {
    run(&h(history::Command::Undo {}), s, &mut fresh()).map(|_| ())
}

fn redo(s: &mut State) -> Result<(), CommandError> {
    run(&h(history::Command::Redo {}), s, &mut fresh()).map(|_| ())
}

/// Undo and redo twice: each undo gives `from` back, each redo gives the state after back.
fn round_trips(from: &State, command: &Command) {
    check(command, from, &fresh()).unwrap();
    let mut s = from.clone();
    run(command, &mut s, &mut fresh()).unwrap();
    let after = s.project.clone();
    after.validate().unwrap();
    assert_ne!(after, from.project);
    for _ in 0..2 {
        undo(&mut s).unwrap();
        assert_eq!(s.project, from.project);
        redo(&mut s).unwrap();
        assert_eq!(s.project, after);
    }
}

/// The audio fixture with the bad placements asked for (overlap, past the clip's end).
fn audio_state(overlap: bool, past: bool) -> (State, ::project::ClipId) {
    let f = fx();
    let (mut s, first) = with_audio_placement(&f);
    let track = s.project.tracks.get_mut(&f.audio_track).unwrap();
    let mut g = ::project::IdGenerator::new(1_690_000_000_000, 0x00AB_0000_0000_0000_0000);
    if overlap {
        let mut p = track.placements[&first].clone();
        p.start = Tick(p.start.get() + 10);
        track.placements.insert(PlacementId::generate(&mut g), p);
    }
    if past {
        let ClipContent::Audio { frames, .. } = &track.clips[&f.audio_clip].content else {
            panic!("audio")
        };
        let frames = frames.get();
        let p = Placement {
            clip: f.audio_clip.clone(),
            start: Tick(40 * 3840),
            span: Span::Frames {
                length: ::project::Frame::new(frames),
                offset: ::project::Frame::new(frames / 2),
            },
            fade_in: Tick::ZERO,
            fade_out: Tick::ZERO,
        };
        track.placements.insert(PlacementId::generate(&mut g), p);
    }
    s.project.validate().unwrap();
    (s, f.audio_clip)
}

fn delete_clip(clip: &::project::ClipId) -> Command {
    Command::Clip(clip::Command::Delete { clip: clip.clone() })
}

#[test]
fn the_deletion_of_an_audio_clip_is_undone_exactly_whatever_its_placements_hold() {
    for (overlap, past) in [(false, false), (true, false), (false, true), (true, true)] {
        let (s, clip) = audio_state(overlap, past);
        round_trips(&s, &delete_clip(&clip));
    }
}

#[test]
fn a_restore_of_an_audio_clip_sent_by_hand_keeps_every_check() {
    for (overlap, past, message) in [
        (true, false, "overlap"),
        (false, true, "ends inside the clip"),
    ] {
        let (s, clip) = audio_state(overlap, past);
        let (deleted, back) = after(s.clone(), &delete_clip(&clip));
        let mut sent = serde_json::to_value(&back).unwrap();
        assert!(sent.get("exact").is_none());
        let command: Command = serde_json::from_value(sent.clone()).unwrap();
        let err = check_refusal(&command, &deleted, &context()).unwrap();
        assert!(err.to_string().contains(message), "{err}");
        sent["exact"] = json!(true);
        let err = serde_json::from_value::<Command>(sent).unwrap_err();
        assert!(err.to_string().contains("unknown field `exact`"), "{err}");
    }
    let schema = serde_json::to_string(&schemars::schema_for!(clip::Command)).unwrap();
    assert!(!schema.contains("\"exact\""));
}

/// The MIDI fixture with `straight` empty and placed once (by `c`, 7680 to 11520), and another
/// placement that covers the end `c` has now.
fn midi_state() -> (State, arrangement_examples::ArFx) {
    let f = fx();
    let mut s = f.state.clone();
    let track = s.project.tracks.get_mut(&f.track).unwrap();
    if let ClipContent::Midi { looping, notes, .. } =
        &mut track.clips.get_mut(&f.straight).unwrap().content
    {
        *looping = None;
        notes.clear();
    }
    if let Some(Span::Ticks { offset, .. }) = track.placements.get_mut(&f.c).map(|p| &mut p.span) {
        *offset = Tick(0);
    }
    let other = PlacementId::generate(&mut ::project::IdGenerator::new(
        1_690_000_000_000,
        0x00AC_0000_0000_0000_0000,
    ));
    track.placements.insert(
        other,
        Placement {
            clip: f.looped.clone(),
            start: Tick(10_000),
            span: Span::Ticks {
                length: Tick(960),
                offset: Tick(0),
            },
            fade_in: Tick::ZERO,
            fade_out: Tick::ZERO,
        },
    );
    s.project.validate().unwrap();
    (s, f)
}

fn resize_end(placement: &PlacementId, to: i64) -> Command {
    a(arrangement::Command::Resize {
        placement: placement.clone(),
        edge: Edge::End,
        to: Tick(to),
        if_occupied: IfOccupied::Replace,
        clip_length: None,
        exact: false,
    })
}

#[test]
fn the_resize_of_an_empty_clip_is_undone_exactly_when_another_placement_covers_its_end() {
    let (s, f) = midi_state();
    for to in [9000, 8000, 7681] {
        round_trips(&s, &resize_end(&f.c, to));
    }
}

#[test]
fn a_resize_with_a_clip_length_sent_by_hand_keeps_its_checks() {
    let (s, f) = midi_state();
    let (shrunk, back) = after(s, &resize_end(&f.c, 9000));
    let mut sent = serde_json::to_value(&back).unwrap();
    assert!(sent.get("exact").is_none());
    let command: Command = serde_json::from_value(sent.clone()).unwrap();
    let err = check_refusal(&command, &shrunk, &context()).unwrap();
    assert!(err.to_string().contains("in the way"), "{err}");
    sent["exact"] = Value::Bool(true);
    let err = serde_json::from_value::<Command>(sent).unwrap_err();
    assert!(err.to_string().contains("unknown field `exact`"), "{err}");
    let schema = serde_json::to_string(&schemars::schema_for!(arrangement::Command)).unwrap();
    assert!(!schema.contains("\"exact\""));
}

#[test]
fn a_sound_track_keeps_the_plain_inverse_and_the_exact_one_keeps_the_other_checks() {
    // Nothing to write back that a call may not write: the inverse is the plain one (it is the
    // same after a round trip through JSON, which drops `exact`).
    let (s, clip) = audio_state(false, false);
    let (_, back) = after(s, &delete_clip(&clip));
    let sent: Command = serde_json::from_value(serde_json::to_value(&back).unwrap()).unwrap();
    assert_eq!(sent, back);
    // The exact one skips the overlap and the end of the clip, nothing else.
    let (s, clip) = audio_state(true, true);
    let (deleted, back) = after(s, &delete_clip(&clip));
    let Command::Clip(clip::Command::RestoreAudio {
        track,
        clip,
        snapshot,
        placements,
        exact,
    }) = back
    else {
        panic!("{back:?}")
    };
    assert!(exact);
    let with = |change: &dyn Fn(&mut Vec<clip::AudioPlacementSnapshot>)| {
        let mut placements = placements.clone();
        change(&mut placements);
        Command::Clip(clip::Command::RestoreAudio {
            track: track.clone(),
            clip: clip.clone(),
            snapshot: snapshot.clone(),
            placements,
            exact: true,
        })
    };
    assert!(check_refusal(&with(&|_| {}), &deleted, &context()).is_err());
    let frames = snapshot.frames;
    let err = check_refusal(&with(&|p| p[0].offset = frames), &deleted, &context()).unwrap();
    assert!(err.to_string().contains("offset"), "{err}");
    let err = check_refusal(
        &with(&|p| p[0].length = ::project::Frame::new(0)),
        &deleted,
        &context(),
    )
    .unwrap();
    assert_eq!(err.code(), "invalid");
    let err = check_refusal(
        &with(&|p| {
            let again = p[0].clone();
            p.push(again);
        }),
        &deleted,
        &context(),
    )
    .unwrap();
    assert!(err.to_string().contains("already in use"), "{err}");
}
