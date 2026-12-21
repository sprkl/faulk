//! #996: a looped audio clip sent to the arrangement is one placement that plays its start
//! once, then its loop, to the end of the section (the grid's rule); `arrangement.resize`
//! lengthens such a placement round the loop, and still stops an unlooped one at its end.
//! #1021: a placement that ends on its clip's last tick ends on its last frame, and no longer keeps
//! the loop from being removed.

use crate::arrangement_examples::{ArFx, a, fx, with_audio_placement};
use crate::arrangement_grid::fresh_context;
use ::project::{ClipContent, Frame, FrameLoop, SampleRate, Span, Tick};
use commands::arrangement::{self, Edge};
use commands::{Command, Output, State, Undo, run};

const BAR: i64 = 3840;

/// The audio clip of the fixture (one second, 44 100 frames, 1920 ticks at 120 bpm) in the
/// free scene with a loop from 0.25 s to 0.75 s, and a 4-bar MIDI clip in the same scene.
fn looped_audio_scene() -> (State, ArFx) {
    let f = fx();
    let mut s = f.grid_state();
    let clip = s
        .project
        .tracks
        .get_mut(&f.audio_track)
        .unwrap()
        .clips
        .get_mut(&f.audio_clip)
        .unwrap();
    clip.slot = Some(f.scene_free.clone());
    set_loop(&mut s, &f);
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
        &mut fresh_context(),
    )
    .unwrap();
    (s, f)
}

fn set_loop(s: &mut State, f: &ArFx) {
    let ClipContent::Audio { looping, .. } = &mut s
        .project
        .tracks
        .get_mut(&f.audio_track)
        .unwrap()
        .clips
        .get_mut(&f.audio_clip)
        .unwrap()
        .content
    else {
        panic!("an audio clip")
    };
    *looping = Some(FrameLoop {
        start: Frame::new(11_025),
        end: Frame::new(33_075),
    });
}

/// The audio placements of the track as `(start, frames, offset)`, by start.
fn audio_placements(s: &State, f: &ArFx) -> Vec<(i64, u64, u64)> {
    let mut out: Vec<_> = s.project.tracks[&f.audio_track]
        .placements
        .values()
        .map(|p| match p.span {
            Span::Frames { length, offset } => (p.start.get(), length.get(), offset.get()),
            Span::Ticks { .. } => panic!("an audio placement is in frames"),
        })
        .collect();
    out.sort_unstable();
    out
}

/// The ticks `frames` frames of the audio clip take at the project's tempo.
fn ticks(s: &State, frames: u64) -> i64 {
    s.project
        .tempo()
        .frames_to_ticks(Frame::new(frames), SampleRate::HZ_44100)
        .get()
}

fn place_scene(
    s: &mut State,
    f: &ArFx,
    start: i64,
    linked: bool,
    length: Option<i64>,
) -> (Output, Undo<Command>) {
    let outcome = run(
        &a(arrangement::Command::PlaceScene {
            scene: f.scene_free.clone(),
            start: Tick(start),
            linked,
            if_occupied: arrangement::IfOccupied::Refuse,
            length: length.map(Tick),
        }),
        s,
        &mut fresh_context(),
    )
    .unwrap();
    (outcome.output, outcome.undo)
}

#[test]
fn a_looped_audio_clip_of_a_section_is_one_placement_that_plays_its_loop_to_the_end() {
    let (before, f) = looped_audio_scene();
    let start = 40 * BAR;
    for linked in [true, false] {
        let mut s = before.clone();
        let (output, undo) = place_scene(&mut s, &f, start, linked, None);
        s.project.validate().unwrap();
        let Output::Arrangement(arrangement::Output::PlaceScene {
            placements, length, ..
        }) = output
        else {
            panic!()
        };
        assert_eq!(length, Tick(4 * BAR));
        assert_eq!(placements.len(), 2, "one placement per clip, none repeated");
        // 4 bars at 120 bpm are 8 s: 352 800 frames at 44.1 kHz, from the clip's first frame
        // (a few more: the frames are counted by the ticks they round to).
        let [(at, frames, offset)] = audio_placements(&s, &f)[..] else {
            panic!("the intro once, then the loop, in one placement")
        };
        assert_eq!((at, offset), (start, 0));
        assert!((352_800..352_820).contains(&frames), "{frames}");
        assert_eq!(ticks(&s, frames), 4 * BAR);
        // One Undo takes the whole section back.
        let Undo::Inverse(inverse) = undo else {
            panic!("no inverse")
        };
        inverse.apply(&mut s, &mut fresh_context()).unwrap();
        assert_eq!(s.project, before.project);
    }
}

#[test]
fn a_section_shorter_than_the_intro_cuts_the_placement_and_a_long_one_counts_one_placement() {
    let (before, f) = looped_audio_scene();
    let mut s = before.clone();
    place_scene(&mut s, &f, 40 * BAR, true, Some(480));
    s.project.validate().unwrap();
    let [(_, frames, _)] = audio_placements(&s, &f)[..] else {
        panic!("one placement")
    };
    assert!((11_025..11_040).contains(&frames), "{frames}");
    assert_eq!(ticks(&s, frames), 480);
    // 4000 bars of a 1 s clip would pass the limit of placements if each repeat were one.
    let mut s = before;
    place_scene(&mut s, &f, 40 * BAR, true, Some(4_000 * BAR));
    s.project.validate().unwrap();
    assert_eq!(audio_placements(&s, &f).len(), 1);
}

#[test]
fn a_looped_audio_placement_is_lengthened_round_its_loop_and_an_unlooped_one_still_stops() {
    let f = fx();
    let (placed, id) = with_audio_placement(&f);
    let resize = |to: i64| {
        a(arrangement::Command::Resize {
            placement: id.clone(),
            edge: Edge::End,
            to: Tick(to),
            if_occupied: Default::default(),
            clip_length: None,
            exact: false,
        })
    };
    let at = |s: &State| audio_placements(s, &f)[0];
    // Without a loop, the end stops at the clip's last frame.
    let mut s = placed.clone();
    run(&resize(3840 + 10_000), &mut s, &mut fresh_context()).unwrap();
    assert_eq!(at(&s), (3840, 33_075, 11_025));
    // With a loop, the placement plays on round it.
    let mut s = placed;
    set_loop(&mut s, &f);
    let outcome = run(&resize(3840 + 10_000), &mut s, &mut fresh_context()).unwrap();
    s.project.validate().unwrap();
    let (start, length, offset) = at(&s);
    assert_eq!((start, offset), (3840, 11_025));
    assert!(length > 44_100, "past the clip's end: {length}");
    assert_eq!(ticks(&s, length), 10_000);
    // One Undo gives the placement back.
    let Undo::Inverse(inverse) = outcome.undo else {
        panic!("no inverse")
    };
    inverse.apply(&mut s, &mut fresh_context()).unwrap();
    assert_eq!(at(&s), (3840, 22_050, 11_025));
}

#[test]
fn the_loop_of_a_clip_whose_placement_plays_past_it_cannot_be_cleared() {
    let (mut s, f) = looped_audio_scene();
    place_scene(&mut s, &f, 40 * BAR, true, None);
    let clear = a_clip(commands::clip::Command::AudioSetLoop {
        clip: f.audio_clip.clone(),
        looping: None,
        placements: None,
    });
    let error = commands::testing::check_refusal(&clear, &s, &commands::testing::context())
        .expect("the loop is kept");
    assert_eq!(error.code(), "invalid");
    // Moving the loop is fine; and once the placement ends inside the clip, so is clearing it.
    run(
        &a_clip(commands::clip::Command::AudioSetLoop {
            clip: f.audio_clip.clone(),
            looping: Some(FrameLoop {
                start: Frame::new(1_000),
                end: Frame::new(2_000),
            }),
            placements: None,
        }),
        &mut s,
        &mut fresh_context(),
    )
    .unwrap();
    let id = s.project.tracks[&f.audio_track]
        .placements
        .keys()
        .next()
        .unwrap()
        .clone();
    run(
        &a(arrangement::Command::Resize {
            placement: id,
            edge: Edge::End,
            to: Tick(40 * BAR + 480),
            if_occupied: Default::default(),
            clip_length: None,
            exact: false,
        }),
        &mut s,
        &mut fresh_context(),
    )
    .unwrap();
    run(&clear, &mut s, &mut fresh_context()).unwrap();
    s.project.validate().unwrap();
}

fn a_clip(command: commands::clip::Command) -> Command {
    Command::Clip(command)
}

#[test]
fn a_split_of_the_looped_placement_resumes_round_the_loop_and_undoes() {
    let (mut s, f) = looped_audio_scene();
    let start = 40 * BAR;
    place_scene(&mut s, &f, start, true, None);
    let placed = s.clone();
    let id = s.project.tracks[&f.audio_track]
        .placements
        .keys()
        .next()
        .unwrap()
        .clone();
    // Two bars into the section: 4 s of the read, inside a later pass of the loop.
    let outcome = run(
        &a(arrangement::Command::Split {
            placement: id,
            at: Tick(start + 2 * BAR),
        }),
        &mut s,
        &mut fresh_context(),
    )
    .unwrap();
    s.project.validate().unwrap();
    let parts = audio_placements(&s, &f);
    let [(s0, l0, o0), (s1, l1, o1)] = parts[..] else {
        panic!("two parts: {parts:?}")
    };
    assert_eq!((s0, o0, s1), (start, 0, start + 2 * BAR));
    // The second part reads from where the first one stopped, round the loop.
    assert!((11_025..33_075).contains(&o1), "{o1}");
    assert!((352_800..352_830).contains(&(l0 + l1)), "{}", l0 + l1);
    let Undo::Inverse(inverse) = outcome.undo else {
        panic!("no inverse")
    };
    inverse.apply(&mut s, &mut fresh_context()).unwrap();
    assert_eq!(s.project, placed.project);
}

// --- #1021: the end of a placement on the clip's end ------------------------------------------------

/// The looped scene alone (no MIDI clip), its audio clip of `frames` frames at `bpm`.
fn alone(frames: u64, bpm: f64) -> (State, ArFx) {
    let f = fx();
    let mut s = f.grid_state();
    let tempo = &mut s.project.tempo[0];
    tempo.bpm = ::project::Tempo::try_from(bpm).unwrap();
    let track = s.project.tracks.get_mut(&f.audio_track).unwrap();
    let clip = track.clips.get_mut(&f.audio_clip).unwrap();
    clip.slot = Some(f.scene_free.clone());
    let ClipContent::Audio {
        media,
        frames: held,
        looping,
        ..
    } = &mut clip.content
    else {
        panic!("an audio clip")
    };
    media.frames = Frame::new(200_000);
    *held = Frame::new(frames);
    *looping = Some(FrameLoop {
        start: Frame::new(1_000),
        end: Frame::new(frames),
    });
    (s, f)
}

fn clear_loop(f: &ArFx) -> Command {
    a_clip(commands::clip::Command::AudioSetLoop {
        clip: f.audio_clip.clone(),
        looping: None,
        placements: None,
    })
}

fn inverse_of(undo: Undo<Command>) -> Command {
    let Undo::Inverse(inverse) = undo else {
        panic!("no inverse")
    };
    *inverse
}

fn new_id(n: u128) -> ::project::PlacementId {
    let mut ids = ::project::IdGenerator::new(1_800_000_000_000, n);
    ::project::PlacementId::generate(&mut ids)
}

/// A placement of the audio clip at `start` with `length` frames from `offset`, put in as is.
fn put(s: &mut State, f: &ArFx, start: i64, length: u64, offset: u64) -> ::project::PlacementId {
    let id = new_id(start as u128);
    s.project
        .tracks
        .get_mut(&f.audio_track)
        .unwrap()
        .placements
        .insert(
            id.clone(),
            ::project::Placement {
                clip: f.audio_clip.clone(),
                start: Tick(start),
                span: Span::Frames {
                    length: Frame::new(length),
                    offset: Frame::new(offset),
                },
                fade_in: Tick::ZERO,
                fade_out: Tick::ZERO,
            },
        );
    id
}

fn resize(id: &::project::PlacementId, to: i64) -> Command {
    a(arrangement::Command::Resize {
        placement: id.clone(),
        edge: Edge::End,
        to: Tick(to),
        if_occupied: Default::default(),
        clip_length: None,
        exact: false,
    })
}

#[test]
fn a_section_that_ends_with_the_looped_clip_is_the_clip_to_the_frame() {
    // On the tick grid and off it on both sides (22.97 frames per tick at 120 bpm), and at slow
    // and fast tempos. A clip that stops short of its last tick plays on round the loop to the
    // section's end, as in the grid (#996), still on that tick.
    for (frames, bpm, exact) in [
        (44_100, 120.0, true),
        (44_109, 120.0, true),
        (44_091, 120.0, false),
        (88_200, 60.0, true),
    ] {
        for linked in [true, false] {
            let (before, f) = alone(frames, bpm);
            let mut s = before.clone();
            let (_, undo) = place_scene(&mut s, &f, 40 * BAR, linked, None);
            s.project.validate().unwrap();
            let [(_, length, offset)] = audio_placements(&s, &f)[..] else {
                panic!("one placement")
            };
            assert_eq!(offset, 0);
            let end = ticks(&s, frames);
            assert_eq!(ticks(&s, length), end, "{frames} at {bpm}");
            assert_eq!(length == frames, exact, "{frames} at {bpm}: {length}");
            assert!(length >= frames, "{frames} at {bpm}: {length}");
            inverse_of(undo)
                .apply(&mut s, &mut fresh_context())
                .unwrap();
            assert_eq!(s.project, before.project);
        }
    }
    // The issue's case: exactly the clip, and its loop goes without a word.
    let (mut s, f) = alone(44_100, 120.0);
    place_scene(&mut s, &f, 40 * BAR, true, None);
    assert_eq!(audio_placements(&s, &f), [(40 * BAR, 44_100, 0)]);
    let placed = s.clone();
    let outcome = run(&clear_loop(&f), &mut s, &mut fresh_context()).unwrap();
    s.project.validate().unwrap();
    inverse_of(outcome.undo)
        .apply(&mut s, &mut fresh_context())
        .unwrap();
    assert_eq!(s.project, placed.project);
    // A section a tick longer or shorter keeps #996's rule.
    for length in [1_919, 1_921] {
        let (mut s, f) = alone(44_100, 120.0);
        place_scene(&mut s, &f, 40 * BAR, true, Some(length));
        let frames = audio_placements(&s, &f)[0].1;
        assert_ne!(frames, 44_100);
        assert_eq!(ticks(&s, frames), length);
    }
}

#[test]
fn a_section_and_a_resize_to_the_clip_end_leave_a_loop_that_can_be_removed_and_undone() {
    let lengths = [44_090, 44_091, 44_095, 44_100, 44_105, 44_109, 44_111];
    for (frames, resized) in lengths.into_iter().flat_map(|n| [(n, false), (n, true)]) {
        let (mut s, f) = alone(frames, 120.0);
        if resized {
            let id = put(&mut s, &f, 40 * BAR, 100_000, 0);
            let end = 40 * BAR + ticks(&s, frames);
            run(&resize(&id, end), &mut s, &mut fresh_context()).unwrap();
        } else {
            place_scene(&mut s, &f, 40 * BAR, true, None);
        }
        let placed = s.clone();
        let outcome = run(&clear_loop(&f), &mut s, &mut fresh_context()).unwrap();
        s.project.validate().unwrap();
        assert_eq!(
            audio_placements(&s, &f),
            [(40 * BAR, frames, 0)],
            "{frames}"
        );
        // Undo gives back the loop and the length, redo cuts again, undo again.
        let back = inverse_of(outcome.undo);
        let cleared = s.clone();
        let redo = back.apply(&mut s, &mut fresh_context()).unwrap();
        assert_eq!(s.project, placed.project, "{frames}");
        let again = inverse_of(redo.undo)
            .apply(&mut s, &mut fresh_context())
            .unwrap();
        assert_eq!(s.project, cleared.project, "{frames}");
        inverse_of(again.undo)
            .apply(&mut s, &mut fresh_context())
            .unwrap();
        assert_eq!(s.project, placed.project, "{frames}");
    }
}

#[test]
fn a_resize_to_the_clip_end_takes_the_clip_frames_from_either_side_with_an_offset_too() {
    for (from, offset) in [(20_000, 0), (90_000, 0), (10_000, 11_025), (90_000, 11_025)] {
        let (mut s, f) = alone(44_109, 120.0);
        let id = put(&mut s, &f, 0, from, offset);
        let left = 44_109 - offset;
        let to = ticks(&s, left);
        // A neighbour on that tick is not carved.
        let next = (from < 44_109).then(|| put(&mut s, &f, to, 1_000, 0));
        let before = s.clone();
        let outcome = run(&resize(&id, to), &mut s, &mut fresh_context()).unwrap();
        s.project.validate().unwrap();
        let placements = &s.project.tracks[&f.audio_track].placements;
        assert_eq!(
            placements[&id].span,
            Span::Frames {
                length: Frame::new(left),
                offset: Frame::new(offset)
            }
        );
        assert!(next.is_none_or(|next| placements[&next].start == Tick(to)));
        inverse_of(outcome.undo)
            .apply(&mut s, &mut fresh_context())
            .unwrap();
        assert_eq!(s.project, before.project);
    }
    // Without a loop the resize keeps its rule (the floor of the tick, #1021 is about loops).
    let (mut s, f) = alone(44_109, 120.0);
    let ClipContent::Audio { looping, .. } = &mut s
        .project
        .tracks
        .get_mut(&f.audio_track)
        .unwrap()
        .clips
        .get_mut(&f.audio_clip)
        .unwrap()
        .content
    else {
        panic!()
    };
    *looping = None;
    let id = put(&mut s, &f, 0, 20_000, 0);
    run(&resize(&id, 1_920), &mut s, &mut fresh_context()).unwrap();
    assert_eq!(audio_placements(&s, &f), [(0, 44_100, 0)]);
}

#[test]
fn clearing_a_loop_cuts_what_ends_on_the_clip_tick_and_refuses_what_ends_later() {
    let state = |lengths: &[u64]| {
        let (mut s, f) = alone(44_100, 120.0);
        for (i, length) in lengths.iter().enumerate() {
            put(&mut s, &f, i as i64 * 2 * BAR, *length, 0);
        }
        s.project.validate().unwrap();
        (s, f)
    };
    // One frame past, and the most that end on the clip's tick.
    let (before, f) = state(&[44_101, 44_111, 30_000]);
    let mut s = before.clone();
    let outcome = run(&clear_loop(&f), &mut s, &mut fresh_context()).unwrap();
    s.project.validate().unwrap();
    let lengths: Vec<u64> = audio_placements(&s, &f).iter().map(|p| p.1).collect();
    assert_eq!(lengths, [44_100, 44_100, 30_000]);
    assert!(
        outcome.events.iter().any(|e| matches!(e, commands::ProjectEvent::ArrangementChanged { track } if *track == f.audio_track))
    );
    inverse_of(outcome.undo)
        .apply(&mut s, &mut fresh_context())
        .unwrap();
    assert_eq!(s.project, before.project);
    // The first frame that ends a tick later, what a resize one tick past gives, and one of each:
    // refused, nothing changed.
    for lengths in [
        &[44_112][..],
        &[44_122],
        &[44_101, 44_112],
        &[44_112, 44_101],
    ] {
        let (s, f) = state(lengths);
        let error =
            commands::testing::check_refusal(&clear_loop(&f), &s, &commands::testing::context())
                .expect("a tick past stays refused");
        assert_eq!(error.code(), "invalid");
    }
    let (mut s, f) = state(&[44_100]);
    let id = s.project.tracks[&f.audio_track]
        .placements
        .keys()
        .next()
        .unwrap()
        .clone();
    run(&resize(&id, 1_921), &mut s, &mut fresh_context()).unwrap();
    assert_eq!(audio_placements(&s, &f)[0].1, 44_122);
    commands::testing::check_refusal(&clear_loop(&f), &s, &commands::testing::context())
        .expect("resized one tick past the clip");
    // A looped placement read from past the clip's last frames: nothing to keep of it, refused.
    let (mut s, f) = alone(44_100, 120.0);
    put(&mut s, &f, 0, 44_100, 44_099);
    commands::testing::check_refusal(&clear_loop(&f), &s, &commands::testing::context())
        .expect("many ticks past");
}

#[test]
fn setting_a_loop_cuts_nothing_and_its_undo_never_cuts_either() {
    // An older file: no loop, a placement a few frames past the clip.
    let (mut s, f) = alone(44_100, 120.0);
    put(&mut s, &f, 0, 44_105, 0);
    let set = |looping| {
        a_clip(commands::clip::Command::AudioSetLoop {
            clip: f.audio_clip.clone(),
            looping,
            placements: None,
        })
    };
    let looped = Some(FrameLoop {
        start: Frame::new(0),
        end: Frame::new(1_000),
    });
    run(&set(looped), &mut s, &mut fresh_context()).unwrap();
    assert_eq!(audio_placements(&s, &f), [(0, 44_105, 0)]);
    let ClipContent::Audio { looping, .. } = &mut s
        .project
        .tracks
        .get_mut(&f.audio_track)
        .unwrap()
        .clips
        .get_mut(&f.audio_clip)
        .unwrap()
        .content
    else {
        panic!()
    };
    *looping = None;
    let outcome = run(&set(looped), &mut s, &mut fresh_context()).unwrap();
    let held = s.clone();
    // The undo is refused, as before #1021 (it would leave a placement past an unlooped clip): it
    // does not cut the placement on its own.
    assert!(
        inverse_of(outcome.undo)
            .apply(&mut s, &mut fresh_context())
            .is_err()
    );
    assert_eq!(s.project, held.project);
    // Clearing no loop changes nothing, as before.
    let (mut s, f) = alone(44_100, 120.0);
    let ClipContent::Audio { looping, .. } = &mut s
        .project
        .tracks
        .get_mut(&f.audio_track)
        .unwrap()
        .clips
        .get_mut(&f.audio_clip)
        .unwrap()
        .content
    else {
        panic!()
    };
    *looping = None;
    put(&mut s, &f, 0, 44_105, 0);
    let before = s.clone();
    run(&clear_loop(&f), &mut s, &mut fresh_context()).unwrap();
    assert_eq!(s.project, before.project);
}

#[test]
fn the_lengths_of_an_undo_are_checked() {
    let (mut s, f) = alone(44_100, 120.0);
    let id = put(&mut s, &f, 0, 44_100, 0);
    let next = put(&mut s, &f, 1_920, 1_000, 0);
    let with = |looping: Option<FrameLoop>, list: &[(&::project::PlacementId, u64)]| {
        a_clip(commands::clip::Command::AudioSetLoop {
            clip: f.audio_clip.clone(),
            looping,
            placements: Some(
                list.iter()
                    .map(|(id, length)| commands::clip::PlacementFrames {
                        placement: (*id).clone(),
                        length: Frame::new(*length),
                    })
                    .collect(),
            ),
        })
    };
    let looped = Some(FrameLoop {
        start: Frame::new(0),
        end: Frame::new(1_000),
    });
    let unknown = new_id(7);
    for bad in [
        with(looped, &[(&unknown, 10)]),
        with(looped, &[(&id, 10), (&id, 20)]),
        with(looped, &[(&id, 0)]),
        // Over the neighbour.
        with(looped, &[(&id, 60_000)]),
        // Past the clip without a loop.
        with(None, &[(&next, 44_200)]),
    ] {
        commands::testing::check_refusal(&bad, &s, &commands::testing::context()).expect("refused");
    }
}

#[test]
fn a_section_that_is_the_whole_clip_follows_its_range_like_any_whole_placement() {
    let (mut s, f) = alone(44_100, 120.0);
    place_scene(&mut s, &f, 40 * BAR, true, None);
    // The loop well inside, so that the clip can be shortened too.
    run(
        &a_clip(commands::clip::Command::AudioSetLoop {
            clip: f.audio_clip.clone(),
            looping: Some(FrameLoop {
                start: Frame::new(1_000),
                end: Frame::new(2_000),
            }),
            placements: None,
        }),
        &mut s,
        &mut fresh_context(),
    )
    .unwrap();
    let before = s.clone();
    for frames in [88_200, 22_050] {
        let mut s = before.clone();
        let outcome = run(
            &a_clip(commands::clip::Command::AudioSetRange {
                clip: f.audio_clip.clone(),
                start: Frame::new(0),
                frames: Frame::new(frames),
                placements: None,
            }),
            &mut s,
            &mut fresh_context(),
        )
        .unwrap();
        assert_eq!(audio_placements(&s, &f), [(40 * BAR, frames, 0)]);
        inverse_of(outcome.undo)
            .apply(&mut s, &mut fresh_context())
            .unwrap();
        assert_eq!(s.project, before.project);
    }
}
