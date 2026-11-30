//! `arrangement.marker.*` (#473): the section markers. Every command's refusals leave the state intact,
//! a default name counts up, and inserting or deleting time moves the markers with the time
//! (undo puts them back).

use crate::marker_examples;
use ::project::{MarkerId, Rgb, Tick};
use commands::testing::{check, check_refusal, context};
use commands::{Command, CommandError, Output, arrangement, history, run};
use marker_examples::{CHORUS_COLOR, examples, fx, m};

#[test]
fn every_example_meets_the_contract() {
    for (command, state) in examples() {
        check(&command, &state, &context()).unwrap();
    }
}

fn code(err: CommandError) -> &'static str {
    err.code()
}

#[test]
fn refusals_leave_everything_as_it_was() {
    let f = fx();
    let ghost = MarkerId::parse("01HF0000000000000000000M99").unwrap();
    let cases: Vec<(Command, &str)> = vec![
        (
            m(arrangement::Command::AddMarker {
                tick: Tick(-1),
                name: None,
                color: None,
            }),
            "invalid",
        ),
        (
            m(arrangement::Command::AddMarker {
                tick: Tick((1 << 40) + 1),
                name: None,
                color: None,
            }),
            "invalid",
        ),
        (
            m(arrangement::Command::AddMarker {
                tick: Tick(0),
                name: Some("x".repeat(201)),
                color: None,
            }),
            "invalid",
        ),
        (
            m(arrangement::Command::RenameMarker {
                marker: f.verse.clone(),
                name: "   ".into(),
            }),
            "invalid",
        ),
        (
            m(arrangement::Command::RenameMarker {
                marker: ghost.clone(),
                name: "A".into(),
            }),
            "not_found",
        ),
        (
            m(arrangement::Command::MoveMarker {
                marker: ghost.clone(),
                tick: Tick(0),
            }),
            "not_found",
        ),
        (
            m(arrangement::Command::MoveMarker {
                marker: f.verse.clone(),
                tick: Tick(-5),
            }),
            "invalid",
        ),
        (
            m(arrangement::Command::DeleteMarker { marker: ghost }),
            "not_found",
        ),
        // A restore over an identifier in use.
        (
            m(arrangement::Command::RestoreMarker {
                marker: f.verse.clone(),
                tick: Tick(0),
                name: "Verse".into(),
                color: None,
            }),
            "invalid",
        ),
    ];
    for (command, expected) in cases {
        let err = check_refusal(&command, &f.state, &context()).unwrap();
        assert_eq!(code(err), expected, "{command:?}");
    }
}

#[test]
fn the_markers_are_capped() {
    let f = fx();
    let mut s = f.state.clone();
    let mut ctx = context();
    for i in s.project.markers.len()..::project::limits::MAX_MARKERS {
        run(
            &m(arrangement::Command::AddMarker {
                tick: Tick(i as i64),
                name: Some(format!("M{i}")),
                color: None,
            }),
            &mut s,
            &mut ctx,
        )
        .unwrap();
    }
    let err = check_refusal(
        &m(arrangement::Command::AddMarker {
            tick: Tick(0),
            name: None,
            color: None,
        }),
        &s,
        &context(),
    )
    .unwrap();
    assert_eq!(err.code(), "limit");
}

#[test]
fn a_default_name_takes_the_first_free_number() {
    let f = fx();
    let mut s = f.state.clone();
    let mut ctx = context();
    let mut add = |s: &mut commands::State| {
        let out = run(
            &m(arrangement::Command::AddMarker {
                tick: Tick(0),
                name: Some("  ".into()),
                color: None,
            }),
            s,
            &mut ctx,
        )
        .unwrap();
        let Output::Arrangement(arrangement::Output::AddMarker { marker }) = out.output else {
            panic!()
        };
        s.project.markers[&marker].name.clone()
    };
    assert_eq!(add(&mut s), "Section 1");
    assert_eq!(add(&mut s), "Section 2");
    // Two markers on one tick are allowed.
    assert_eq!(
        s.project
            .markers
            .values()
            .filter(|m| m.tick == Tick(0))
            .count(),
        3
    );
    s.project.validate().unwrap();
}

#[test]
fn time_edits_move_the_markers_and_undo_puts_them_back() {
    let f = fx();
    let mut s = f.state.clone();
    let mut ctx = context();
    let before = s.project.markers.clone();
    // Two bars inserted at bar 5: the chorus (bar 9) moves two bars on, the verse stays.
    run(
        &Command::Arrangement(arrangement::Command::InsertTime {
            at: Tick(3840 * 4),
            length: Tick(3840 * 2),
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.markers[&f.verse].tick, Tick(0));
    assert_eq!(s.project.markers[&f.chorus].tick, Tick(3840 * 10));
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.markers, before);
    // Bars 7 to 10 deleted: the chorus, inside, goes to the cut's start.
    run(
        &Command::Arrangement(arrangement::Command::DeleteTime {
            from: Tick(3840 * 6),
            to: Tick(3840 * 10),
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.markers[&f.chorus].tick, Tick(3840 * 6));
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.markers, before);
    run(
        &Command::History(history::Command::Redo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.markers[&f.chorus].tick, Tick(3840 * 6));
    s.project.validate().unwrap();
}

#[test]
fn the_list_answers_in_timeline_order() {
    let f = fx();
    let mut s = f.state.clone();
    let out = run(
        &m(arrangement::Command::ListMarkers {}),
        &mut s,
        &mut context(),
    )
    .unwrap();
    let Output::Arrangement(arrangement::Output::ListMarkers { markers }) = out.output else {
        panic!()
    };
    let names: Vec<_> = markers.iter().map(|m| (m.name.as_str(), m.tick)).collect();
    assert_eq!(names, [("Verse", Tick(0)), ("Chorus", Tick(3840 * 8))]);
    assert_eq!(markers[0].marker, f.verse);
    // The colours: none for the verse, the fixture's for the chorus.
    assert_eq!(markers[0].color, None);
    assert_eq!(markers[1].color, Some(CHORUS_COLOR));
}

fn undo(s: &mut commands::State, ctx: &mut commands::Context) {
    run(&Command::History(history::Command::Undo {}), s, ctx).unwrap();
}

fn redo(s: &mut commands::State, ctx: &mut commands::Context) {
    run(&Command::History(history::Command::Redo {}), s, ctx).unwrap();
}

#[test]
fn set_color_sets_clears_and_undoes_exactly() {
    let f = fx();
    let mut s = f.state.clone();
    let mut ctx = context();
    let pink = Rgb::new(0xf0, 0x80, 0x98);
    let out = run(
        &m(arrangement::Command::SetMarkerColor {
            marker: f.verse.clone(),
            color: Some(pink),
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(
        out.output,
        Output::Arrangement(arrangement::Output::SetMarkerColor { previous: None })
    );
    assert_eq!(s.project.markers[&f.verse].color, Some(pink));
    // The name and the tick are untouched, and the other marker too.
    assert_eq!(s.project.markers[&f.verse].name, "Verse");
    assert_eq!(s.project.markers[&f.chorus].color, Some(CHORUS_COLOR));
    undo(&mut s, &mut ctx);
    assert_eq!(s.project.markers, f.state.project.markers);
    redo(&mut s, &mut ctx);
    assert_eq!(s.project.markers[&f.verse].color, Some(pink));
    // `null` clears it, and the undo brings the previous colour back.
    run(
        &m(arrangement::Command::SetMarkerColor {
            marker: f.chorus.clone(),
            color: None,
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.markers[&f.chorus].color, None);
    undo(&mut s, &mut ctx);
    assert_eq!(s.project.markers[&f.chorus].color, Some(CHORUS_COLOR));
    s.project.validate().unwrap();
}

#[test]
fn set_color_to_the_same_colour_is_no_history_entry_and_a_ghost_is_refused() {
    let f = fx();
    let mut s = f.state.clone();
    let mut ctx = context();
    let depth = s.history.undo.len();
    for (marker, color) in [(&f.chorus, Some(CHORUS_COLOR)), (&f.verse, None)] {
        let out = run(
            &m(arrangement::Command::SetMarkerColor {
                marker: marker.clone(),
                color,
            }),
            &mut s,
            &mut ctx,
        )
        .unwrap();
        assert!(out.events.is_empty(), "{:?}", out.events);
    }
    assert_eq!(s.history.undo.len(), depth);
    let ghost = MarkerId::parse("01HF0000000000000000000M99").unwrap();
    let err = check_refusal(
        &m(arrangement::Command::SetMarkerColor {
            marker: ghost,
            color: None,
        }),
        &f.state,
        &context(),
    )
    .unwrap();
    assert_eq!(err.code(), "not_found");
}

#[test]
fn a_colour_is_a_required_field_and_a_bad_one_is_refused_at_the_door() {
    let ok = r##"{"type":"arrangement.marker.set_color","marker":"01HF0000000000000000000M01","color":"#4ac495"}"##;
    assert!(serde_json::from_str::<Command>(ok).is_ok());
    let null = ok.replace("\"#4ac495\"", "null");
    assert!(serde_json::from_str::<Command>(&null).is_ok());
    let missing =
        r#"{"type":"arrangement.marker.set_color","marker":"01HF0000000000000000000M01"}"#;
    assert!(serde_json::from_str::<Command>(missing).is_err());
    for bad in ["red", "#12345", "#gggggg", "4ac495", ""] {
        let text = ok.replace("#4ac495", bad);
        assert!(serde_json::from_str::<Command>(&text).is_err(), "{bad:?}");
    }
    // `add` and `restore` take it too, and left out it is none.
    let add = r##"{"type":"arrangement.marker.add","tick":0,"color":"#4ac495"}"##;
    let Ok(Command::Arrangement(arrangement::Command::AddMarker { color, .. })) =
        serde_json::from_str::<Command>(add)
    else {
        panic!("{add}")
    };
    assert_eq!(color, Some(CHORUS_COLOR));
    let plain = r#"{"type":"arrangement.marker.restore","marker":"01HF0000000000000000000M05","tick":0,"name":"A"}"#;
    let Ok(Command::Arrangement(arrangement::Command::RestoreMarker { color, .. })) =
        serde_json::from_str::<Command>(plain)
    else {
        panic!("{plain}")
    };
    assert_eq!(color, None);
}

#[test]
fn add_with_a_colour_and_delete_then_undo_keep_it() {
    let f = fx();
    let mut s = f.state.clone();
    let mut ctx = context();
    let blue = Rgb::new(0x6b, 0xaf, 0xff);
    let out = run(
        &m(arrangement::Command::AddMarker {
            tick: Tick(3840 * 4),
            name: Some("Bridge".into()),
            color: Some(blue),
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let Output::Arrangement(arrangement::Output::AddMarker { marker }) = out.output else {
        panic!()
    };
    assert_eq!(s.project.markers[&marker].color, Some(blue));
    // Deleting a coloured marker reports the colour, and the undo brings it back identical.
    let before = s.project.markers.clone();
    for id in [&marker, &f.chorus] {
        let out = run(
            &m(arrangement::Command::DeleteMarker { marker: id.clone() }),
            &mut s,
            &mut ctx,
        )
        .unwrap();
        let Output::Arrangement(arrangement::Output::DeleteMarker { color, .. }) = out.output
        else {
            panic!()
        };
        assert_eq!(color, before[id].color);
    }
    assert!(!s.project.markers.contains_key(&marker));
    undo(&mut s, &mut ctx);
    undo(&mut s, &mut ctx);
    assert_eq!(s.project.markers, before);
    redo(&mut s, &mut ctx);
    redo(&mut s, &mut ctx);
    undo(&mut s, &mut ctx);
    undo(&mut s, &mut ctx);
    assert_eq!(s.project.markers, before);
}

#[test]
fn a_coloured_marker_keeps_its_colour_through_rename_move_and_time_edits() {
    let f = fx();
    let mut s = f.state.clone();
    let mut ctx = context();
    for command in [
        arrangement::Command::RenameMarker {
            marker: f.chorus.clone(),
            name: "Drop".into(),
        },
        arrangement::Command::MoveMarker {
            marker: f.chorus.clone(),
            tick: Tick(3840 * 9),
        },
        arrangement::Command::InsertTime {
            at: Tick(3840 * 4),
            length: Tick(3840 * 2),
        },
        arrangement::Command::DeleteTime {
            from: Tick(3840 * 7),
            to: Tick(3840 * 13),
        },
    ] {
        run(&m(command.clone()), &mut s, &mut ctx).unwrap();
        assert_eq!(
            s.project.markers[&f.chorus].color,
            Some(CHORUS_COLOR),
            "{command:?}"
        );
    }
    // The cut put the chorus on its start; every undo keeps the colour too.
    for _ in 0..4 {
        undo(&mut s, &mut ctx);
        assert_eq!(s.project.markers[&f.chorus].color, Some(CHORUS_COLOR));
    }
    assert_eq!(s.project.markers, f.state.project.markers);
}
