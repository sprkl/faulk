//! #987: sending a scene to the arrangement places a section: every clip extended to one
//! common length (the longest clip's, or a requested one), one history entry.

use crate::arrangement_examples::{a, fx};
use crate::arrangement_grid::{fresh_context, spans};
use ::project::{SceneId, Tick, TrackId};
use commands::arrangement;
use commands::testing::{check_refusal, context};
use commands::{Command, Output, State, Undo, run};

const BAR: i64 = 3840;

/// A state where scene A holds three MIDI clips of 1, 4 and 8 bars on three tracks.
fn rondo() -> (State, Vec<TrackId>, SceneId) {
    let f = fx();
    let mut s = f.grid_state();
    let mut ctx = fresh_context();
    let mut tracks = vec![f.track.clone()];
    for bars in [4, 8] {
        let Output::Track(commands::track::Output::Create { track, .. }) = run(
            &Command::Track(commands::track::Command::Create {
                kind: ::project::TrackKind::Midi,
                instrument: None,
                name: None,
                color: None,
            }),
            &mut s,
            &mut ctx,
        )
        .unwrap()
        .output
        else {
            panic!()
        };
        run(
            &Command::Clip(commands::clip::Command::Create {
                track: track.clone(),
                at: commands::clip::ClipTarget::Slot {
                    scene: f.scene_a.clone(),
                },
                length: Some(Tick(bars * BAR)),
                name: None,
            }),
            &mut s,
            &mut ctx,
        )
        .unwrap();
        tracks.push(track);
    }
    (s, tracks, f.scene_a)
}

fn send(scene: &SceneId, start: i64, linked: bool, length: Option<i64>) -> arrangement::Command {
    arrangement::Command::PlaceScene {
        scene: scene.clone(),
        start: Tick(start),
        linked,
        if_occupied: arrangement::IfOccupied::Refuse,
        length: length.map(Tick),
    }
}

#[test]
fn a_scene_of_one_four_and_eight_bars_is_placed_as_a_section_of_the_longest_clip() {
    let (before, tracks, scene) = rondo();
    for linked in [false, true] {
        let mut s = before.clone();
        let mut ctx = fresh_context();
        let outcome = run(&a(send(&scene, 16 * BAR, linked, None)), &mut s, &mut ctx).unwrap();
        s.project.validate().unwrap();
        let Output::Arrangement(arrangement::Output::PlaceScene {
            placements,
            clips,
            length,
            ..
        }) = outcome.output.clone()
        else {
            panic!()
        };
        assert_eq!(length, Tick(8 * BAR), "the longest clip");
        assert_eq!(placements.len(), 3, "one placement per clip");
        assert_eq!(clips.len(), if linked { 0 } else { 3 });
        for track in &tracks {
            let placed: Vec<_> = spans(&s, track)
                .into_iter()
                .filter(|p| p.0 == 16 * BAR)
                .collect();
            assert_eq!(placed, vec![(16 * BAR, 8 * BAR, 0)], "{track:?}");
        }
        // One Undo takes the whole section back.
        let Undo::Inverse(inverse) = outcome.undo else {
            panic!("no inverse")
        };
        inverse.apply(&mut s, &mut ctx).unwrap();
        assert_eq!(s.project, before.project);
    }
}

#[test]
fn a_requested_length_cuts_the_longer_clips_and_extends_the_shorter_ones() {
    let (before, tracks, scene) = rondo();
    // 11 bars and a bit: not a multiple of the 4-bar clip nor of the 8-bar one.
    for want in [2 * BAR, 11 * BAR + 100] {
        let mut s = before.clone();
        let mut ctx = fresh_context();
        let outcome = run(
            &a(send(&scene, 16 * BAR, true, Some(want))),
            &mut s,
            &mut ctx,
        )
        .unwrap();
        let Output::Arrangement(arrangement::Output::PlaceScene { length, .. }) = outcome.output
        else {
            panic!()
        };
        assert_eq!(length, Tick(want));
        for track in &tracks {
            let at = spans(&s, track)
                .into_iter()
                .find(|p| p.0 == 16 * BAR)
                .unwrap();
            assert_eq!((at.1, at.2), (want, 0), "{track:?}");
        }
    }
}

#[test]
fn a_section_refuses_a_bad_length_and_what_leaves_the_timeline_or_lands_on_a_clip() {
    let (s, _, scene) = rondo();
    for length in [0, -5, 1 << 41] {
        check_refusal(
            &a(send(&scene, 16 * BAR, false, Some(length))),
            &s,
            &context(),
        )
        .unwrap();
    }
    // The first track already holds a clip at tick 1000: the refusal changes nothing.
    check_refusal(&a(send(&scene, 1000, false, None)), &s, &context()).unwrap();
}

#[test]
fn an_audio_clip_of_a_section_is_placed_again_and_the_last_one_stops_at_the_end() {
    let f = fx();
    let mut s = f.grid_state();
    s.project
        .tracks
        .get_mut(&f.audio_track)
        .unwrap()
        .clips
        .get_mut(&f.audio_clip)
        .unwrap()
        .slot = Some(f.scene_free.clone());
    let mut ctx = fresh_context();
    // A MIDI clip of 4 bars in the same scene sets the common length.
    run(
        &Command::Clip(commands::clip::Command::Create {
            track: f.track.clone(),
            at: commands::clip::ClipTarget::Slot {
                scene: f.scene_free.clone(),
            },
            length: Some(Tick(4 * BAR)),
            name: None,
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let start = 40 * BAR;
    let outcome = run(
        &a(arrangement::Command::PlaceScene {
            scene: f.scene_free.clone(),
            start: Tick(start),
            linked: true,
            if_occupied: Default::default(),
            length: None,
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    s.project.validate().unwrap();
    let Output::Arrangement(arrangement::Output::PlaceScene {
        placements, length, ..
    }) = outcome.output
    else {
        panic!()
    };
    assert_eq!(length, Tick(4 * BAR));
    let track = &s.project.tracks[&f.audio_track];
    let mut audio: Vec<_> = placements
        .iter()
        .filter_map(|id| track.placements.get(id))
        .collect();
    audio.sort_by_key(|p| p.start.get());
    assert!(audio.len() >= 2, "the audio clip plays again");
    assert_eq!(audio[0].start.get(), start);
    assert!(audio.iter().all(|p| p.clip == f.audio_clip));
    let end = start + length.get();
    let step = audio[1].start.get() - audio[0].start.get();
    // End to end: every piece but the last is a whole clip, the last is cut at the end.
    for pair in audio.windows(2).take(audio.len() - 2) {
        assert_eq!(pair[1].start.get() - pair[0].start.get(), step);
    }
    let last = audio.last().unwrap();
    assert!(last.start.get() < end && last.start.get() + step >= end);
    let frames = |p: &&::project::Placement| match p.span {
        ::project::Span::Frames { length, .. } => length.get(),
        ::project::Span::Ticks { .. } => panic!("an audio placement is in frames"),
    };
    assert!(frames(last) <= frames(&audio[0]));
    // A section shorter than the clip carves nothing past its own end: a clip placed there stays.
    let mut other = f.grid_state();
    other
        .project
        .tracks
        .get_mut(&f.audio_track)
        .unwrap()
        .clips
        .get_mut(&f.audio_clip)
        .unwrap()
        .slot = Some(f.scene_free.clone());
    let mut ctx = fresh_context();
    run(
        &a(arrangement::Command::PlaceScene {
            scene: f.scene_free.clone(),
            start: Tick(start),
            linked: false,
            if_occupied: arrangement::IfOccupied::Refuse,
            length: Some(Tick(BAR)),
        }),
        &mut other,
        &mut ctx,
    )
    .expect("a free place is not refused by a clip longer than the section");
    other.project.validate().unwrap();
}

#[test]
fn a_section_shorter_than_its_clips_carves_nothing_past_its_own_end() {
    let (mut s, tracks, scene) = rondo();
    let mut ctx = fresh_context();
    // Something already plays at bar 20, past a section of two bars from bar 17.
    run(
        &a(send(&scene, 19 * BAR, true, Some(BAR))),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    run(
        &a(send(&scene, 16 * BAR, true, Some(2 * BAR))),
        &mut s,
        &mut ctx,
    )
    .expect("the place is free: the 8-bar clip is cut at the section's end");
    for track in &tracks {
        let all = spans(&s, track);
        assert!(all.contains(&(16 * BAR, 2 * BAR, 0)), "{all:?}");
        assert!(all.contains(&(19 * BAR, BAR, 0)), "{all:?}");
    }
}
