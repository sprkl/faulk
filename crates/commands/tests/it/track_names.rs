//! #1100: a new track and a new clip carry a name that says what they are, written in the
//! model by the command (an agent gets it too), and a name that exists is never changed.

use ::project::{ClipId, TrackId, TrackKind};
use commands::Context;
use commands::testing::{context, state};
use commands::{Command, Output, State, clip, run, track};

fn create(
    state: &mut State,
    c: &mut Context,
    kind: TrackKind,
    instrument: Option<&str>,
    name: Option<&str>,
) -> TrackId {
    let command = Command::Track(track::Command::Create {
        kind,
        instrument: instrument.map(Into::into),
        name: name.map(Into::into),
        color: None,
    });
    let out = run(&command, state, c).unwrap();
    let Output::Track(track::Output::Create { track, .. }) = out.output else {
        panic!("{:?}", out.output)
    };
    track
}

fn name_of(state: &State, id: &TrackId) -> String {
    state.project.tracks[id].name.clone()
}

fn new_clip(
    state: &mut State,
    c: &mut Context,
    track: &TrackId,
    start: i64,
    name: Option<&str>,
) -> ClipId {
    let command = Command::Clip(clip::Command::Create {
        track: track.clone(),
        at: clip::ClipTarget::Arrangement {
            start: ::project::Tick(start),
        },
        length: None,
        name: name.map(Into::into),
    });
    let out = run(&command, state, c).unwrap();
    let Output::Clip(clip::Output::Create { clip, .. }) = out.output else {
        panic!("{:?}", out.output)
    };
    clip
}

#[test]
fn a_new_midi_track_takes_the_name_of_its_instrument_numbered_when_taken() {
    let mut s = state();
    let mut c = context();
    let drums = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    assert_eq!(name_of(&s, &drums), "Drums");
    let again = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    assert_eq!(name_of(&s, &again), "Drums 2");
    let third = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    assert_eq!(name_of(&s, &third), "Drums 3");
    // The default instrument is named by its descriptor too.
    let osc = create(&mut s, &mut c, TrackKind::Midi, None, None);
    assert_eq!(
        name_of(&s, &osc),
        engine::devices::osc_synth::DESCRIPTOR.name
    );
    s.project.validate().unwrap();
}

#[test]
fn a_renamed_track_frees_its_name() {
    let mut s = state();
    let mut c = context();
    let a = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    let b = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    assert_eq!(name_of(&s, &b), "Drums 2");
    run(
        &Command::Track(track::Command::Rename {
            track: a,
            name: "Kit".into(),
        }),
        &mut s,
        &mut c,
    )
    .unwrap();
    let c = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    assert_eq!(name_of(&s, &c), "Drums");
}

#[test]
fn an_audio_track_is_called_audio_n() {
    let mut s = state();
    let mut c = context();
    let a = create(&mut s, &mut c, TrackKind::Audio, None, None);
    let b = create(&mut s, &mut c, TrackKind::Audio, None, None);
    assert_eq!(name_of(&s, &a), "Audio 1");
    assert_eq!(name_of(&s, &b), "Audio 2");
}

#[test]
fn a_name_given_is_kept_and_a_blank_one_means_the_default() {
    let mut s = state();
    let mut c = context();
    let given = create(
        &mut s,
        &mut c,
        TrackKind::Midi,
        Some("faulk.drums"),
        Some("  Kit "),
    );
    assert_eq!(name_of(&s, &given), "Kit");
    let blank = create(
        &mut s,
        &mut c,
        TrackKind::Midi,
        Some("faulk.drums"),
        Some("   "),
    );
    assert_eq!(name_of(&s, &blank), "Drums");
    // A given name is never numbered: two tracks may share it.
    let twin = create(
        &mut s,
        &mut c,
        TrackKind::Midi,
        Some("faulk.drums"),
        Some("Kit"),
    );
    assert_eq!(name_of(&s, &twin), "Kit");
}

#[test]
fn the_name_is_undone_with_the_track_and_redone_the_same() {
    let mut s = state();
    let mut c = context();
    let before = s.project.clone();
    let id = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    run(
        &Command::History(commands::history::Command::Undo {}),
        &mut s,
        &mut c,
    )
    .unwrap();
    assert_eq!(s.project, before);
    run(
        &Command::History(commands::history::Command::Redo {}),
        &mut s,
        &mut c,
    )
    .unwrap();
    assert_eq!(s.project.tracks[&id].name, "Drums");
}

#[test]
fn a_new_clip_is_called_after_its_track() {
    let mut s = state();
    let mut c = context();
    let drums = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    let a = new_clip(&mut s, &mut c, &drums, 0, None);
    let b = new_clip(&mut s, &mut c, &drums, 3840, None);
    let clips = &s.project.tracks[&drums].clips;
    assert_eq!(clips[&a].name, "Drums 1");
    assert_eq!(clips[&b].name, "Drums 2");
}

#[test]
fn a_copied_clip_never_takes_the_name_of_a_clip_the_user_chose() {
    let mut s = state();
    let mut c = context();
    let drums = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    new_clip(&mut s, &mut c, &drums, 0, None);
    new_clip(&mut s, &mut c, &drums, 3840, Some("Kit 1"));
    let out = run(
        &Command::Track(track::Command::Duplicate {
            track: drums.clone(),
            name: Some("Kit".into()),
        }),
        &mut s,
        &mut c,
    )
    .unwrap();
    let Output::Track(track::Output::Duplicate { track: copy }) = out.output else {
        panic!()
    };
    let mut names: Vec<&str> = s.project.tracks[&copy]
        .clips
        .values()
        .map(|c| c.name.as_str())
        .collect();
    names.sort();
    // "Drums 1" would have become "Kit 1": it keeps its name rather than twin the user's.
    assert_eq!(names, ["Drums 1", "Kit 1"]);
}

#[test]
fn the_clips_of_a_duplicated_track_take_the_name_of_the_copy() {
    let mut s = state();
    let mut c = context();
    let drums = create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    new_clip(&mut s, &mut c, &drums, 0, None);
    new_clip(&mut s, &mut c, &drums, 3840, Some("Chorus"));
    let out = run(
        &Command::Track(track::Command::Duplicate {
            track: drums.clone(),
            name: Some("Drums 2".into()),
        }),
        &mut s,
        &mut c,
    )
    .unwrap();
    let Output::Track(track::Output::Duplicate { track: copy }) = out.output else {
        panic!()
    };
    let names = |s: &State, id: &TrackId| {
        let mut v: Vec<String> = s.project.tracks[id]
            .clips
            .values()
            .map(|c| c.name.clone())
            .collect();
        v.sort();
        v
    };
    // The default name follows the copy; a name the user chose stays.
    assert_eq!(names(&s, &copy), ["Chorus", "Drums 2 1"]);
    // The source is untouched.
    assert_eq!(names(&s, &drums), ["Chorus", "Drums 1"]);
    // A new clip on the copy goes on counting after the copied ones.
    let next = new_clip(&mut s, &mut c, &copy, 7680, None);
    assert_eq!(s.project.tracks[&copy].clips[&next].name, "Drums 2 2");
    s.project.validate().unwrap();
}

#[test]
fn a_track_saved_without_a_name_stays_unnamed() {
    // A project saved before this change holds empty names; they stay empty (the page shows
    // its own fallback).
    let mut s = state();
    let mut c = context();
    let id = create(
        &mut s,
        &mut c,
        TrackKind::Midi,
        Some("faulk.drums"),
        Some("x"),
    );
    s.project.tracks.get_mut(&id).unwrap().name.clear();
    let before = s.project.clone();
    create(&mut s, &mut c, TrackKind::Midi, Some("faulk.drums"), None);
    assert_eq!(s.project.tracks[&id], before.tracks[&id]);
    assert_eq!(name_of(&s, &id), "");
}
