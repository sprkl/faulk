//! #1069: the undo of `clip.delete` (`clip.restore`), of `scene.delete` (`scene.restore`) and of
//! `record.*` (`record.restore`) gives back exactly a project that `project.open` accepts, at
//! the edge of every rule these restores check again: a name of the longest length, a clip as
//! long as the limit with a loop over all of it, notes on every bound, overlapping placements, a
//! placement that ends at the limit. Each is undone and redone twice, comparing the project.

use crate::clip_examples::{ClipFx, fx};
use crate::record_examples::{Rec, note, rec, take};
use ::project::limits::{MAX_NAME_CHARS, MAX_TICK};
use ::project::{ClipContent, IdGenerator, Note, Placement, PlacementId, Span, Tick, TickLoop};
use commands::record::{Command as R, RecordTarget};
use commands::testing::context;
use commands::{Command, CommandError, Context, State, clip, history, run, scene};
use std::collections::BTreeSet;

fn fresh() -> Context {
    let mut ctx = context();
    ctx.ids = IdGenerator::new(1_760_000_000_000, 0x00EF_2000_0000_0000_0000);
    ctx
}

fn step(s: &mut State, c: history::Command) -> Result<(), CommandError> {
    run(&Command::History(c), s, &mut fresh()).map(|_| ())
}

/// Runs `command`, then undoes and redoes it twice, comparing the whole project each time.
fn round_trip(name: &str, state: &State, command: &Command) {
    state
        .project
        .validate()
        .unwrap_or_else(|e| panic!("{name}: {e:?}"));
    let mut s = state.clone();
    s.history = State::new(s.project.clone()).history;
    let before = s.project.clone();
    run(command, &mut s, &mut fresh()).unwrap_or_else(|e| panic!("{name}: {e}"));
    let after = s.project.clone();
    assert_ne!(after, before, "{name}: the command changes the project");
    for _ in 0..2 {
        step(&mut s, history::Command::Undo {}).unwrap_or_else(|e| panic!("{name}: undo: {e}"));
        assert_eq!(s.project, before, "{name}: undo");
        step(&mut s, history::Command::Redo {}).unwrap_or_else(|e| panic!("{name}: redo: {e}"));
        assert_eq!(s.project, after, "{name}: redo");
    }
}

fn long_name() -> String {
    "\u{e9}".repeat(MAX_NAME_CHARS)
}

fn edges(length: i64) -> BTreeSet<Note> {
    let mut a = Note::new(Tick(0), 0, Tick(1), 1);
    a.cents = -50;
    a.chance = 0;
    a.repeat = 16;
    let mut b = Note::new(Tick(length - 1), 127, Tick(1), 127);
    b.cents = 50;
    let c = Note::new(Tick(0), 127, Tick(length), 64);
    BTreeSet::from([a, b, c])
}

/// The clip fixture with its two clips and its two scenes at the edge of the rules.
fn extreme(f: &ClipFx) -> State {
    let mut s = f.state.clone();
    for scene in [&f.scene_a, &f.scene_b] {
        s.project.scenes.get_mut(scene).unwrap().name = long_name();
    }
    let track = s.project.tracks.get_mut(&f.track).unwrap();
    let riff = track.clips.get_mut(&f.clip).unwrap();
    riff.name = long_name();
    riff.content = ClipContent::Midi {
        length: Tick(MAX_TICK),
        looping: Some(TickLoop {
            start: Tick(0),
            end: Tick(MAX_TICK),
        }),
        notes: edges(MAX_TICK),
    };
    let placed = track.clips.get_mut(&f.placed).unwrap();
    placed.name = long_name();
    placed.content = ClipContent::Midi {
        length: Tick(2),
        looping: Some(TickLoop {
            start: Tick(1),
            end: Tick(2),
        }),
        notes: edges(2),
    };
    // Placements of the long clip: the last tick of the arrangement, an offset on its last
    // tick, and two that overlap.
    let mut ids = IdGenerator::new(1_760_000_000_000, 0x00EF_3000_0000_0000_0000);
    for (start, length, offset) in [
        (MAX_TICK - 1, 1, MAX_TICK - 1),
        (0, 960, 0),
        (480, 960, 480),
    ] {
        track.placements.insert(
            PlacementId::generate(&mut ids),
            Placement {
                clip: f.clip.clone(),
                start: Tick(start),
                span: Span::Ticks {
                    length: Tick(length),
                    offset: Tick(offset),
                },
                fade_in: Tick::ZERO,
                fade_out: Tick::ZERO,
            },
        );
    }
    // The existing placement of the short clip starts on its last tick and overlaps another.
    let existing = track.placements.get_mut(&f.placement).unwrap();
    existing.span = Span::Ticks {
        length: Tick(7680),
        offset: Tick(1),
    };
    let overlap = PlacementId::generate(&mut ids);
    track.placements.insert(
        overlap,
        Placement {
            clip: f.placed.clone(),
            start: Tick(9000),
            span: Span::Ticks {
                length: Tick(480),
                offset: Tick(0),
            },
            fade_in: Tick::ZERO,
            fade_out: Tick::ZERO,
        },
    );
    s.project.validate().expect("the extreme project is valid");
    s
}

#[test]
fn undoing_a_clip_delete_is_exact_at_the_edge_of_the_rules() {
    let f = fx();
    let s = extreme(&f);
    for (name, id) in [("long clip", &f.clip), ("short clip", &f.placed)] {
        let delete = Command::Clip(clip::Command::Delete { clip: id.clone() });
        round_trip(&format!("clip.delete {name}"), &s, &delete);
    }
}

#[test]
fn undoing_a_scene_delete_is_exact_at_the_edge_of_the_rules() {
    let f = fx();
    let s = extreme(&f);
    for (name, id) in [("scene a", &f.scene_a), ("scene b", &f.scene_b)] {
        let delete = Command::Scene(scene::Command::Delete { scene: id.clone() });
        round_trip(&format!("scene.delete {name}"), &s, &delete);
    }
}

fn extreme_rec(r: &Rec) -> State {
    let mut s = r.state.clone();
    let track = s.project.tracks.get_mut(&r.track).unwrap();
    for id in [&r.grid_clip, &r.placed_clip] {
        track.clips.get_mut(id).unwrap().name = long_name();
    }
    let grid = track.clips.get_mut(&r.grid_clip).unwrap();
    grid.content = ClipContent::Midi {
        length: Tick(MAX_TICK),
        looping: Some(TickLoop {
            start: Tick(0),
            end: Tick(MAX_TICK),
        }),
        notes: edges(MAX_TICK),
    };
    s.project.validate().expect("the extreme project is valid");
    s
}

#[test]
fn undoing_a_record_command_is_exact_at_the_edge_of_the_rules() {
    let r = rec();
    let s = extreme_rec(&r);
    let commit = |target, notes| {
        Command::Record(R::CommitTake {
            replace: None,
            quantize_on_input: None,
            quantize_strength: None,
            take: None,
            target,
            shift_ms: 0.0,
            tracks: take(&r, notes, None),
        })
    };
    round_trip(
        "commit_take into the long grid clip",
        &s,
        &commit(
            RecordTarget::Scene {
                scene: r.scene.clone(),
            },
            vec![note(4800, 60, 240)],
        ),
    );
    round_trip(
        "commit_take into a new grid clip",
        &s,
        &commit(
            RecordTarget::Scene {
                scene: r.empty.clone(),
            },
            vec![note(4000, 60, 240)],
        ),
    );
    round_trip(
        "commit_take into the arrangement",
        &s,
        &commit(RecordTarget::Arrangement {}, vec![note(8000, 60, 240)]),
    );
    let restore = Command::Record(R::Restore {
        clips: vec![commands::record::ClipRestore {
            track: r.track.clone(),
            clip: r.grid_clip.clone(),
            state: None,
        }],
    });
    round_trip("record.restore removing the long clip", &s, &restore);
}
