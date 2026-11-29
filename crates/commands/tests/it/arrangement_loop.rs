//! #996: a looped audio clip sent to the arrangement is one placement that plays its start
//! once, then its loop, to the end of the section (the grid's rule); `arrangement.resize`
//! lengthens such a placement round the loop, and still stops an unlooped one at its end.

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
