//! TR-3: the transport commands. Live play/stop/seek, edits of tempo, signature, loop
//! and metronome, refusals that leave the state intact, and undo through the history.

use crate::transport_examples;
use ::project::{Quantize, Tick, TickLoop};
use commands::testing::{check, check_refusal, context, fixture};
use commands::transport::Command as T;
use commands::{Command, CommandError, Output, ProjectEvent, State, Undo, history, run};
use transport_examples::{examples, looping, region, with_region};

fn tr(c: T) -> Command {
    Command::Transport(c)
}

fn metronome(
    enabled: Option<bool>,
    gain_db: Option<Option<f64>>,
    count_in_bars: Option<u8>,
) -> Command {
    tr(T::SetMetronome {
        enabled,
        gain_db,
        count_in_bars,
    })
}

/// The command an outcome's inverse holds.
fn undo_of(undo: Undo<Command>) -> Command {
    match undo {
        Undo::Inverse(c) => *c,
        other => panic!("no inverse: {other:?}"),
    }
}

fn undo() -> Command {
    Command::History(history::Command::Undo {})
}

fn refused(command: &Command, state: &State) -> CommandError {
    check_refusal(command, state, &context()).unwrap()
}

fn invalid_field(error: CommandError) -> String {
    match error {
        CommandError::Invalid { field, .. } => field,
        other => panic!("{other:?}"),
    }
}

#[test]
fn every_example_meets_the_contract_and_leaves_a_valid_project() {
    for (command, state) in examples() {
        check(&command, &state, &context()).unwrap();
        let mut s = state.clone();
        run(&command, &mut s, &mut context()).unwrap();
        s.project.validate().unwrap();
    }
}

#[test]
fn play_stop_and_seek_are_live_and_touch_nothing() {
    let f = fixture();
    for c in [
        tr(T::Play {}),
        tr(T::Stop {}),
        tr(T::Pause { tick: Tick(960) }),
        tr(T::Seek { tick: Tick(0) }),
        tr(T::Seek {
            tick: Tick(::project::limits::MAX_TICK),
        }),
    ] {
        let mut s = f.state.clone();
        let out = c.apply(&mut s, &mut context()).unwrap();
        assert_eq!(s, f.state);
        assert!(out.events.is_empty());
        assert_eq!(out.undo, Undo::None);
    }
    let mut s = f.state.clone();
    run(&tr(T::Play {}), &mut s, &mut context()).unwrap();
    assert_eq!(s.history, f.state.history);
}

#[test]
fn seek_refuses_a_position_outside_the_project() {
    let f = fixture();
    for tick in [-1, ::project::limits::MAX_TICK + 1, i64::MIN, i64::MAX] {
        let e = refused(&tr(T::Seek { tick: Tick(tick) }), &f.state);
        assert_eq!(invalid_field(e), "tick");
        let e = refused(&tr(T::Pause { tick: Tick(tick) }), &f.state);
        assert_eq!(invalid_field(e), "tick");
    }
}

#[test]
fn tempo_bounds_are_refused_not_clamped() {
    let f = fixture();
    for bpm in [
        19.999,
        999.001,
        0.0,
        -120.0,
        f64::NAN,
        f64::INFINITY,
        f64::NEG_INFINITY,
    ] {
        let e = refused(
            &tr(T::SetTempo {
                bpm,
                placements: None,
            }),
            &f.state,
        );
        assert_eq!(invalid_field(e), "bpm", "{bpm}");
    }
    for bpm in [20.0, 999.0] {
        let mut s = f.state.clone();
        run(
            &tr(T::SetTempo {
                bpm,
                placements: None,
            }),
            &mut s,
            &mut context(),
        )
        .unwrap();
        assert_eq!(s.project.tempo().bpm(), bpm);
    }
}

#[test]
fn tempo_reports_the_previous_value_and_an_unchanged_one_records_nothing() {
    let f = fixture();
    let mut s = f.state.clone();
    let out = tr(T::SetTempo {
        bpm: 100.0,
        placements: None,
    })
    .apply(&mut s, &mut context())
    .unwrap();
    assert_eq!(
        out.output,
        Output::Transport(commands::transport::Output::SetTempo { previous: 120.0 })
    );
    assert_eq!(out.events, vec![ProjectEvent::TempoChanged { bpm: 100.0 }]);
    let same = tr(T::SetTempo {
        bpm: 100.0,
        placements: None,
    })
    .apply(&mut s, &mut context())
    .unwrap();
    assert_eq!(same.undo, Undo::None);
    assert!(same.events.is_empty());
}

#[test]
fn launch_quantize_sets_each_value_reports_the_previous_one_and_undoes() {
    let f = fixture();
    assert_eq!(f.state.project.transport.launch_quantize, Quantize::Bar);
    let mut s = f.state.clone();
    let mut previous = Quantize::Bar;
    for q in Quantize::ALL {
        let set = tr(T::SetLaunchQuantize { quantize: q });
        let before = s.clone();
        let out = set.apply(&mut s, &mut context()).unwrap();
        assert_eq!(s.project.transport.launch_quantize, q);
        assert_eq!(
            out.output,
            Output::Transport(commands::transport::Output::SetLaunchQuantize { previous })
        );
        if q == previous {
            // Already in place: no inverse, no event, nothing to sync.
            assert_eq!(out.undo, Undo::None);
            assert!(out.events.is_empty());
        } else {
            assert_eq!(
                out.events,
                vec![ProjectEvent::LaunchQuantizeChanged { quantize: q }]
            );
            let mut undone = s.clone();
            run(&undo_of(out.undo), &mut undone, &mut context()).unwrap();
            assert_eq!(undone.project, before.project, "{q:?}");
        }
        previous = q;
    }
}

#[test]
fn launch_quantize_goes_through_the_history() {
    let mut s = fixture().state;
    let depth = s.history.undo.len();
    run(
        &tr(T::SetLaunchQuantize {
            quantize: Quantize::Beat,
        }),
        &mut s,
        &mut context(),
    )
    .unwrap();
    assert_eq!(s.history.undo.len(), depth + 1);
    run(&undo(), &mut s, &mut context()).unwrap();
    assert_eq!(s.project.transport.launch_quantize, Quantize::Bar);
}

#[test]
fn a_launch_quantize_outside_the_list_is_refused_by_the_schema() {
    for bad in ["bars_3", "", "Bar", "1/16"] {
        let json = serde_json::json!({"type": "transport.set_launch_quantize", "quantize": bad});
        assert!(serde_json::from_value::<Command>(json).is_err(), "{bad:?}");
    }
    let missing = serde_json::json!({"type": "transport.set_launch_quantize"});
    assert!(serde_json::from_value::<Command>(missing).is_err());
}

#[test]
fn time_signature_refuses_invalid_values() {
    let f = fixture();
    for (n, d) in [
        (0, 4),
        (33, 4),
        (4, 0),
        (4, 3),
        (4, 33),
        (4, 64),
        (255, 255),
    ] {
        let e = refused(
            &tr(T::SetTimeSignature {
                numerator: n,
                denominator: d,
                restore: false,
            }),
            &f.state,
        );
        assert_eq!(invalid_field(e), "time_signature", "{n}/{d}");
    }
    let mut s = f.state.clone();
    run(
        &tr(T::SetTimeSignature {
            numerator: 3,
            denominator: 8,
            restore: false,
        }),
        &mut s,
        &mut context(),
    )
    .unwrap();
    assert_eq!(s.project.time_signature().numerator(), 3);
    assert_eq!(s.project.time_signature().denominator(), 8);
}

#[test]
fn loop_region_is_validated_and_never_clears_under_an_active_loop() {
    let f = fixture();
    for (start, end) in [
        (10, 10),
        (10, 5),
        (-1, 5),
        (0, ::project::limits::MAX_TICK + 1),
        (i64::MIN, i64::MAX),
    ] {
        let e = refused(
            &tr(T::SetLoop {
                loop_region: Some(region(start, end)),
                enabled: None,
            }),
            &f.state,
        );
        assert_eq!(invalid_field(e), "loop_region", "{start}..{end}");
    }
    // The loop cannot be turned on without a region.
    let e = refused(
        &tr(T::SetLoop {
            loop_region: None,
            enabled: Some(true),
        }),
        &f.state,
    );
    assert_eq!(invalid_field(e), "enabled");
    // Clearing the region while the loop is on turns the loop off (#473), and undo turns
    // it back on with the region; redo clears both again.
    let mut s = looping();
    let before = s.project.transport;
    let mut ctx = context();
    run(
        &tr(T::SetLoop {
            loop_region: None,
            enabled: None,
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.transport.loop_region, None);
    assert!(!s.project.transport.loop_enabled);
    let cleared = s.project.transport;
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.transport, before);
    run(
        &Command::History(history::Command::Redo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.transport, cleared);
    // A region replaced while the loop is on is fine.
    let mut s = looping();
    run(
        &tr(T::SetLoop {
            loop_region: Some(region(960, 1920)),
            enabled: None,
        }),
        &mut s,
        &mut context(),
    )
    .unwrap();
    s.project.validate().unwrap();
    assert!(s.project.transport.loop_enabled);
}

#[test]
fn toggle_loop_needs_a_region_and_is_its_own_inverse() {
    let f = fixture();
    let e = refused(&tr(T::ToggleLoop {}), &f.state);
    assert_eq!(invalid_field(e), "loop_region");
    let mut s = with_region();
    let out = tr(T::ToggleLoop {}).apply(&mut s, &mut context()).unwrap();
    assert!(s.project.transport.loop_enabled);
    assert_eq!(
        out.events,
        vec![ProjectEvent::LoopChanged {
            region: Some(TickLoop {
                start: Tick(0),
                end: Tick(3840)
            }),
            enabled: true
        }]
    );
    let out = tr(T::ToggleLoop {}).apply(&mut s, &mut context()).unwrap();
    assert!(!s.project.transport.loop_enabled);
    assert_eq!(
        out.output,
        Output::Transport(commands::transport::Output::ToggleLoop { enabled: false })
    );
}

#[test]
fn metronome_validates_every_field_and_needs_one() {
    let f = fixture();
    let cases = [
        (metronome(None, None, None), "enabled"),
        (metronome(None, Some(Some(6.1)), None), "gain_db"),
        (metronome(None, Some(Some(-96.1)), None), "gain_db"),
        (metronome(None, Some(Some(f64::NAN)), None), "gain_db"),
        (
            metronome(None, Some(Some(f64::NEG_INFINITY)), None),
            "gain_db",
        ),
        (metronome(None, None, Some(17)), "count_in_bars"),
    ];
    for (c, field) in cases {
        assert_eq!(invalid_field(refused(&c, &f.state)), field);
    }
    // The shared bounds are levels; silence is `null`.
    for ok in [
        Some(Some(::project::MIN_GAIN_DB)),
        Some(Some(::project::MAX_GAIN_DB)),
        Some(None),
    ] {
        check(&metronome(None, ok, None), &f.state, &context()).unwrap();
    }
}

#[test]
fn metronome_changes_only_what_is_given_and_is_a_setting() {
    let f = fixture();
    let mut s = f.state.clone();
    let before = s.project.transport.metronome;
    let out = metronome(Some(true), None, Some(4))
        .apply(&mut s, &mut context())
        .unwrap();
    let m = s.project.transport.metronome;
    assert!(m.enabled);
    assert_eq!(m.count_in_bars, 4);
    assert_eq!(m.gain_db, before.gain_db);
    // A setting (#473): no inverse, the activity log lists it instead.
    assert_eq!(out.undo, Undo::None);
    assert!(!out.events.is_empty());
    // Nothing changes: nothing recorded.
    let same = metronome(Some(true), Some(Some(m.gain_db)), Some(4))
        .apply(&mut s, &mut context())
        .unwrap();
    assert_eq!(same.undo, Undo::None);
    assert!(same.events.is_empty());
}

#[test]
fn metronome_gain_outside_the_range_in_the_document_is_not_edited_by_command() {
    let mut s = fixture().state;
    s.project.transport.metronome.gain_db = 20.0;
    let e = refused(&metronome(None, Some(Some(-6.0)), None), &s);
    assert_eq!(invalid_field(e), "gain_db");
    // The other fields stay editable.
    run(&metronome(Some(true), None, None), &mut s, &mut context()).unwrap();
}

#[test]
fn metronome_silence_is_a_value_and_undo_leaves_it() {
    let f = fixture();
    // null silences the click; a missing field leaves the level alone.
    let silence: Command =
        serde_json::from_str(r#"{"type":"transport.set_metronome","gain_db":null}"#).unwrap();
    let untouched: Command =
        serde_json::from_str(r#"{"type":"transport.set_metronome","enabled":true}"#).unwrap();
    assert_eq!(silence, metronome(None, Some(None), None));
    assert_eq!(untouched, metronome(Some(true), None, None));
    let mut s = f.state.clone();
    run(&silence, &mut s, &mut context()).unwrap();
    assert_eq!(s.project.transport.metronome.gain_db, f64::NEG_INFINITY);
    s.project.validate().unwrap();
    // From silence, a level can be set again; the metronome is a setting (#473): undo
    // leaves it, and both changes are in the activity log.
    run(
        &metronome(None, Some(Some(-12.0)), None),
        &mut s,
        &mut context(),
    )
    .unwrap();
    assert_eq!(s.project.transport.metronome.gain_db, -12.0);
    let undo_entries = s.history.undo.len();
    run(&undo(), &mut s, &mut context()).unwrap();
    assert_eq!(s.project.transport.metronome.gain_db, -12.0);
    assert_eq!(s.history.undo.len(), undo_entries.saturating_sub(1));
    let logged: Vec<_> = s.history.activity.iter().map(|a| a.name).collect();
    assert_eq!(
        logged,
        ["transport.set_metronome", "transport.set_metronome"]
    );
}

#[test]
fn a_time_signature_or_loop_already_in_place_records_nothing() {
    let mut s = with_region();
    let sig = s.project.time_signature();
    for c in [
        tr(T::SetTimeSignature {
            numerator: sig.numerator(),
            denominator: sig.denominator(),
            restore: false,
        }),
        tr(T::SetLoop {
            loop_region: Some(region(0, 3840)),
            enabled: None,
        }),
    ] {
        let out = c.apply(&mut s, &mut context()).unwrap();
        assert_eq!(out.undo, Undo::None, "{c:?}");
        assert!(out.events.is_empty(), "{c:?}");
    }
    let mut none = fixture().state;
    let out = tr(T::SetLoop {
        loop_region: None,
        enabled: None,
    })
    .apply(&mut none, &mut context())
    .unwrap();
    assert_eq!(out.undo, Undo::None);
    assert!(out.events.is_empty());
}

#[test]
fn edits_are_recorded_and_one_undo_restores_each() {
    let mut s = with_region();
    let start = s.clone();
    let edits = [
        tr(T::SetTempo {
            bpm: 77.0,
            placements: None,
        }),
        tr(T::SetTimeSignature {
            numerator: 5,
            denominator: 4,
            restore: false,
        }),
        tr(T::SetLoop {
            loop_region: Some(region(960, 4800)),
            enabled: None,
        }),
    ];
    for c in &edits {
        let before = s.clone();
        run(c, &mut s, &mut context()).unwrap();
        assert_eq!(s.history.undo.len(), before.history.undo.len() + 1, "{c:?}");
        let mut undone = s.clone();
        run(&undo(), &mut undone, &mut context()).unwrap();
        assert_eq!(undone.project, before.project, "{c:?}");
    }
    for _ in &edits {
        run(&undo(), &mut s, &mut context()).unwrap();
    }
    assert_eq!(s.project, start.project);
}

/// The loop switch and the metronome are settings (#473): saved, listed in the activity log
/// with their author, never on the undo stack; undo and redo leave them as they are.
#[test]
fn transport_toggles_are_settings_in_the_activity_log() {
    let mut s = with_region();
    let mut ctx = context();
    run(
        &tr(T::SetTempo {
            bpm: 90.0,
            placements: None,
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let undo_entries = s.history.undo.len();
    for c in [tr(T::ToggleLoop {}), metronome(Some(true), None, None)] {
        let out = run(&c, &mut s, &mut ctx).unwrap();
        assert_eq!(out.undo, Undo::None, "{c:?}");
        assert!(
            out.events
                .iter()
                .any(|e| matches!(e, ProjectEvent::HistoryChanged { .. })),
            "the panel reads the log again: {c:?}"
        );
    }
    assert_eq!(s.history.undo.len(), undo_entries);
    let rows: Vec<_> = s
        .history
        .activity
        .iter()
        .map(|a| (a.name, a.subject.as_ref().and_then(|s| s.on)))
        .collect();
    assert_eq!(
        rows,
        [
            ("transport.toggle_loop", Some(true)),
            ("transport.set_metronome", Some(true)),
        ]
    );
    // Ids come after the tempo's entry, from the same counter.
    assert!(s.history.activity[0].id > s.history.undo.last().unwrap().id);
    // Undo takes the tempo back, not the switches.
    run(&undo(), &mut s, &mut ctx).unwrap();
    assert!(s.project.transport.loop_enabled);
    assert!(s.project.transport.metronome.enabled);
    // A switch that changes nothing logs nothing.
    run(&metronome(Some(true), None, None), &mut s, &mut ctx).unwrap();
    assert_eq!(s.history.activity.len(), 2);
    // The log keeps the latest rows only.
    for _ in 0..commands::history::MAX_ACTIVITY {
        run(&tr(T::ToggleLoop {}), &mut s, &mut ctx).unwrap();
    }
    assert_eq!(s.history.activity.len(), commands::history::MAX_ACTIVITY);
    assert_eq!(s.history.activity[0].name, "transport.toggle_loop");
}

/// Drawing a loop on the ruler sets the region and turns the loop on in one group (#473):
/// only the region is undone, and undoing it turns the loop off with it (a loop without a
/// region is invalid); redo brings both back.
#[test]
fn undoing_a_loop_drawn_from_nothing_turns_it_off_and_redo_on() {
    let mut s = fixture().state;
    let mut ctx = context();
    run(
        &Command::History(history::Command::BeginGroup {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    run(
        &tr(T::SetLoop {
            loop_region: Some(region(0, 3840)),
            enabled: None,
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    run(&tr(T::ToggleLoop {}), &mut s, &mut ctx).unwrap();
    run(
        &Command::History(history::Command::EndGroup {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let drawn = s.project.transport;
    assert!(drawn.loop_enabled);
    run(&undo(), &mut s, &mut ctx).unwrap();
    assert_eq!(s.project.transport.loop_region, None);
    assert!(!s.project.transport.loop_enabled);
    s.project.validate().unwrap();
    run(
        &Command::History(history::Command::Redo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.project.transport, drawn);
}
