//! `arrangement.time_signature_change.*` (#990): put, move, remove and list the
//! time-signature changes. Refusals leave the state intact and name the bar of the change an
//! edit would leave inside a bar; every command undoes and redoes; the list is capped and
//! sorted; `transport.set_time_signature` keeps the changes on bar lines; the commands that
//! count bars at a place of the song count by the signature in force there; `project.get`
//! counts them.

use crate::signature_change_examples::{
    BACK_AT, BAR, BAR_6_8, SIX_EIGHT_AT, examples, fx, k, six_eight,
};
use ::project::{KeyChange, MeterPoint, Tick, TimeSignature};
use commands::testing::{check, check_refusal, context};
use commands::{Command, CommandError, Output, arrangement, history, run, transport};

#[test]
fn every_example_meets_the_contract() {
    for (command, state) in examples() {
        check(&command, &state, &context()).unwrap();
    }
}

fn set(tick: i64, numerator: u8, denominator: u8) -> Command {
    k(arrangement::Command::SetTimeSignatureChange {
        tick: Tick(tick),
        numerator,
        denominator,
    })
}

fn moved(from: i64, to: i64) -> Command {
    k(arrangement::Command::MoveTimeSignatureChange {
        from_tick: Tick(from),
        to_tick: Tick(to),
    })
}

fn remove(tick: i64) -> Command {
    k(arrangement::Command::RemoveTimeSignatureChange { tick: Tick(tick) })
}

fn changes(state: &commands::State) -> Vec<(i64, u8, u8)> {
    state
        .project
        .signature_changes()
        .iter()
        .map(|c| {
            (
                c.tick.get(),
                c.signature.numerator(),
                c.signature.denominator(),
            )
        })
        .collect()
}

fn message(err: &CommandError) -> String {
    match err {
        CommandError::Invalid { message, .. } => message.clone(),
        other => panic!("not invalid: {other:?}"),
    }
}

#[test]
fn refusals_leave_everything_as_it_was() {
    let s = fx();
    let cases: Vec<(Command, &str)> = vec![
        // The starting signature is transport.set_time_signature's.
        (set(0, 3, 4), "invalid"),
        // Not a bar start: a 4/4 bar line inside the 6/8 section, and a beat.
        (set(SIX_EIGHT_AT + BAR, 3, 4), "invalid"),
        (set(BAR + 960, 3, 4), "invalid"),
        (set(-BAR, 3, 4), "invalid"),
        (set(1 << 41, 3, 4), "invalid"),
        (set(BAR, 3, 3), "invalid"),
        (set(BAR, 0, 4), "invalid"),
        (moved(BAR, BAR * 2), "not_found"),
        // Onto an occupied bar, onto tick 0, off a bar line of the meter without it.
        (moved(SIX_EIGHT_AT, BACK_AT), "invalid"),
        (moved(SIX_EIGHT_AT, 0), "invalid"),
        (moved(BACK_AT, BACK_AT - BAR), "invalid"),
        (remove(BAR), "not_found"),
        // Removing the 6/8 leaves the 4/4 change at bar 8 inside a 4/4 bar.
        (remove(SIX_EIGHT_AT), "invalid"),
    ];
    for (command, expected) in cases {
        let err = check_refusal(&command, &s, &context()).unwrap();
        assert_eq!(err.code(), expected, "{command:?}");
    }
}

#[test]
fn an_edit_that_would_leave_a_later_change_inside_a_bar_names_its_bar() {
    let mut s = fx();
    let mut ctx = context();
    // 3/4 at bar 3 (tick 7680): the 6/8 change at tick 15360 would be 2.67 bars of 3/4 on.
    let err = run(&set(BAR * 2, 3, 4), &mut s, &mut ctx).unwrap_err();
    assert!(message(&err).contains("at bar 5 "), "{}", message(&err));
    // Moving the 6/8 a bar earlier moves the bar lines after it: the 4/4 change at bar 9
    // (bar 8) would fall inside a bar.
    let err = run(&moved(SIX_EIGHT_AT, SIX_EIGHT_AT - BAR), &mut s, &mut ctx).unwrap_err();
    assert!(message(&err).contains("at bar 8 "), "{}", message(&err));
    let err = run(&remove(SIX_EIGHT_AT), &mut s, &mut ctx).unwrap_err();
    assert!(message(&err).contains("at bar 8 "), "{}", message(&err));
    // The starting signature: 5/4 puts tick 15360 inside a bar.
    let start = Command::Transport(transport::Command::SetTimeSignature {
        numerator: 5,
        denominator: 4,
        restore: false,
    });
    let err = run(&start, &mut s, &mut ctx).unwrap_err();
    assert!(message(&err).contains("at bar 5 "), "{}", message(&err));
    assert_eq!(s.project, fx().project, "nothing changed");
    // 2/4 keeps tick 15360 on a bar line (bar 9 of 2/4): accepted, undone.
    let start = Command::Transport(transport::Command::SetTimeSignature {
        numerator: 2,
        denominator: 4,
        restore: false,
    });
    run(&start, &mut s, &mut ctx).unwrap();
    assert_eq!(
        s.project.time_signature(),
        TimeSignature::new(2, 4).unwrap()
    );
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project, fx().project);
}

#[test]
fn key_changes_stay_at_their_ticks_and_do_not_block_an_edit() {
    let mut s = fx();
    s.project.key_changes = vec![KeyChange {
        tick: Tick(BACK_AT + BAR),
        scale: None,
    }];
    let mut ctx = context();
    // Moving the 4/4 change one 6/8 bar later leaves the key change inside a bar: accepted,
    // the key change stays at its tick, and the undo comes back.
    run(&moved(BACK_AT, BACK_AT + BAR_6_8), &mut s, &mut ctx).unwrap();
    assert_eq!(s.project.key_changes[0].tick, Tick(BACK_AT + BAR));
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(changes(&s)[1].0, BACK_AT);
    // The starting signature with a key change on bar 2: 3/4 is accepted, undone.
    let mut s = commands::testing::fixture().state;
    s.project.key_changes = vec![KeyChange {
        tick: Tick(BAR),
        scale: None,
    }];
    let three = Command::Transport(transport::Command::SetTimeSignature {
        numerator: 3,
        denominator: 4,
        restore: false,
    });
    run(&three, &mut s, &mut ctx).unwrap();
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.time_signature(), TimeSignature::COMMON);
}

#[test]
fn a_change_already_off_a_bar_line_does_not_block_other_edits() {
    // A merged file: 6/8 at tick 5000, inside a 4/4 bar. Another change, and the starting
    // signature, can still be edited.
    let mut s = commands::testing::fixture().state;
    s.project.meter.push(MeterPoint {
        tick: Tick(5000),
        signature: six_eight(),
    });
    let mut ctx = context();
    run(&set(5000 + 2 * BAR_6_8, 3, 4), &mut s, &mut ctx).unwrap();
    let start = Command::Transport(transport::Command::SetTimeSignature {
        numerator: 3,
        denominator: 4,
        restore: false,
    });
    run(&start, &mut s, &mut ctx).unwrap();
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(changes(&s), [(5000, 6, 8)]);
}

#[test]
fn a_new_change_answers_the_signature_in_force_before_it() {
    let mut s = fx();
    let out = run(&set(SIX_EIGHT_AT + BAR_6_8, 3, 4), &mut s, &mut context()).unwrap();
    assert_eq!(
        out.output,
        Output::Arrangement(arrangement::Output::SetTimeSignatureChange {
            replaced: false,
            previous_numerator: 6,
            previous_denominator: 8
        })
    );
}

#[test]
fn set_puts_replaces_and_keeps_the_list_sorted_then_undoes_and_redoes() {
    let mut s = fx();
    let mut ctx = context();
    let before = s.project.meter.clone();
    run(&set(BACK_AT + BAR * 2, 3, 4), &mut s, &mut ctx).unwrap();
    assert_eq!(
        changes(&s),
        [
            (SIX_EIGHT_AT, 6, 8),
            (BACK_AT, 4, 4),
            (BACK_AT + BAR * 2, 3, 4)
        ]
    );
    // Replacing answers the previous signature.
    let out = run(&set(BACK_AT + BAR * 2, 5, 8), &mut s, &mut ctx).unwrap();
    assert_eq!(
        out.output,
        Output::Arrangement(arrangement::Output::SetTimeSignatureChange {
            replaced: true,
            previous_numerator: 3,
            previous_denominator: 4
        })
    );
    assert_eq!(
        out.events[0],
        commands::ProjectEvent::SignatureChangesChanged {}
    );
    // The same values: nothing.
    let out = run(&set(BACK_AT + BAR * 2, 5, 8), &mut s, &mut ctx).unwrap();
    assert_eq!(out.undo, commands::Undo::None);
    assert!(out.events.is_empty());
    let undo = Command::History(history::Command::Undo {});
    let redo = Command::History(history::Command::Redo {});
    run(&undo, &mut s, &mut ctx).unwrap();
    assert_eq!(changes(&s)[2], (BACK_AT + BAR * 2, 3, 4));
    run(&undo, &mut s, &mut ctx).unwrap();
    assert_eq!(s.project.meter, before);
    run(&redo, &mut s, &mut ctx).unwrap();
    run(&redo, &mut s, &mut ctx).unwrap();
    assert_eq!(changes(&s)[2], (BACK_AT + BAR * 2, 5, 8));
}

#[test]
fn move_and_remove_undo_and_redo() {
    let mut s = fx();
    let mut ctx = context();
    let undo = Command::History(history::Command::Undo {});
    let redo = Command::History(history::Command::Redo {});
    run(&moved(BACK_AT, BACK_AT + BAR_6_8), &mut s, &mut ctx).unwrap();
    assert_eq!(changes(&s)[1].0, BACK_AT + BAR_6_8);
    run(&undo, &mut s, &mut ctx).unwrap();
    assert_eq!(s.project, fx().project);
    run(&redo, &mut s, &mut ctx).unwrap();
    assert_eq!(changes(&s)[1].0, BACK_AT + BAR_6_8);
    let out = run(&remove(BACK_AT + BAR_6_8), &mut s, &mut ctx).unwrap();
    assert_eq!(
        out.output,
        Output::Arrangement(arrangement::Output::RemoveTimeSignatureChange {
            numerator: 4,
            denominator: 4
        })
    );
    assert_eq!(changes(&s), [(SIX_EIGHT_AT, 6, 8)]);
    run(&undo, &mut s, &mut ctx).unwrap();
    run(&undo, &mut s, &mut ctx).unwrap();
    assert_eq!(s.project, fx().project);
    // A move onto its own tick changes nothing.
    let out = run(&moved(BACK_AT, BACK_AT), &mut s, &mut ctx).unwrap();
    assert_eq!(out.undo, commands::Undo::None);
}

#[test]
fn the_list_counts_bars_by_the_signatures_in_force_and_is_capped() {
    let mut s = fx();
    let mut ctx = context();
    let out = run(
        &k(arrangement::Command::ListTimeSignatureChanges {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let Output::Arrangement(arrangement::Output::ListTimeSignatureChanges {
        time_signature_changes,
    }) = out.output
    else {
        panic!("{:?}", out.output)
    };
    let bars: Vec<(u32, u8, u8)> = time_signature_changes
        .iter()
        .map(|c| (c.bar, c.numerator, c.denominator))
        .collect();
    assert_eq!(bars, [(5, 6, 8), (8, 4, 4)]);
    // The limit.
    s.project.meter.truncate(1);
    s.project.meter.extend(
        (1..=project::limits::MAX_SIGNATURE_CHANGES as i64).map(|b| MeterPoint {
            tick: Tick(b * BAR),
            signature: TimeSignature::COMMON,
        }),
    );
    let at = (project::limits::MAX_SIGNATURE_CHANGES as i64 + 1) * BAR;
    let err = check_refusal(&set(at, 3, 4), &s, &context()).unwrap();
    assert_eq!(err.code(), "limit");
    // `project.get` counts them.
    let s = fx();
    let out = run(
        &Command::Project(commands::project::Command::Get {}),
        &mut s.clone(),
        &mut context(),
    )
    .unwrap();
    let Output::Project(commands::project::Output::Get {
        signature_change_count,
        ..
    }) = out.output
    else {
        panic!()
    };
    assert_eq!(signature_change_count, 2);
}

#[test]
fn key_changes_take_the_bar_lines_of_the_meter() {
    let mut s = fx();
    let mut ctx = context();
    // A 6/8 bar line that is no 4/4 one: accepted; a 4/4 one inside 6/8: refused.
    run(
        &k(arrangement::Command::SetKeyChange {
            tick: Tick(SIX_EIGHT_AT + BAR_6_8),
            root: 9,
            mode: ::project::ScaleKind::NaturalMinor,
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let refused = k(arrangement::Command::SetKeyChange {
        tick: Tick(SIX_EIGHT_AT + BAR),
        root: 9,
        mode: ::project::ScaleKind::NaturalMinor,
    });
    assert_eq!(
        check_refusal(&refused, &s, &context()).unwrap().code(),
        "invalid"
    );
    let out = run(
        &k(arrangement::Command::ListKeyChanges {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let Output::Arrangement(arrangement::Output::ListKeyChanges { key_changes }) = out.output
    else {
        panic!()
    };
    assert_eq!(key_changes[0].bar, 6);
}

#[test]
fn an_arrangement_clip_is_one_bar_of_the_signature_where_it_starts() {
    let base = fx();
    let track = commands::testing::fixture().track;
    // Far past the fixture's placements: bar 41 of 4/4, then the same in a project whose
    // 6/8 section runs on (its 4/4 change removed) where a bar is 2880 ticks.
    let mut six = base.clone();
    six.project.meter.truncate(2);
    for (state, expected) in [(base, BAR), (six, BAR_6_8)] {
        let mut s = state;
        let start = s.project.meter_map().bar_start(200).expect("bar 201");
        let create = Command::Clip(commands::clip::Command::Create {
            track: track.clone(),
            at: commands::clip::ClipTarget::Arrangement { start },
            length: None,
            name: Some("Bar".into()),
        });
        run(&create, &mut s, &mut context()).unwrap();
        let clip = s.project.tracks[&track]
            .clips
            .values()
            .find(|c| c.name == "Bar")
            .unwrap();
        assert!(
            matches!(clip.content, ::project::ClipContent::Midi { length, .. } if length == Tick(expected)),
            "{:?}",
            clip.content
        );
    }
}

#[test]
fn the_engine_takes_the_whole_list() {
    let s = fx();
    let (snap, _) = commands::engine_msgs::snapshot(&s.project, &s.session);
    assert!(snap.iter().any(|m| matches!(
        m,
        commands::ControlMsg::SetSignatureChanges { changes }
            if changes == &[(Tick(SIX_EIGHT_AT), six_eight()), (Tick(BACK_AT), TimeSignature::COMMON)]
    )));
    let plain = commands::testing::fixture().state;
    let (snap, _) = commands::engine_msgs::snapshot(&plain.project, &plain.session);
    assert!(
        !snap
            .iter()
            .any(|m| matches!(m, commands::ControlMsg::SetSignatureChanges { .. }))
    );
}

#[test]
fn the_export_of_bars_counts_by_the_signatures_in_force() {
    let mut s = fx();
    let track = commands::testing::fixture().track;
    run(
        &Command::Clip(commands::clip::Command::Create {
            track,
            at: commands::clip::ClipTarget::Arrangement {
                start: Tick(BACK_AT + BAR),
            },
            length: None,
            name: None,
        }),
        &mut s,
        &mut context(),
    )
    .unwrap();
    let settings = commands::export::ExportSettings {
        region: commands::export::ExportRegion::Bars,
        from_bar: Some(5),
        to_bar: Some(8),
        ..commands::export::ExportSettings::default()
    };
    let plan = commands::export::plan(&s.project, settings).unwrap();
    // Bar 5 starts the 6/8 section; bar 8, the first 4/4 bar after it, ends a 4/4 bar later.
    assert_eq!(plan.start_tick, Tick(SIX_EIGHT_AT));
    assert_eq!(plan.end_tick, Tick(BACK_AT + BAR));
    // Its lead-in is two bars before it (#1218): bars 3 and 4, in 4/4.
    assert_eq!(plan.lead_in_tick, Tick(SIX_EIGHT_AT - 2 * BAR));
    // From bar 8, two 6/8 bars before it: bars 6 and 7.
    let plan = commands::export::plan(
        &s.project,
        commands::export::ExportSettings {
            from_bar: Some(8),
            ..settings
        },
    )
    .unwrap();
    assert_eq!(plan.start_tick, Tick(BACK_AT));
    assert_eq!(plan.lead_in_tick, Tick(BACK_AT - 2 * BAR_6_8));
}
