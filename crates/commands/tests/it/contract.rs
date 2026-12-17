//! The command contract v2 (CT-4), checked on every declared command.
//!
//! The rule: every command has a description, an input and an output schema, and its
//! undo is tested. `every_command_has_an_example` refuses a command that no example
//! covers, and `examples` are checked by the harness of `commands::testing`.

use ::project::TrackId;
use commands::export::{ExportBitDepth, ExportRegion};
use commands::testing::{Fixture, check, check_refusal, context, fixture, state};
use commands::{
    Author, Command, CommandError, Kind, Meta, Output, ProjectEvent, State, UndoKind, catalog,
    clip, device, history, launch, live, midi, mixer, project, view,
};

use crate::arrangement_examples;
use crate::automation_examples;
use crate::clip_examples;
use crate::device_examples;
use crate::grid_examples;
use crate::key_change_examples;
use crate::marker_examples;
use crate::preset_examples;
use crate::query_examples;
use crate::record_examples;
use crate::signature_change_examples;
use crate::track_examples;
use crate::transport_examples;

const TRACK: &str = "01ARZ3NDEKTSV4RRFFQ69G5FAV";

fn track() -> TrackId {
    TrackId::parse(TRACK).unwrap()
}

/// The fixture after `history.undo`: one entry to redo.
fn undone(f: &Fixture) -> State {
    let mut s = f.state.clone();
    commands::run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut context(),
    )
    .unwrap();
    s
}

/// One example of every command (at least), with the state it runs from.
/// `every_command_has_an_example` keeps it complete; the harness checks each.
pub(crate) fn examples() -> Vec<(Command, State)> {
    let f = fixture();
    let on = |c: Command| (c, f.state.clone());
    vec![
        on(Command::Project(project::Command::Rename {
            name: "  Demo song  ".into(),
        })),
        on(Command::Project(project::Command::SetScale {
            root: 5,
            mode: ::project::ScaleKind::NaturalMinor,
        })),
        on(Command::Project(project::Command::Open {
            folder: commands::testing::OPENED_FOLDER.into(),
        })),
        on(Command::Project(project::Command::New { name: None })),
        on(Command::Project(project::Command::Save {})),
        on(Command::Project(project::Command::SaveAs {})),
        on(Command::Project(project::Command::ExportPack {})),
        on(Command::Project(project::Command::CancelExportPack {})),
        on(Command::Project(project::Command::ImportPack {})),
        on(Command::Project(project::Command::CancelImportPack {})),
        on(Command::Project(project::Command::OpenUrl {
            url: "https://cdn.jsdelivr.net/gh/sprkl/faulk-journey@main/tracks/2026-11-02-neon-sur-la-rocade/project.faulkpack".into(),
        })),
        on(Command::Project(project::Command::ListStored {})),
        on(Command::Project(project::Command::ReopenLast {})),
        on(Command::Project(project::Command::OpenFolder {})),
        on(Command::Project(project::Command::OpenRecent {
            id: "recent-1".into(),
        })),
        on(Command::Project(project::Command::OpenBrowserProject {
            dir: "3f2b8c1e-0a52-4c3d-9b7e-1d2f4a6b8c0e".into(),
        })),
        on(Command::Project(project::Command::DeleteBrowserProject {
            dir: "3f2b8c1e-0a52-4c3d-9b7e-1d2f4a6b8c0e".into(),
        })),
        on(Command::Project(project::Command::KeepMine {})),
        on(Command::Project(project::Command::LoadFolderVersion {})),
        on(Command::Project(project::Command::AllowAccess {})),
        on(Command::Project(project::Command::ChooseHelperFolder {})),
        (
            Command::Project(project::Command::ExportAudio {
                region: None,
                bit_depth: None,
                sample_rate: None,
                from_bar: None,
                to_bar: None,
            }),
            arrangement_examples::fx().state,
        ),
        (
            Command::Project(project::Command::ExportAudio {
                region: Some(ExportRegion::Bars),
                bit_depth: Some(ExportBitDepth::Pcm16),
                sample_rate: Some(44_100),
                from_bar: Some(2),
                to_bar: Some(3),
            }),
            arrangement_examples::fx().state,
        ),
        (
            Command::Project(project::Command::ExportAudio {
                region: Some(ExportRegion::Loop),
                bit_depth: Some(ExportBitDepth::Float32),
                sample_rate: Some(96_000),
                from_bar: None,
                to_bar: None,
            }),
            transport_examples::with_region(),
        ),
        on(Command::Device(device::Command::SetParam {
            device: f.device.clone(),
            param: "attack".into(),
            value: 0.25,
        })),
        {
            let s = crate::sidechain::fx();
            (crate::sidechain::set(&s.comp, Some(&s.kick)), s.state)
        },
        on(Command::Mixer(mixer::Command::Levels {})),
        (
            Command::Project(project::Command::AnalyzeRender {
                from_bar: None,
                to_bar: None,
            }),
            arrangement_examples::fx().state,
        ),
        (
            Command::Project(project::Command::AnalyzeRender {
                from_bar: Some(2),
                to_bar: Some(3),
            }),
            arrangement_examples::fx().state,
        ),
        (
            Command::Project(project::Command::MeasureAudio {
                from_bar: 1,
                to_bar: 2,
                without: vec![],
            }),
            arrangement_examples::fx().state,
        ),
        {
            let fx = arrangement_examples::fx();
            (
                Command::Project(project::Command::MeasureAudio {
                    from_bar: 2,
                    to_bar: 3,
                    without: vec![fx.track.clone()],
                }),
                fx.state,
            )
        },
        on(Command::Midi(midi::Command::ListInputs {})),
        on(Command::Midi(midi::Command::SelectInput {
            id: Some("in-1".into()),
        })),
        on(Command::Midi(midi::Command::SelectInput { id: None })),
        on(Command::Live(live::Command::NoteOn {
            track: f.track.clone(),
            note: 60,
            velocity: 100,
        })),
        on(Command::Live(live::Command::NoteOn {
            track: f.track.clone(),
            note: 127,
            velocity: 0,
        })),
        on(Command::Live(live::Command::NoteOff {
            track: f.track.clone(),
            note: 60,
        })),
        on(Command::Live(live::Command::AllNotesOff {})),
        on(Command::Live(live::Command::AllSoundOff {})),
        on(Command::Launch(launch::Command::BackToArrangement {})),
        on(Command::Launch(launch::Command::BackTrackToArrangement {
            track: f.track.clone(),
        })),
        on(Command::Live(live::Command::InputNoteOn {
            note: 60,
            velocity: 100,
            frame: None,
        })),
        on(Command::Live(live::Command::InputNoteOff {
            note: 60,
            frame: Some(48_000),
        })),
        on(Command::Live(live::Command::ControlChange {
            controller: 1,
            value: 64,
        })),
        on(Command::Mixer(mixer::Command::SetVolume {
            track: f.track.clone(),
            gain_db: Some(-6.0),
        })),
        on(Command::Mixer(mixer::Command::SetPan {
            track: f.track.clone(),
            pan: -0.5,
        })),
        on(Command::Mixer(mixer::Command::SetMute {
            track: f.track.clone(),
            mute: true,
        })),
        on(Command::Mixer(mixer::Command::SetMasterVolume {
            gain_db: Some(-3.0),
        })),
        on(Command::Mixer(mixer::Command::SetMasterPan { pan: -0.5 })),
        on(Command::Mixer(mixer::Command::SetSolo {
            track: f.track.clone(),
            solo: true,
        })),
        on(Command::History(history::Command::Undo {})),
        (Command::History(history::Command::Redo {}), undone(&f)),
        on(Command::History(history::Command::BeginGroup {})),
        (Command::History(history::Command::EndGroup {}), {
            let mut s = f.state.clone();
            let group = s.history.new_group();
            s.history.open_group = Some((group, Author::User));
            s
        }),
        (Command::History(history::Command::AbortGroup {}), {
            let mut s = f.state.clone();
            let group = s.history.new_group();
            s.history.open_group = Some((group, Author::User));
            s
        }),
        on(Command::View(view::Command::SelectTrack {
            track: Some(f.track.clone()),
        })),
        on(Command::View(view::Command::SelectTrack { track: None })),
        on(Command::View(view::Command::ShowDevice {
            track: f.track.clone(),
            device: f.device.clone(),
        })),
        on(Command::View(view::Command::SetTheme {
            theme: view::Theme::Light,
        })),
        on(Command::View(view::Command::FoldTrack {
            track: Some(f.track.clone()),
            folded: true,
        })),
        on(Command::View(view::Command::FoldTrack {
            track: None,
            folded: false,
        })),
        on(Command::View(view::Command::SetLanesOpen {
            owner: ::project::LaneOwner::Master,
            open: true,
        })),
        on(Command::View(view::Command::FoldAllLanes {})),
        on(Command::View(view::Command::ReopenLanes {})),
        on(Command::View(view::Command::SetSnap {
            view: view::SnapView::PianoRoll,
            snap: ::project::SnapSetting::EighthTriplet,
        })),
        on(Command::View(view::Command::SetExportName {
            name: Some("Ricochet - sans lead".into()),
            bars: false,
        })),
        on(Command::View(view::Command::SetExportRange {
            range: Some(::project::ExportRange {
                region: ::project::ExportRangeKind::Bars,
                from_bar: Some(29),
                to_bar: Some(32),
            }),
        })),
    ]
    .into_iter()
    .chain(clip_examples::examples())
    .chain(clip_examples::live_examples())
    .chain(arrangement_examples::examples())
    .chain(grid_examples::examples())
    .chain(transport_examples::examples())
    .chain(track_examples::examples())
    .chain(device_examples::examples())
    .chain(automation_examples::examples())
    .chain(query_examples::examples())
    .chain(record_examples::examples())
    .chain(marker_examples::examples())
    .chain(key_change_examples::examples())
    .chain(signature_change_examples::examples())
    .chain(preset_examples::examples())
    .collect()
}

/// The context an example runs in: the default one, and for `project.analyze_render` the
/// measures a host would have staged for the range the command asks for.
pub(crate) fn context_for(command: &Command, state: &State) -> commands::Context {
    let mut ctx = context();
    if let Command::Project(project::Command::AnalyzeRender { from_bar, to_bar }) = command {
        let plan = commands::export::analysis_plan(&state.project, *from_bar, *to_bar).unwrap();
        ctx.analysis = Some(commands::levels::AnalysisStage {
            start_tick: plan.start_tick,
            end_tick: plan.end_tick,
            slots: commands::export::track_slots(&state.project, &state.session),
            tracks: Vec::new(),
            master: commands::levels::MeterReading::default(),
            silenced_frames: 0,
            reduction: 0.0,
        });
    }
    if let Command::Project(project::Command::MeasureAudio {
        from_bar,
        to_bar,
        without,
    }) = command
    {
        ctx.measure = Some(crate::measure::stage(state, *from_bar, *to_bar, without));
    }
    ctx
}

#[test]
fn every_example_meets_the_contract() {
    for (command, state) in examples() {
        let ctx = context_for(&command, &state);
        check(&command, &state, &ctx).unwrap();
    }
}

#[test]
fn the_fixture_is_a_valid_project() {
    let f = fixture();
    f.state.project.validate().unwrap();
    assert_eq!(f.state.project.name, "Demo");
    assert_eq!(f.state.history.undo.len(), 1);
}

#[test]
fn every_command_has_an_example() {
    // The declared commands come from the macro (`METAS`), the examples from this file:
    // two independent lists.
    let mut declared: Vec<_> = Command::metas().iter().map(|m| m.name).collect();
    let mut covered: Vec<_> = examples().iter().map(|(c, _)| c.name()).collect();
    declared.sort();
    covered.sort();
    covered.dedup();
    assert_eq!(
        declared, covered,
        "a command without an example, or an example of nothing"
    );
}

#[test]
fn the_domains_are_frozen_in_the_spec_order() {
    assert_eq!(
        Command::DOMAINS,
        [
            "project",
            "track",
            "device",
            "preset",
            "clip",
            "note",
            "scene",
            "launch",
            "arrangement",
            "automation",
            "transport",
            "mixer",
            "record",
            "midi",
            "live",
            "history",
            "view",
        ]
    );
}

#[test]
fn every_name_is_domain_dot_verb_in_its_own_domain() {
    let mut seen = Vec::new();
    for meta in Command::metas() {
        let (domain, verb) = meta
            .name
            .split_once('.')
            .unwrap_or_else(|| panic!("{} is not domain.verb", meta.name));
        assert!(
            Command::DOMAINS.contains(&domain),
            "{}: unknown domain",
            meta.name
        );
        assert!(!verb.is_empty(), "{}: empty verb", meta.name);
        assert!(
            verb.bytes()
                .all(|b| b.is_ascii_lowercase() || b == b'_' || b == b'.'),
            "{}: a verb is snake_case",
            meta.name
        );
        assert!(!seen.contains(&meta.name), "{} declared twice", meta.name);
        seen.push(meta.name);
    }
}

#[test]
fn each_metadata_rule_refuses_its_case() {
    let meta = |kind, undo, destructive| Meta {
        name: "x.y",
        kind,
        undo,
        destructive,
    };
    let refused = |m: Meta, expected: &str| {
        let err = m.check().unwrap_err();
        assert!(err.contains(expected), "{m:?}: {err}");
    };
    refused(
        meta(Kind::Live, UndoKind::Inverse, false),
        "cannot carry an inverse",
    );
    refused(
        meta(Kind::Query, UndoKind::Inverse, true),
        "cannot carry an inverse",
    );
    refused(
        meta(Kind::Live, UndoKind::None, true),
        "only an edit can be destructive",
    );
    refused(
        meta(Kind::Query, UndoKind::None, true),
        "only an edit can be destructive",
    );
    refused(
        meta(Kind::Edit, UndoKind::None, false),
        "must be declared destructive",
    );
    refused(
        meta(Kind::Edit, UndoKind::Inverse, true),
        "is not destructive",
    );
    for ok in [
        meta(Kind::Edit, UndoKind::Inverse, false),
        meta(Kind::Edit, UndoKind::None, true),
        meta(Kind::Live, UndoKind::None, false),
        meta(Kind::Query, UndoKind::None, false),
    ] {
        ok.check().unwrap();
    }
}

#[test]
fn every_declared_metadata_is_consistent() {
    for meta in Command::metas() {
        meta.check().unwrap();
    }
}

#[test]
fn every_command_is_exactly_one_mcp_tool_with_a_description_and_both_schemas() {
    // Declared by the macro (independent of schemars) versus derived from the schema.
    let declared = Command::metas();
    let tools = catalog();
    assert_eq!(
        tools.iter().map(|t| t.name.as_str()).collect::<Vec<_>>(),
        declared.iter().map(|m| m.name).collect::<Vec<_>>(),
        "a command without a tool, or a tool without a command"
    );
    for (tool, meta) in tools.iter().zip(&declared) {
        assert!(
            tool.description.len() > 20,
            "{} lacks a description",
            tool.name
        );
        assert_eq!(
            (tool.kind, tool.undo, tool.destructive),
            (meta.kind, meta.undo, meta.destructive),
            "{}: schema metadata differ from meta()",
            tool.name
        );
        assert_eq!(tool.input_schema["type"], "object", "{}", tool.name);
        assert!(
            tool.input_schema["properties"].get("type").is_none(),
            "{}",
            tool.name
        );
        assert_eq!(
            tool.output_schema["type"], "object",
            "{}: no output variant of the same name",
            tool.name
        );
        assert!(
            tool.output_schema["properties"].get("type").is_none(),
            "{}",
            tool.name
        );
    }
}

#[test]
fn examples_round_trip_through_json_and_answer_with_their_name() {
    for (command, from) in examples() {
        let json = serde_json::to_string(&command).unwrap();
        let value: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(value["type"], command.name(), "{json}");
        let back: Command = serde_json::from_str(&json).unwrap();
        assert_eq!(back, command, "{json}");
        let outcome = command
            .apply(&mut from.clone(), &mut context_for(&command, &from))
            .unwrap();
        assert_eq!(outcome.output.name(), command.name());
        let out = serde_json::to_value(&outcome.output).unwrap();
        assert_eq!(out["type"], command.name(), "{out}");
        let out_back: Output = serde_json::from_value(out).unwrap();
        assert_eq!(out_back, outcome.output);
    }
}

fn parse(json: &str) -> Result<Command, String> {
    serde_json::from_str::<Command>(json).map_err(|e| e.to_string())
}

#[test]
fn malformed_commands_are_refused_with_a_useful_message() {
    let cases = [
        (r#"{"name":"x"}"#, "string `type` field"),
        (r#"{"type":12}"#, "string `type` field"),
        (r#"{"type":"rename"}"#, "not a `domain.verb`"),
        (
            r#"{"type":"song.rename","name":"x"}"#,
            "unknown command domain `song`",
        ),
        (
            r#"{"type":"project.renmae","name":"x"}"#,
            "unknown variant `project.renmae`",
        ),
        (
            r#"{"type":"track.explode"}"#,
            "unknown variant `track.explode`",
        ),
        (
            r#"{"type":"project.rename","name":"x","extra":1}"#,
            "unknown field `extra`",
        ),
        (r#"{"type":"project.rename"}"#, "missing field `name`"),
        (
            r#"{"type":"project.rename","track":null}"#,
            "unknown field `track`",
        ),
        (
            r#"{"type":"view.select_track","track":"X"}"#,
            "26 characters",
        ),
        (
            r#"{"type":"view.select_track","track":"01ARZ3NDEKTSV4RRFFQ69G5FAI"}"#,
            "'I'",
        ),
        (
            r#"{"type":"view.select_track","track":"8ARZ3NDEKTSV4RRFFQ69G5FAV0"}"#,
            "starts with 0 to 7",
        ),
        (r#"{"type":"view.select_track"}"#, "missing field `track`"),
        ("[]", "string `type` field"),
        ("null", "string `type` field"),
    ];
    for (json, expected) in cases {
        let err = parse(json).expect_err(json);
        assert!(err.contains(expected), "{json}: {err}");
    }
    let unknown = parse(r#"{"type":"song.rename"}"#).unwrap_err();
    assert!(unknown.contains("project, track, device"), "{unknown}");
}

#[test]
fn export_audio_refusals_leave_the_state_untouched() {
    let export = |region, sample_rate, from_bar, to_bar| {
        Command::Project(project::Command::ExportAudio {
            region,
            bit_depth: None,
            sample_rate,
            from_bar,
            to_bar,
        })
    };
    let invalid = |command: &Command, state: &State, field: &str| {
        let err = check_refusal(command, state, &context()).unwrap();
        assert!(
            matches!(err, CommandError::Invalid { field: ref f, .. } if f == field),
            "{err:?}"
        );
    };
    let arranged = arrangement_examples::fx().state;
    // Nothing in the arrangement: nothing to render, for the song and for bars.
    invalid(&export(None, None, None, None), &state(), "region");
    invalid(
        &export(Some(ExportRegion::Bars), None, Some(1), Some(2)),
        &state(),
        "from_bar",
    );
    // The loop region of the loop's export has to exist.
    invalid(
        &export(Some(ExportRegion::Loop), None, None, None),
        &arranged,
        "region",
    );
    // A sample rate a file cannot have.
    for rate in [0, 8_000, 48_001, 192_000] {
        invalid(
            &export(None, Some(rate), None, None),
            &arranged,
            "sample_rate",
        );
    }
    // The three rates a file can have.
    for rate in [44_100, 48_000, 96_000] {
        check(&export(None, Some(rate), None, None), &arranged, &context()).unwrap();
    }
    // Bars: both or neither, in order, counted from 1, and with the bars region only.
    let bars = |from, to| export(Some(ExportRegion::Bars), None, from, to);
    invalid(&bars(None, None), &arranged, "from_bar");
    invalid(&bars(Some(2), None), &arranged, "from_bar");
    invalid(&bars(Some(0), Some(2)), &arranged, "from_bar");
    invalid(&bars(Some(3), Some(2)), &arranged, "to_bar");
    invalid(&export(None, None, Some(1), Some(2)), &arranged, "region");
    invalid(
        &export(Some(ExportRegion::Loop), None, Some(1), Some(2)),
        &arranged,
        "region",
    );
    // The fixture's arrangement ends in bar 3 (11 520 ticks): from bar 4 there is nothing.
    invalid(&bars(Some(4), Some(5)), &arranged, "from_bar");
    check(&bars(Some(3), Some(9)), &arranged, &context()).unwrap();
    check(&bars(Some(1), Some(1)), &arranged, &context()).unwrap();
    // A bar so far that the export would last for days is a limit, not a failure to encode.
    let err = check_refusal(&bars(Some(1), Some(u32::MAX)), &arranged, &context()).unwrap();
    assert_eq!(err.code(), "limit");
}

#[test]
fn a_range_of_bars_is_rendered_after_a_lead_in_of_two_bars_and_the_song_without_one() {
    use commands::export::{ExportSettings, LEAD_IN_BARS, job, plan};
    use engine::msg::{ControlMsg, Header};
    let arranged = arrangement_examples::fx().state;
    let at = |from: u32, to: u32, rate: u32| ExportSettings {
        region: ExportRegion::Bars,
        from_bar: Some(from),
        to_bar: Some(to),
        sample_rate: rate,
        ..ExportSettings::default()
    };
    // 120 BPM in 4/4: a bar is 3840 ticks, 2 s. Bars 1 and 2 have the song's start as their
    // lead-in (none for bar 1, one bar for bar 2); from bar 3 it is two bars.
    for (from, lead_in_bars, rate) in [(1u32, 0i64, 48_000u32), (2, 1, 48_000), (3, 2, 44_100)] {
        let p = plan(&arranged.project, at(from, 3, rate)).unwrap();
        assert_eq!(LEAD_IN_BARS, 2);
        assert_eq!(p.start_tick, ::project::Tick(i64::from(from - 1) * 3840));
        assert_eq!(
            p.lead_in_tick,
            ::project::Tick((i64::from(from - 1) - lead_in_bars) * 3840)
        );
        assert_eq!(
            p.lead_in_frames,
            (lead_in_bars * 2 * i64::from(rate)) as u64
        );
        // The job plays from the lead-in.
        let j = job(&arranged.project, &arranged.session, at(from, 3, rate)).unwrap();
        let header = Header::decode(&j.start, 1).unwrap();
        let play = ControlMsg::decode(&header, &j.start[engine::msg::HEADER_BYTES..]).unwrap();
        assert_eq!(
            play,
            ControlMsg::Play {
                from: p.lead_in_tick
            }
        );
    }
    // The song starts at bar 1 and the loop region at its start: no lead-in.
    let song = plan(&arranged.project, ExportSettings::default()).unwrap();
    assert_eq!(
        (song.lead_in_tick, song.lead_in_frames),
        (song.start_tick, 0)
    );
    let looped = transport_examples::with_region();
    let region = plan(
        &looped.project,
        ExportSettings {
            region: ExportRegion::Loop,
            ..ExportSettings::default()
        },
    )
    .unwrap();
    assert_eq!(
        (region.lead_in_tick, region.lead_in_frames),
        (region.start_tick, 0)
    );
}

#[test]
fn an_export_of_more_than_thirty_minutes_is_a_limit_not_a_bug_of_the_caller() {
    // 1 000 bars at 120 BPM in 4/4 are 2 000 s: more than the 1 800 s the export takes.
    let arranged = arrangement_examples::fx().state;
    let command = Command::Project(project::Command::ExportAudio {
        region: Some(ExportRegion::Bars),
        bit_depth: None,
        sample_rate: None,
        from_bar: Some(1),
        to_bar: Some(1_000),
    });
    let mut long = arranged.clone();
    // The arrangement reaches that far (a placement is only a clip and its extent).
    let track = long.project.tracks.values_mut().next().unwrap();
    let placement = track.placements.values_mut().next().unwrap().clone();
    let far = ::project::Placement {
        start: ::project::Tick(1_000 * 3840 - 960),
        ..placement
    };
    track.placements.insert(
        ::project::PlacementId::generate(&mut ::project::IdGenerator::new(1, 7)),
        far,
    );
    let err = check_refusal(&command, &long, &context()).unwrap();
    assert!(
        matches!(err, CommandError::Limit { ref entity, max } if entity == "export seconds" && max == 1_800),
        "{err:?}"
    );
    assert_eq!(err.code(), "limit");
    // 900 bars are 1 800 s: the longest one that goes.
    let ok = Command::Project(project::Command::ExportAudio {
        region: Some(ExportRegion::Bars),
        bit_depth: None,
        sample_rate: None,
        from_bar: Some(1),
        to_bar: Some(900),
    });
    check(&ok, &long, &context()).unwrap();
}

#[test]
fn a_refused_command_leaves_the_state_untouched() {
    let empty = Command::Project(project::Command::Rename { name: "   ".into() });
    let err = check_refusal(&empty, &state(), &context()).unwrap();
    assert_eq!(err.code(), "invalid");
    assert!(matches!(err, CommandError::Invalid { ref field, .. } if field == "name"));
    let long = Command::Project(project::Command::Rename {
        name: "x".repeat(project::MAX_NAME_CHARS + 1),
    });
    check_refusal(&long, &state(), &context()).unwrap();
    let max = Command::Project(project::Command::Rename {
        name: "é".repeat(project::MAX_NAME_CHARS),
    });
    check(&max, &state(), &context()).unwrap();
}

#[test]
fn rename_undo_is_exact_from_the_examples_state_and_at_the_boundaries() {
    let rename = |name: &str| Command::Project(project::Command::Rename { name: name.into() });
    check(&rename("Demo"), &state(), &context()).unwrap();
    let mut boundary = state();
    boundary.project.name = "x".repeat(project::MAX_NAME_CHARS);
    check(&rename("Demo"), &boundary, &context()).unwrap();
    check(&rename("  padded  "), &state(), &context()).unwrap();
}

#[test]
fn rename_to_the_current_name_changes_nothing_and_undoes_nothing() {
    let mut s = state();
    let outcome = Command::Project(project::Command::Rename {
        name: " Untitled ".into(),
    })
    .apply(&mut s, &mut context())
    .unwrap();
    assert_eq!(s, state());
    assert_eq!(outcome.undo, commands::Undo::None);
    assert!(outcome.events.is_empty());
    assert_eq!(
        outcome.output,
        Output::Project(project::Output::Rename {
            previous: "Untitled".into()
        })
    );
}

#[test]
fn rename_trims_reports_the_previous_name_and_its_inverse_restores_it() {
    let mut s = state();
    let mut c = context();
    let outcome = Command::Project(project::Command::Rename {
        name: "  Demo  ".into(),
    })
    .apply(&mut s, &mut c)
    .unwrap();
    assert_eq!(s.project.name, "Demo");
    assert_eq!(
        outcome.output,
        Output::Project(project::Output::Rename {
            previous: "Untitled".into()
        })
    );
    assert_eq!(
        outcome.events,
        [ProjectEvent::ProjectRenamed {
            name: "Demo".into()
        }]
    );
    assert_eq!(
        outcome.meta_of_undo(),
        Some(Meta {
            name: "project.rename",
            kind: Kind::Edit,
            undo: UndoKind::Inverse,
            destructive: false
        })
    );
}

/// Reads the inverse's metadata, if any.
trait UndoMeta {
    fn meta_of_undo(&self) -> Option<Meta>;
}

impl UndoMeta for commands::Outcome {
    fn meta_of_undo(&self) -> Option<Meta> {
        match &self.undo {
            commands::Undo::Inverse(c) => Some(c.meta()),
            commands::Undo::None => None,
        }
    }
}

#[test]
fn select_track_is_session_only_and_reports_the_previous_selection() {
    let mut s = fixture().state;
    let project = s.project.clone();
    let track = fixture().track;
    let mut c = context();
    let select = Command::View(view::Command::SelectTrack {
        track: Some(track.clone()),
    });
    let first = select.apply(&mut s, &mut c).unwrap();
    assert_eq!(s.session.selected_track, Some(track.clone()));
    assert_eq!(s.project, project);
    assert_eq!(
        first.output,
        Output::View(view::Output::SelectTrack { previous: None })
    );
    let second = Command::View(view::Command::SelectTrack { track: None })
        .apply(&mut s, &mut c)
        .unwrap();
    assert_eq!(
        second.output,
        Output::View(view::Output::SelectTrack {
            previous: Some(track.clone())
        })
    );
    assert_eq!(s.session.selected_track, None);
    assert_eq!(second.events, [ProjectEvent::TrackSelected { track: None }]);
}

/// `view.show_device` (#1141): selects the track like `view.select_track`, session only, and is
/// refused unless the device is in that track's own chain.
#[test]
fn show_device_selects_its_track_and_checks_the_pair() {
    let f = fixture();
    let mut s = f.state.clone();
    let project = s.project.clone();
    let mut c = context();
    let show = |track: &::project::TrackId, device: &::project::DeviceId| {
        Command::View(view::Command::ShowDevice {
            track: track.clone(),
            device: device.clone(),
        })
    };
    let first = show(&f.track, &f.device).apply(&mut s, &mut c).unwrap();
    assert_eq!(s.session.selected_track, Some(f.track.clone()));
    assert_eq!(s.project, project);
    assert_eq!(
        first.output,
        Output::View(view::Output::ShowDevice { previous: None })
    );
    assert_eq!(
        first.events,
        [ProjectEvent::TrackSelected {
            track: Some(f.track.clone())
        }]
    );
    assert!(matches!(first.undo, commands::Undo::None));
    // Again: still applied, the previous selection is itself.
    let again = show(&f.track, &f.device).apply(&mut s, &mut c).unwrap();
    assert_eq!(
        again.output,
        Output::View(view::Output::ShowDevice {
            previous: Some(f.track.clone())
        })
    );
    // A refusal changes nothing.
    let mut other = f.state.clone();
    let before = other.session.selected_track.clone();
    let ghost_device = ::project::DeviceId::parse("01ARZ3NDEKTSV4RRFFQ69G5FAW").unwrap();
    let ghost_track = ::project::TrackId::parse("01ARZ3NDEKTSV4RRFFQ69G5FAX").unwrap();
    for (command, entity) in [
        (show(&f.track, &ghost_device), "device"),
        (show(&ghost_track, &f.device), "track"),
    ] {
        match command.apply(&mut other, &mut c) {
            Err(commands::CommandError::NotFound { entity: e, .. }) => assert_eq!(e, entity),
            other => panic!("{other:?}"),
        }
        assert_eq!(other.session.selected_track, before);
    }
}

/// `view.fold_track` (#198): session only, live, one event per track that changes, every
/// track with `null`, and a stale id can be unfolded but not folded.
#[test]
fn fold_track_is_session_only_and_reports_what_changed() {
    use serde_json::json;
    let fold = |track: Option<&::project::TrackId>, folded: bool| {
        Command::View(view::Command::FoldTrack {
            track: track.cloned(),
            folded,
        })
    };
    let changed = |output: &Output| match output {
        Output::View(view::Output::FoldTrack { changed }) => changed.clone(),
        other => panic!("{other:?}"),
    };
    let mut s = fixture().state;
    let mut c = context();
    let a = fixture().track;
    serde_json::from_value::<Command>(json!({"type": "track.create", "kind": "audio"}))
        .unwrap()
        .apply(&mut s, &mut c)
        .unwrap();
    let order: Vec<_> = s
        .project
        .tracks_in_order()
        .into_iter()
        .map(|(id, _)| id.clone())
        .collect();
    let (project, history) = (s.project.clone(), s.history.clone());

    let out = fold(Some(&a), true).apply(&mut s, &mut c).unwrap();
    assert_eq!(changed(&out.output), std::slice::from_ref(&a));
    assert_eq!(
        out.events,
        [ProjectEvent::TrackFolded {
            track: a.clone(),
            folded: true
        }]
    );
    assert!(out.events.iter().all(|e| !e.changes_project()));
    assert!(matches!(out.undo, commands::Undo::None) && out.control.is_empty());
    assert_eq!(s.session.folded, [a.clone()].into());
    // Again: nothing changes, nothing is said.
    let again = fold(Some(&a), true).apply(&mut s, &mut c).unwrap();
    assert!(changed(&again.output).is_empty() && again.events.is_empty());
    // Every track, in track order: those not folded yet.
    let all = fold(None, true).apply(&mut s, &mut c).unwrap();
    assert_eq!(changed(&all.output).len(), order.len() - 1);
    assert_eq!(all.events.len(), order.len() - 1);
    assert_eq!(s.session.folded, order.iter().cloned().collect());
    let none = fold(None, false).apply(&mut s, &mut c).unwrap();
    assert_eq!(changed(&none.output), order);
    assert!(s.session.folded.is_empty());

    // An unknown track is refused, and nothing changes; a stale id can be cleared.
    let mut ids = ::project::IdGenerator::new(1_730_000_000_000, 77);
    let ghost = ::project::TrackId::generate(&mut ids);
    let mut code = |track: &::project::TrackId, folded: bool, s: &mut commands::State| {
        fold(Some(track), folded)
            .apply(s, &mut c)
            .unwrap_err()
            .code()
            .to_owned()
    };
    assert_eq!(code(&ghost, true, &mut s), "not_found");
    assert_eq!(code(&ghost, false, &mut s), "not_found");
    s.session.folded.insert(ghost.clone());
    assert_eq!(code(&ghost, true, &mut s), "not_found");
    let cleared = fold(Some(&ghost), false).apply(&mut s, &mut c).unwrap();
    assert_eq!(changed(&cleared.output), std::slice::from_ref(&ghost));
    s.session.folded.insert(ghost.clone());
    fold(None, false).apply(&mut s, &mut c).unwrap();
    assert!(s.session.folded.is_empty(), "every stale id goes too");
    assert_eq!((&s.project, &s.history), (&project, &history));

    // No track at all: accepted, nothing to do.
    let mut empty = commands::testing::state();
    empty.project.tracks.clear();
    let out = fold(None, true).apply(&mut empty, &mut c).unwrap();
    assert!(changed(&out.output).is_empty() && out.events.is_empty());

    let tool = catalog()
        .into_iter()
        .find(|t| t.name == "view.fold_track")
        .expect("a tool for view.fold_track");
    assert_eq!(tool.kind, commands::Kind::Live);
    assert_eq!(tool.undo, commands::UndoKind::None);
    assert!(!tool.destructive);
    for word in ["every track", "not undoable", "automation", "not_found"] {
        assert!(
            tool.description.contains(word),
            "{word}: {}",
            tool.description
        );
    }
    let valid = jsonschema::draft202012::new(&tool.input_schema).unwrap();
    assert!(valid.is_valid(&json!({ "track": a, "folded": true })));
    assert!(valid.is_valid(&json!({ "track": null, "folded": false })));
    for bad in [
        json!({ "folded": true }),
        json!({ "track": null }),
        json!({ "track": null, "folded": 1 }),
    ] {
        assert!(!valid.is_valid(&bad), "{bad}");
    }
    let missing = json!({"type": "view.fold_track", "folded": true});
    assert!(serde_json::from_value::<Command>(missing).is_err());
}

/// The second name the export dialog offers (#1083): the name a new one replaces, never the
/// same twice, cleared with the first.
#[test]
fn set_export_name_keeps_the_name_it_replaces() {
    let mut s = fixture().state;
    let mut c = context();
    let mut set = |s: &mut commands::State, name: Option<&str>| {
        Command::View(view::Command::SetExportName {
            name: name.map(str::to_owned),
            bars: false,
        })
        .apply(s, &mut c)
        .unwrap();
    };
    let names = |s: &commands::State| {
        (
            s.session.export_name.clone(),
            s.session.export_name_before.clone(),
        )
    };
    let pair = |a: &str, b: &str| (Some(a.to_owned()), Some(b.to_owned()));
    set(&mut s, Some("Song"));
    assert_eq!(names(&s), (Some("Song".to_owned()), None));
    set(&mut s, Some("Song - no lead"));
    set(&mut s, Some("Song - no lead"));
    assert_eq!(names(&s), pair("Song - no lead", "Song"));
    // Alternating: each export finds the other name as the second one.
    set(&mut s, Some("Song"));
    assert_eq!(names(&s), pair("Song", "Song - no lead"));
    set(&mut s, Some("Song - no lead"));
    assert_eq!(names(&s), pair("Song - no lead", "Song"));
    set(&mut s, None);
    assert_eq!(names(&s), (None, None));
}

/// The name of a range of bars is kept apart from the song's (#1083).
#[test]
fn set_export_name_for_bars_leaves_the_song_names_alone() {
    let mut s = fixture().state;
    let mut c = context();
    let mut set = |s: &mut commands::State, name: Option<&str>, bars: bool| {
        Command::View(view::Command::SetExportName {
            name: name.map(str::to_owned),
            bars,
        })
        .apply(s, &mut c)
        .unwrap()
    };
    set(&mut s, Some("Song"), false);
    let out = set(&mut s, Some("essai-nappe"), true);
    assert_eq!(
        out.events,
        [ProjectEvent::ExportNameChanged {
            name: Some("essai-nappe".into())
        }]
    );
    assert_eq!(s.session.export_name.as_deref(), Some("Song"));
    assert_eq!(s.session.export_name_before, None);
    assert_eq!(s.session.export_bars_name.as_deref(), Some("essai-nappe"));
    assert!(set(&mut s, Some("essai-nappe"), true).events.is_empty());
    set(&mut s, Some("Song 2"), false);
    assert_eq!(s.session.export_bars_name.as_deref(), Some("essai-nappe"));
    set(&mut s, None, true);
    assert_eq!(s.session.export_bars_name, None);
    assert_eq!(s.session.export_name.as_deref(), Some("Song 2"));
    // Not a name: refused for bars as for the song.
    let error = Command::View(view::Command::SetExportName {
        name: Some(String::new()),
        bars: true,
    })
    .apply(&mut s, &mut c)
    .unwrap_err();
    assert!(matches!(error, commands::CommandError::Invalid { .. }));
    // `bars` may be left out: it is the song's name then.
    let parsed: Command =
        serde_json::from_value(serde_json::json!({"type": "view.set_export_name", "name": "A"}))
            .unwrap();
    assert!(matches!(
        parsed,
        Command::View(view::Command::SetExportName { bars: false, .. })
    ));
}

/// `view.set_export_range` (#1083): session only, live, a well formed range or `null`, one
/// event per change, nothing in the project or the history.
#[test]
fn set_export_range_is_session_only_and_refuses_what_is_not_a_range() {
    use ::project::{ExportRange, ExportRangeKind};
    use serde_json::json;
    let set = |range: Option<ExportRange>| Command::View(view::Command::SetExportRange { range });
    let bars = |from, to| ExportRange {
        region: ExportRangeKind::Bars,
        from_bar: Some(from),
        to_bar: Some(to),
    };
    let mut s = fixture().state;
    let mut c = context();
    let (project, history) = (s.project.clone(), s.history.clone());

    let out = set(Some(bars(29, 32))).apply(&mut s, &mut c).unwrap();
    assert!(matches!(
        &out.output,
        Output::View(view::Output::SetExportRange { previous: None })
    ));
    assert_eq!(
        out.events,
        [ProjectEvent::ExportRangeChanged {
            range: Some(bars(29, 32))
        }]
    );
    assert!(out.events.iter().all(|e| !e.changes_project()));
    assert!(matches!(out.undo, commands::Undo::None) && out.control.is_empty());
    assert_eq!(s.session.export_range, Some(bars(29, 32)));
    // Again: nothing is said.
    let again = set(Some(bars(29, 32))).apply(&mut s, &mut c).unwrap();
    assert!(again.events.is_empty());
    // Refused, and nothing changes.
    for bad in [
        bars(3, 2),
        bars(0, 2),
        ExportRange {
            region: ExportRangeKind::Bars,
            from_bar: Some(1),
            to_bar: None,
        },
        ExportRange {
            region: ExportRangeKind::Song,
            from_bar: Some(1),
            to_bar: Some(2),
        },
    ] {
        let error = set(Some(bad)).apply(&mut s, &mut c).unwrap_err();
        assert!(
            matches!(&error, commands::CommandError::Invalid { field, .. } if field == "range"),
            "{error:?}"
        );
    }
    assert_eq!(s.session.export_range, Some(bars(29, 32)));
    let loop_range = ExportRange {
        region: ExportRangeKind::Loop,
        from_bar: None,
        to_bar: None,
    };
    set(Some(loop_range)).apply(&mut s, &mut c).unwrap();
    assert_eq!(s.session.export_range, Some(loop_range));
    set(None).apply(&mut s, &mut c).unwrap();
    assert_eq!(s.session.export_range, None);
    assert_eq!((&s.project, &s.history), (&project, &history));

    let tool = catalog()
        .into_iter()
        .find(|t| t.name == "view.set_export_range")
        .expect("a tool for view.set_export_range");
    assert_eq!(tool.kind, commands::Kind::Live);
    assert_eq!(tool.undo, commands::UndoKind::None);
    assert!(!tool.destructive);
    for word in ["export dialog", "not undoable", "null"] {
        assert!(
            tool.description.contains(word),
            "{word}: {}",
            tool.description
        );
    }
    let valid = jsonschema::draft202012::new(&tool.input_schema).unwrap();
    assert!(valid.is_valid(&json!({ "range": null })));
    assert!(valid.is_valid(&json!({ "range": { "region": "song" } })));
    assert!(valid.is_valid(&json!({ "range": { "region": "bars", "from_bar": 1, "to_bar": 4 } })));
    for bad in [
        json!({}),
        json!({ "range": 3 }),
        json!({ "range": { "region": "everything" } }),
        json!({ "range": { "region": "song", "extra": 1 } }),
    ] {
        assert!(!valid.is_valid(&bad), "{bad}");
        let mut command = bad.clone();
        command["type"] = json!("view.set_export_range");
        assert!(serde_json::from_value::<Command>(command).is_err(), "{bad}");
    }
}

/// `view.set_export_name` (#1078): session only, live, a valid name or `null`, one event per
/// change, nothing in the project or the history.
#[test]
fn set_export_name_is_session_only_and_refuses_what_is_not_a_name() {
    use serde_json::json;
    let set = |name: Option<&str>| {
        Command::View(view::Command::SetExportName {
            name: name.map(str::to_owned),
            bars: false,
        })
    };
    let previous = |output: &Output| match output {
        Output::View(view::Output::SetExportName { previous }) => previous.clone(),
        other => panic!("{other:?}"),
    };
    let mut s = fixture().state;
    let mut c = context();
    let (project, history) = (s.project.clone(), s.history.clone());
    assert_eq!(s.session.export_name, None);

    let out = set(Some("Mix 2")).apply(&mut s, &mut c).unwrap();
    assert_eq!(previous(&out.output), None);
    assert_eq!(
        out.events,
        [ProjectEvent::ExportNameChanged {
            name: Some("Mix 2".into())
        }]
    );
    assert!(out.events.iter().all(|e| !e.changes_project()));
    assert!(matches!(out.undo, commands::Undo::None) && out.control.is_empty());
    assert_eq!(s.session.export_name.as_deref(), Some("Mix 2"));
    // Again: nothing changes, nothing is said.
    let again = set(Some("Mix 2")).apply(&mut s, &mut c).unwrap();
    assert_eq!(previous(&again.output).as_deref(), Some("Mix 2"));
    assert!(again.events.is_empty());
    // A name that is not one is refused and changes nothing.
    for bad in [String::new(), "x".repeat(101), "a\nb".to_owned()] {
        let error = set(Some(&bad)).apply(&mut s, &mut c).unwrap_err();
        assert!(
            matches!(&error, commands::CommandError::Invalid { field, .. } if field == "name"),
            "{error:?}"
        );
    }
    assert_eq!(s.session.export_name.as_deref(), Some("Mix 2"));
    // 100 characters are fine; `null` clears.
    set(Some(&"x".repeat(100))).apply(&mut s, &mut c).unwrap();
    let cleared = set(None).apply(&mut s, &mut c).unwrap();
    assert_eq!(previous(&cleared.output), Some("x".repeat(100)));
    assert_eq!(s.session.export_name, None);
    assert_eq!((&s.project, &s.history), (&project, &history));

    let tool = catalog()
        .into_iter()
        .find(|t| t.name == "view.set_export_name")
        .expect("a tool for view.set_export_name");
    assert_eq!(tool.kind, commands::Kind::Live);
    assert_eq!(tool.undo, commands::UndoKind::None);
    assert!(!tool.destructive);
    for word in ["export dialog", "not undoable", "null"] {
        assert!(
            tool.description.contains(word),
            "{word}: {}",
            tool.description
        );
    }
    let valid = jsonschema::draft202012::new(&tool.input_schema).unwrap();
    assert!(valid.is_valid(&json!({ "name": "Mix" })));
    assert!(valid.is_valid(&json!({ "name": null })));
    for bad in [json!({}), json!({ "name": 3 }), json!({ "name": ["a"] })] {
        assert!(!valid.is_valid(&bad), "{bad}");
        let mut command = bad.clone();
        command["type"] = json!("view.set_export_name");
        assert!(serde_json::from_value::<Command>(command).is_err(), "{bad}");
    }
}

/// `view.set_snap` (#194): session only, live, each view its own, the triplets refused in the
/// arrangement, one event per change, and `project.get` reads it back.
#[test]
fn set_snap_is_session_only_and_each_view_has_its_own() {
    use ::project::{SnapSetting, SnapSettings};
    use serde_json::json;
    use view::SnapView;
    let set =
        |view: SnapView, snap: SnapSetting| Command::View(view::Command::SetSnap { view, snap });
    let previous = |output: &Output| match output {
        Output::View(view::Output::SetSnap { previous }) => *previous,
        other => panic!("{other:?}"),
    };
    let mut s = fixture().state;
    let mut c = context();
    let (project, history) = (s.project.clone(), s.history.clone());
    assert_eq!(s.session.snap, SnapSettings::default());

    let out = set(SnapView::Arrangement, SnapSetting::HalfBar)
        .apply(&mut s, &mut c)
        .unwrap();
    assert_eq!(previous(&out.output), SnapSetting::Auto);
    assert_eq!(
        out.events,
        [ProjectEvent::SnapChanged {
            view: SnapView::Arrangement,
            snap: SnapSetting::HalfBar
        }]
    );
    assert!(out.events.iter().all(|e| !e.changes_project()));
    assert!(matches!(out.undo, commands::Undo::None) && out.control.is_empty());
    // Again: nothing changes, nothing is said. The other view keeps its own.
    let again = set(SnapView::Arrangement, SnapSetting::HalfBar)
        .apply(&mut s, &mut c)
        .unwrap();
    assert_eq!(previous(&again.output), SnapSetting::HalfBar);
    assert!(again.events.is_empty());
    set(SnapView::PianoRoll, SnapSetting::SixteenthTriplet)
        .apply(&mut s, &mut c)
        .unwrap();
    let held = SnapSettings {
        arrangement: SnapSetting::HalfBar,
        piano_roll: SnapSetting::SixteenthTriplet,
    };
    assert_eq!(s.session.snap, held);

    // A triplet in the arrangement is refused and changes nothing.
    for triplet in [SnapSetting::EighthTriplet, SnapSetting::SixteenthTriplet] {
        let error = set(SnapView::Arrangement, triplet)
            .apply(&mut s, &mut c)
            .unwrap_err();
        assert!(
            matches!(&error, commands::CommandError::Invalid { field, .. } if field == "snap"),
            "{error:?}"
        );
    }
    assert_eq!(s.session.snap, held);
    assert_eq!((&s.project, &s.history), (&project, &history));

    let got = serde_json::from_value::<Command>(json!({"type": "project.get"}))
        .unwrap()
        .apply(&mut s, &mut c)
        .unwrap();
    let got = serde_json::to_value(&got.output).unwrap();
    assert_eq!(
        got["snap"],
        json!({"arrangement": "half-bar", "piano_roll": "sixteenth-triplet"})
    );

    let tool = catalog()
        .into_iter()
        .find(|t| t.name == "view.set_snap")
        .expect("a tool for view.set_snap");
    assert_eq!(tool.kind, commands::Kind::Live);
    assert_eq!(tool.undo, commands::UndoKind::None);
    assert!(!tool.destructive);
    for word in ["auto", "half-bar", "eighth-triplet", "not undoable"] {
        assert!(
            tool.description.contains(word),
            "{word}: {}",
            tool.description
        );
    }
    let valid = jsonschema::draft202012::new(&tool.input_schema).unwrap();
    assert!(valid.is_valid(&json!({ "view": "arrangement", "snap": "half-bar" })));
    assert!(valid.is_valid(&json!({ "view": "piano_roll", "snap": "off" })));
    for bad in [
        json!({ "snap": "bar" }),
        json!({ "view": "arrangement" }),
        json!({ "view": "grid", "snap": "bar" }),
        json!({ "view": "arrangement", "snap": "third" }),
        json!({ "view": "arrangement", "snap": null }),
    ] {
        assert!(!valid.is_valid(&bad), "{bad}");
        let mut command = bad.clone();
        command["type"] = json!("view.set_snap");
        assert!(serde_json::from_value::<Command>(command).is_err(), "{bad}");
    }
}

/// A deleted track leaves nothing in the session, and its undo brings it back unfolded.
#[test]
fn deleting_a_folded_track_clears_the_fold_and_undo_does_not_bring_it_back() {
    let f = fixture();
    let mut s = f.state;
    let mut c = context();
    s.session.folded.insert(f.track.clone());
    let delete = Command::Track(commands::track::Command::Delete {
        track: f.track.clone(),
    });
    let out = delete.apply(&mut s, &mut c).unwrap();
    assert!(s.session.folded.is_empty());
    assert!(out.events.contains(&ProjectEvent::TrackFolded {
        track: f.track.clone(),
        folded: false
    }));
    let commands::Undo::Inverse(inverse) = out.undo else {
        panic!("an inverse")
    };
    inverse.apply(&mut s, &mut c).unwrap();
    assert!(s.project.tracks.contains_key(&f.track));
    assert!(s.session.folded.is_empty());
}

/// The fold is readable by an agent: the track list says it.
#[test]
fn the_track_list_says_which_tracks_are_folded() {
    use serde_json::json;
    let f = fixture();
    let mut s = f.state;
    let mut c = context();
    let list = |s: &mut commands::State, c: &mut commands::Context| {
        let query: Command = serde_json::from_value(json!({"type": "track.list"})).unwrap();
        let output = serde_json::to_value(query.apply(s, c).unwrap().output).unwrap();
        output["tracks"][0]["folded"].clone()
    };
    assert_eq!(list(&mut s, &mut c), json!(false));
    s.session.folded.insert(f.track.clone());
    assert_eq!(list(&mut s, &mut c), json!(true));
}

/// `view.set_theme` (#687): the page keeps the theme, so the command changes nothing here;
/// its tool says what it takes, is live, never undoable nor destructive, and refuses any
/// other theme.
#[test]
fn set_theme_is_live_changes_nothing_and_takes_the_three_themes() {
    use serde_json::json;
    let mut s = fixture().state;
    let before = s.clone();
    let mut c = context();
    for theme in [view::Theme::System, view::Theme::Dark, view::Theme::Light] {
        let out = Command::View(view::Command::SetTheme { theme })
            .apply(&mut s, &mut c)
            .unwrap();
        assert_eq!(out.output, Output::View(view::Output::SetTheme {}));
        assert!(matches!(out.undo, commands::Undo::None));
        assert!(out.events.is_empty() && out.control.is_empty());
    }
    assert_eq!(s.project, before.project);
    assert_eq!(s.session, before.session);

    let tool = catalog()
        .into_iter()
        .find(|t| t.name == "view.set_theme")
        .expect("a tool for view.set_theme");
    assert_eq!(tool.kind, commands::Kind::Live);
    assert_eq!(tool.undo, commands::UndoKind::None);
    assert!(!tool.destructive);
    for word in ["dark", "light", "system", "default", "not undoable"] {
        assert!(
            tool.description.contains(word),
            "{word}: {}",
            tool.description
        );
    }
    let valid = jsonschema::draft202012::new(&tool.input_schema).unwrap();
    for theme in ["system", "dark", "light"] {
        assert!(valid.is_valid(&json!({ "theme": theme })), "{theme}");
    }
    for bad in [
        json!({ "theme": "sepia" }),
        json!({ "theme": null }),
        json!({}),
    ] {
        assert!(!valid.is_valid(&bad), "{bad}");
    }
    assert!(
        serde_json::from_value::<Command>(json!({"type": "view.set_theme", "theme": "sepia"}))
            .is_err()
    );
}

#[test]
fn authors_serialize_as_user_or_agent_name() {
    let user: Author = serde_json::from_str(r#""user""#).unwrap();
    assert_eq!(user, Author::User);
    let agent: Author = serde_json::from_str(r#""agent:claude""#).unwrap();
    assert_eq!(
        agent,
        Author::Agent {
            name: "claude".into()
        }
    );
    assert_eq!(serde_json::to_string(&agent).unwrap(), r#""agent:claude""#);
    assert!(serde_json::from_str::<Author>(r#""agent:""#).is_err());
    assert!(serde_json::from_str::<Author>(r#""robot""#).is_err());
}

#[test]
fn errors_carry_a_stable_code() {
    let err = CommandError::NotFound {
        entity: "track".into(),
        id: TRACK.into(),
    };
    let json = serde_json::to_value(&err).unwrap();
    assert_eq!(json["code"], "not_found");
    assert_eq!(err.code(), "not_found");
    assert_eq!(err.to_string(), format!("track {TRACK} not found"));
}

#[test]
fn the_examples_project_id_never_meets_a_generated_id() {
    // The examples' state and context are seeded apart: the ids the commands generate
    // never collide with the project's own id (one id space per project).
    let project = state().project.id.0;
    let mut ctx = context();
    for _ in 0..1000 {
        assert_ne!(ctx.ids.next_id(), project);
    }
}

#[test]
fn live_and_device_refusals_leave_the_state_untouched() {
    let f = fixture();
    let s = &f.state;
    let unknown = track();
    let refused = |c: Command, code: &str| {
        let err = check_refusal(&c, s, &context()).unwrap();
        assert_eq!(err.code(), code, "{}: {err}", c.name());
    };
    refused(
        Command::Live(live::Command::NoteOn {
            track: unknown.clone(),
            note: 60,
            velocity: 1,
        }),
        "not_found",
    );
    refused(
        Command::Live(live::Command::NoteOff {
            track: unknown,
            note: 60,
        }),
        "not_found",
    );
    for (note, velocity) in [(128, 1), (60, 128)] {
        refused(
            Command::Live(live::Command::NoteOn {
                track: f.track.clone(),
                note,
                velocity,
            }),
            "invalid",
        );
    }
    refused(
        Command::Live(live::Command::NoteOff {
            track: f.track.clone(),
            note: 128,
        }),
        "invalid",
    );
    let set = |device: ::project::DeviceId, param: &str, value: f64| {
        Command::Device(device::Command::SetParam {
            device,
            param: param.into(),
            value,
        })
    };
    let missing = ::project::DeviceId::parse(TRACK).unwrap();
    refused(set(missing, "attack", 0.1), "not_found");
    refused(set(f.device.clone(), "cutoff", 0.1), "not_found");
    for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        refused(set(f.device.clone(), "attack", value), "invalid");
    }
}

#[test]
fn set_param_to_the_current_value_changes_nothing() {
    let f = fixture();
    let mut s = f.state.clone();
    let current = device::param_defaults()
        .into_iter()
        .find(|(n, _)| *n == "gain")
        .map(|(_, v)| f64::from(v))
        .unwrap();
    let out = Command::Device(device::Command::SetParam {
        device: f.device.clone(),
        param: "gain".into(),
        value: current,
    })
    .apply(&mut s, &mut context())
    .unwrap();
    assert_eq!(s, f.state);
    assert_eq!(out.undo, commands::Undo::None);
    assert!(out.events.is_empty());
}

#[test]
fn every_synth_parameter_has_a_unique_engine_id_and_its_serde_name() {
    let ids = device::param_ids();
    assert_eq!(ids.len(), device::SynthParam::ALL.len());
    for (param, (name, id)) in device::SynthParam::ALL.iter().zip(&ids) {
        assert_eq!(serde_json::to_value(param).unwrap(), *name);
        assert_eq!(device::SynthParam::from_name(name), Some(*param));
        assert_eq!(engine::Param::from_id(*id), Some(param.to_engine()));
    }
    let mut unique: Vec<_> = ids.iter().map(|(_, id)| id).collect();
    unique.sort();
    unique.dedup();
    assert_eq!(unique.len(), ids.len());
    assert_eq!(device::SynthParam::from_name("cutoff"), None);
}

#[test]
fn midi_select_input_is_session_only() {
    let f = fixture();
    let mut s = f.state.clone();
    let c = Command::Midi(midi::Command::SelectInput {
        id: Some("in-1".into()),
    });
    let out = c.apply(&mut s, &mut context()).unwrap();
    assert_eq!(s.session.midi_input.as_deref(), Some("in-1"));
    assert_eq!(s.project, f.state.project);
    assert_eq!(
        out.events,
        [ProjectEvent::MidiInputSelected {
            id: Some("in-1".into())
        }]
    );
    // The same input again: nothing to tell.
    assert!(c.apply(&mut s, &mut context()).unwrap().events.is_empty());
    // `id` may be left out, as in v1.
    assert_eq!(
        parse(r#"{"type":"midi.select_input"}"#).unwrap(),
        Command::Midi(midi::Command::SelectInput { id: None })
    );
}

#[test]
fn stored_project_commands_name_something_the_page_can_look_up() {
    let named = |value: &str| {
        [
            Command::Project(project::Command::OpenRecent { id: value.into() }),
            Command::Project(project::Command::OpenBrowserProject { dir: value.into() }),
            Command::Project(project::Command::DeleteBrowserProject { dir: value.into() }),
        ]
    };
    for command in named("") {
        let err = check_refusal(&command, &state(), &context()).unwrap();
        assert_eq!(err.code(), "invalid", "{}", command.name());
    }
    for command in named(&"x".repeat(129)) {
        let err = check_refusal(&command, &state(), &context()).unwrap();
        assert!(
            matches!(err, CommandError::Invalid { ref message, .. } if message.contains("128")),
            "{}: {err}",
            command.name()
        );
    }
    // The page's own identifiers (a UUID) and the longest name accepted pass.
    for value in [
        "3f2b8c1e-0a52-4c3d-9b7e-1d2f4a6b8c0e".to_owned(),
        "é".repeat(128),
    ] {
        for command in named(&value) {
            check(&command, &state(), &context()).unwrap();
        }
    }
    // The field named in the refusal is the one the command has.
    let id = Command::Project(project::Command::OpenRecent { id: String::new() });
    let err = check_refusal(&id, &state(), &context()).unwrap();
    assert!(matches!(err, CommandError::Invalid { ref field, .. } if field == "id"));
    let dir = Command::Project(project::Command::OpenBrowserProject { dir: String::new() });
    let err = check_refusal(&dir, &state(), &context()).unwrap();
    assert!(matches!(err, CommandError::Invalid { ref field, .. } if field == "dir"));
}

#[test]
fn open_url_takes_https_or_this_computer_and_refuses_everything_else() {
    // The two commands that hand the page a link to download check it the same way (#664).
    let audio = crate::clip_examples::fx();
    let pack = |url: &str| {
        (
            Command::Project(project::Command::OpenUrl {
                url: url.to_owned(),
            }),
            state(),
        )
    };
    let clip = |url: &str| {
        (
            Command::Clip(clip::Command::ImportAudioUrl {
                track: audio.audio_track.clone(),
                url: url.to_owned(),
            }),
            audio.state.clone(),
        )
    };
    let makers: [&LinkCall<'_>; 2] = [&pack, &clip];
    for open in makers {
        links_are_checked(open);
    }
}

/// A command that hands the page a link, with the state it runs from.
type LinkCall<'a> = dyn Fn(&str) -> (Command, State) + 'a;

fn links_are_checked(open: &LinkCall<'_>) {
    let check = |(command, state): (Command, State)| check(&command, &state, &context());
    let check_refusal =
        |(command, state): (Command, State)| check_refusal(&command, &state, &context());
    for url in [
        "https://cdn.jsdelivr.net/gh/sprkl/faulk-journey@main/tracks/a/project.faulkpack",
        "HTTPS://Example.org/song.faulkpack?v=2#top",
        "https://example.org:8443/a.faulkpack",
        "https://xn--bcher-kva.example/a.faulkpack",
        "http://localhost:5497/song.faulkpack",
        "http://LOCALHOST/song.faulkpack",
        "http://127.0.0.1:9/x",
        "http://[::1]:1/x",
        "http://localhost",
    ] {
        check(open(url)).unwrap_or_else(|e| panic!("{url}: {e}"));
    }
    let long = format!("https://example.org/{}", "a".repeat(2048));
    for url in [
        "",
        long.as_str(),
        "example.org/song.faulkpack",
        "//example.org/song.faulkpack",
        "ftp://example.org/song.faulkpack",
        "file:///C:/song.faulkpack",
        "javascript:alert(1)//://",
        "data:application/zip;base64,UEsDBA==",
        "blob:https://faulk.app/1234",
        "http://example.org/song.faulkpack",
        "http://localhost.example.org/song.faulkpack",
        "http://127.0.0.1.nip.io/song.faulkpack",
        "http://localhost@example.org/song.faulkpack",
        "https://user:secret@example.org/song.faulkpack",
        "http://example.org\\@localhost/song.faulkpack",
        "http://example.org#@localhost",
        "https:///song.faulkpack",
        "https://:443/song.faulkpack",
        "https://example.org:80a/song.faulkpack",
        "http://[::1/song.faulkpack",
        "http://[::1]x/song.faulkpack",
        "https://example.org/a song.faulkpack",
        " https://example.org/song.faulkpack",
        "https://example.org/song.faulkpack\n",
    ] {
        let err = check_refusal(open(url)).unwrap_or_else(|e| panic!("{url:?}: {e}"));
        assert!(
            matches!(err, CommandError::Invalid { ref field, .. } if field == "url"),
            "{url:?}: {err}"
        );
    }
    // The longest link accepted passes.
    let longest = format!("https://example.org/{}", "a".repeat(2048 - 20));
    assert_eq!(longest.chars().count(), 2048);
    check(open(&longest)).unwrap();
}

#[test]
fn a_command_that_can_lose_work_is_never_declared_destructive_and_says_the_page_asks() {
    // `Meta::check` allows `destructive` on an edit only, and these are live: the flag cannot
    // carry the guarantee, so the description does (the page asks, whoever sends the command).
    for name in [
        "project.delete_browser_project",
        "project.keep_mine",
        "project.load_folder_version",
    ] {
        let tool = catalog().into_iter().find(|t| t.name == name).unwrap();
        assert!(!tool.destructive, "{name}");
        let description = tool
            .description
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        assert!(
            description.contains("always asks the user to confirm"),
            "{name}: {description}"
        );
    }
}

/// Every `$ref` in `value`, at any depth (definitions included).
fn refs_in(value: &serde_json::Value, out: &mut Vec<String>) {
    match value {
        serde_json::Value::Object(map) => {
            for (key, v) in map {
                if let ("$ref", Some(r)) = (key.as_str(), v.as_str()) {
                    out.push(r.to_owned());
                }
                refs_in(v, out);
            }
        }
        serde_json::Value::Array(items) => items.iter().for_each(|v| refs_in(v, out)),
        _ => {}
    }
}

/// Whether `value` holds `key` as an object key at any depth.
fn has_key(value: &serde_json::Value, key: &str) -> bool {
    match value {
        serde_json::Value::Object(map) => map.iter().any(|(k, v)| k == key || has_key(v, key)),
        serde_json::Value::Array(items) => items.iter().any(|v| has_key(v, key)),
        _ => false,
    }
}

/// A tool's schema keeps only the definitions it reaches (#559): each of them unchanged, every
/// reference resolvable inside the tool's own schema, and none kept that nothing reaches. This
/// is what guarantees the trimmed schemas validate as before: a definition no reference reaches
/// cannot change a verdict, provided no keyword addresses one by another way (checked first).
#[test]
fn each_tool_schema_holds_exactly_the_definitions_it_references() {
    let roots = [
        ("input", commands::schema()),
        ("output", commands::output_schema()),
    ];
    for (what, root) in &roots {
        for key in [
            "$id",
            "$anchor",
            "$dynamicRef",
            "$dynamicAnchor",
            "$recursiveRef",
            "$recursiveAnchor",
        ] {
            assert!(!has_key(root, key), "{what} root uses {key}");
        }
        // Every reference names a whole definition, so resolving a name resolves the pointer.
        let mut all = Vec::new();
        refs_in(root, &mut all);
        assert!(!all.is_empty(), "{what}");
        for r in &all {
            let name = r
                .strip_prefix("#/$defs/")
                .unwrap_or_else(|| panic!("{what}: {r}"));
            assert!(
                !name.contains(['/', '~', '%']),
                "{what}: {r} is not a plain definition name"
            );
        }
    }
    let mut kept = 0;
    for tool in catalog() {
        for ((what, root), schema) in roots.iter().zip([&tool.input_schema, &tool.output_schema]) {
            let root_defs = root["$defs"].as_object().unwrap();
            let defs = schema
                .get("$defs")
                .map(|d| d.as_object().unwrap().clone())
                .unwrap_or_default();
            assert!(
                schema.get("$defs").is_none() || !defs.is_empty(),
                "{} {what}: an empty $defs",
                tool.name
            );
            for (name, def) in &defs {
                assert_eq!(
                    Some(def),
                    root_defs.get(name),
                    "{} {what}: {name} differs from the root's",
                    tool.name
                );
            }
            // Walk from the fields: what is reached must be exactly what is kept.
            let mut fields = schema.clone();
            fields.as_object_mut().unwrap().remove("$defs");
            let mut pending = Vec::new();
            refs_in(&fields, &mut pending);
            let mut reached = std::collections::BTreeSet::new();
            while let Some(r) = pending.pop() {
                let name = r.strip_prefix("#/$defs/").unwrap().to_owned();
                let def = defs
                    .get(&name)
                    .unwrap_or_else(|| panic!("{} {what}: {r} does not resolve", tool.name));
                if reached.insert(name) {
                    refs_in(def, &mut pending);
                }
            }
            assert_eq!(
                reached,
                defs.keys().cloned().collect(),
                "{} {what}: a kept definition nothing reaches",
                tool.name
            );
            kept += defs.len();
        }
    }
    assert!(kept > 100, "{kept}");
}

/// The instances to compare two schemas on: the example itself, then one unknown field added,
/// each required field removed, and each field replaced by a value of every JSON type.
fn mutations(instance: &serde_json::Value, schema: &serde_json::Value) -> Vec<serde_json::Value> {
    use serde_json::json;
    let object = instance.as_object().unwrap();
    let mut out = vec![instance.clone()];
    let mut extra = object.clone();
    extra.insert("x_unknown_field".into(), json!(1));
    out.push(extra.into());
    for required in schema["required"].as_array().into_iter().flatten() {
        let mut less = object.clone();
        less.remove(required.as_str().unwrap());
        out.push(less.into());
    }
    let others = [
        json!(null),
        json!(true),
        json!(-1),
        json!(0.5),
        json!("x"),
        json!([]),
        json!([1, "x"]),
        json!({}),
        json!({ "x_unknown_field": 1 }),
    ];
    for field in object.keys() {
        for other in &others {
            let mut changed = object.clone();
            changed.insert(field.clone(), other.clone());
            out.push(changed.into());
        }
    }
    out
}

/// A tool schema validates what it did when it carried the whole root `$defs` (before #559):
/// every example's input and output, and the variants of each that `mutations` builds, get the
/// same verdict from both through a JSON Schema 2020-12 validator (the draft schemars writes).
#[test]
fn trimmed_tool_schemas_validate_the_examples_as_the_whole_definitions_did() {
    let tools: std::collections::HashMap<String, commands::ToolSpec> =
        catalog().into_iter().map(|t| (t.name.clone(), t)).collect();
    let roots = [commands::schema(), commands::output_schema()];
    assert_eq!(
        roots[0]["$schema"], "https://json-schema.org/draft/2020-12/schema",
        "the validator below is pinned to draft 2020-12"
    );
    // The schema of a tool as `catalog` built it before #559: the same fields, every definition.
    let whole = |schema: &serde_json::Value, root: &serde_json::Value| {
        let mut s = schema.clone();
        s["$defs"] = root["$defs"].clone();
        s
    };
    let validator = |schema: &serde_json::Value| {
        jsonschema::draft202012::new(schema).unwrap_or_else(|e| panic!("{e}: {schema}"))
    };
    let mut cache = std::collections::HashMap::new();
    let (mut compared, mut refused) = (0, 0);
    let mut refused_examples = Vec::new();
    for (command, from) in examples() {
        let name = command.name();
        let tool = &tools[name];
        let outcome = command
            .apply(&mut from.clone(), &mut context_for(&command, &from))
            .unwrap();
        let mut input = serde_json::to_value(&command).unwrap();
        let mut output = serde_json::to_value(&outcome.output).unwrap();
        for value in [&mut input, &mut output] {
            value.as_object_mut().unwrap().remove("type");
        }
        let sides = [
            ("input", &input, &tool.input_schema, &roots[0]),
            ("output", &output, &tool.output_schema, &roots[1]),
        ];
        for (side, instance, schema, root) in sides {
            let (before, after) = cache
                .entry((name, side))
                .or_insert_with(|| (validator(&whole(schema, root)), validator(schema)));
            for (i, case) in mutations(instance, schema).into_iter().enumerate() {
                let verdict = before.is_valid(&case);
                assert_eq!(verdict, after.is_valid(&case), "{name} {side}: {case}");
                match i {
                    0 if !verdict => refused_examples.push((name, side)),
                    1 => assert!(!verdict, "{name} {side}: an unknown field passes: {case}"),
                    _ => {}
                }
                compared += 1;
                refused += usize::from(!verdict);
            }
        }
    }
    assert!(
        refused_examples.is_empty(),
        "examples their own tool schema refuses: {refused_examples:?}"
    );
    assert_eq!(cache.len(), 2 * tools.len(), "a tool without an example");
    println!("{compared} instances compared, {refused} refused by both schemas");
    assert!(
        refused > 1000 && compared - refused > 1000,
        "{compared} compared, {refused} refused"
    );
}

/// A required `Option` field takes `null` in the command, so its schema must too (#561):
/// the two tools that clear a value say `null` is valid, and a missing field is not.
#[test]
fn a_required_option_field_accepts_null_and_is_still_required() {
    use serde_json::json;
    let tools: std::collections::HashMap<String, commands::ToolSpec> =
        catalog().into_iter().map(|t| (t.name.clone(), t)).collect();
    for (name, field, value) in [
        ("view.select_track", "track", json!(track())),
        ("track.set_color", "color", json!("#ff8800")),
    ] {
        let schema = &tools[name].input_schema;
        let valid = jsonschema::draft202012::new(schema).unwrap();
        let mut instance = serde_json::Map::new();
        instance.insert("track".into(), json!(track()));
        instance.insert(field.into(), value);
        let mut instance: serde_json::Value = instance.into();
        assert!(valid.is_valid(&instance), "{name}: {instance}");
        instance[field] = json!(null);
        assert!(valid.is_valid(&instance), "{name} refuses null: {instance}");
        instance[field] = json!(5);
        assert!(!valid.is_valid(&instance), "{name} accepts 5: {instance}");
        instance.as_object_mut().unwrap().remove(field);
        assert!(
            !valid.is_valid(&instance),
            "{name}: a missing {field} passes"
        );
        assert!(
            schema["required"]
                .as_array()
                .unwrap()
                .contains(&json!(field)),
            "{name}: {field} is no longer required"
        );
    }
}

/// Whatever a command accepts as `null`, its tool schema accepts too (#561): every field of
/// every example is set to `null` in turn, and when the command still deserialises the schema
/// must validate it. This sees every required `Option` field of the catalog (the two that
/// `allow_null` fixes and the gains of the mixer and the transport), not the ones a list names.
#[test]
fn every_field_a_command_takes_as_null_is_nullable_in_its_schema() {
    let tools: std::collections::HashMap<String, commands::ToolSpec> =
        catalog().into_iter().map(|t| (t.name.clone(), t)).collect();
    let mut nullable = std::collections::BTreeSet::new();
    for (command, _) in examples() {
        let name = command.name();
        let valid = jsonschema::draft202012::new(&tools[name].input_schema).unwrap();
        let typed = serde_json::to_value(&command).unwrap();
        // The fields come from the schema, not from the example: one a `None` example omits counts.
        let fields: Vec<String> = tools[name].input_schema["properties"]
            .as_object()
            .unwrap()
            .keys()
            .filter(|k| *k != "type")
            .cloned()
            .collect();
        for field in &fields {
            let mut with_null = typed.clone();
            with_null[field] = serde_json::Value::Null;
            if serde_json::from_value::<Command>(with_null.clone()).is_err() {
                continue;
            }
            let mut input = with_null;
            input.as_object_mut().unwrap().remove("type");
            assert!(
                valid.is_valid(&input),
                "{name}: the command takes `{field}: null` but its schema refuses it"
            );
            nullable.insert((name, field.clone()));
        }
    }
    for expected in [
        ("view.select_track", "track"),
        ("track.set_color", "color"),
        ("arrangement.marker.set_color", "color"),
        ("mixer.set_volume", "gain_db"),
        ("mixer.set_master_volume", "gain_db"),
    ] {
        assert!(
            nullable.contains(&(expected.0, expected.1.to_owned())),
            "{expected:?} was not found among {nullable:?}"
        );
    }
}

/// The lanes of the first track and of the master, as an agent would create them.
fn with_one_lane_each(
    s: &mut commands::State,
    c: &mut commands::Context,
    track: &::project::TrackId,
) {
    use serde_json::json;
    for command in [
        json!({"type": "automation.lane.create", "track": track, "target": {"mixer": {"param": "gain"}}}),
        json!({"type": "automation.lane.create", "master": true, "target": {"mixer": {"param": "pan"}}}),
    ] {
        serde_json::from_value::<Command>(command)
            .unwrap()
            .apply(s, c)
            .unwrap();
    }
}

/// `view.set_lanes_open`, `view.fold_all_lanes` and `view.reopen_lanes` (#1114): session only,
/// live, one event with the whole state, nothing in the project nor the history.
#[test]
fn the_lanes_commands_are_session_only_and_report_what_changed() {
    use ::project::LaneOwner;
    let f = fixture();
    let mut s = f.state;
    let mut c = context();
    let a = f.track;
    with_one_lane_each(&mut s, &mut c, &a);
    let (own, master) = (LaneOwner::Track(a.clone()), LaneOwner::Master);
    let (project, history) = (s.project.clone(), s.history.clone());
    let set = |owner: &LaneOwner, open: bool| {
        Command::View(view::Command::SetLanesOpen {
            owner: owner.clone(),
            open,
        })
    };
    let fold_all = || Command::View(view::Command::FoldAllLanes {});
    let reopen = || Command::View(view::Command::ReopenLanes {});
    let changed = |o: &commands::Outcome| match &o.output {
        Output::View(view::Output::SetLanesOpen { changed }) => *changed,
        other => panic!("{other:?}"),
    };
    let closed_of = |o: &commands::Outcome| match &o.output {
        Output::View(view::Output::FoldAllLanes { closed }) => closed.clone(),
        other => panic!("{other:?}"),
    };

    // Open: one event with the whole state; again: nothing changes, nothing is said.
    let out = set(&own, true).apply(&mut s, &mut c).unwrap();
    assert!(changed(&out));
    assert_eq!(
        out.events,
        [ProjectEvent::LanesChanged {
            open: vec![own.clone()],
            closed: vec![]
        }]
    );
    assert!(out.events.iter().all(|e| !e.changes_project()));
    assert!(matches!(out.undo, commands::Undo::None) && out.control.is_empty());
    let again = set(&own, true).apply(&mut s, &mut c).unwrap();
    assert!(!changed(&again) && again.events.is_empty());
    set(&master, true).apply(&mut s, &mut c).unwrap();
    assert_eq!(s.session.lanes_open, [own.clone(), master.clone()].into());

    // Fold all: both owners close and are remembered, in track order, the master last.
    let out = fold_all().apply(&mut s, &mut c).unwrap();
    assert_eq!(closed_of(&out), vec![own.clone(), master.clone()]);
    assert!(s.session.lanes_open.is_empty());
    assert_eq!(s.session.lanes_closed, [own.clone(), master.clone()].into());
    // Nothing open: nothing changes, and what was remembered is kept.
    let none = fold_all().apply(&mut s, &mut c).unwrap();
    assert!(none.events.is_empty());
    assert_eq!(s.session.lanes_closed.len(), 2);
    // Opened by hand: "reopen" no longer owns it.
    set(&master, true).apply(&mut s, &mut c).unwrap();
    assert_eq!(s.session.lanes_closed, [own.clone()].into());
    let out = reopen().apply(&mut s, &mut c).unwrap();
    assert!(matches!(&out.output,
        Output::View(view::Output::ReopenLanes { opened }) if *opened == vec![own.clone()]));
    assert_eq!(s.session.lanes_open, [own.clone(), master.clone()].into());
    assert!(s.session.lanes_closed.is_empty());
    assert!(reopen().apply(&mut s, &mut c).unwrap().events.is_empty());

    // A folded track keeps its lanes open for its unfolding.
    s.session.folded.insert(a.clone());
    let out = fold_all().apply(&mut s, &mut c).unwrap();
    assert_eq!(closed_of(&out), vec![master.clone()]);
    assert_eq!(s.session.lanes_open, [own.clone()].into());
    // An owner with no lane is not closed.
    s.session.folded.clear();
    s.project.master_automation.clear();
    s.session.lanes_open.insert(master.clone());
    let out = fold_all().apply(&mut s, &mut c).unwrap();
    assert_eq!(closed_of(&out), vec![own.clone()]);
    assert!(s.session.lanes_open.contains(&master), "no lane: kept open");

    // Close one by hand; an unknown track is refused whatever it asks, a stale held one can be closed.
    set(&own, true).apply(&mut s, &mut c).unwrap();
    assert!(changed(&set(&own, false).apply(&mut s, &mut c).unwrap()));
    assert!(!changed(&set(&own, false).apply(&mut s, &mut c).unwrap()));
    let mut ids = ::project::IdGenerator::new(1_730_000_000_000, 78);
    let ghost = LaneOwner::Track(::project::TrackId::generate(&mut ids));
    for open in [true, false] {
        let err = set(&ghost, open).apply(&mut s, &mut c).unwrap_err();
        assert_eq!(err.code(), "not_found");
    }
    s.session.lanes_open.insert(ghost.clone());
    s.session.lanes_closed.insert(ghost.clone());
    assert!(changed(&set(&ghost, false).apply(&mut s, &mut c).unwrap()));
    // Fold all and reopen let the stale ones go.
    s.session.lanes_open.insert(ghost.clone());
    fold_all().apply(&mut s, &mut c).unwrap();
    assert!(!s.session.lanes_open.contains(&ghost) && !s.session.lanes_closed.contains(&ghost));
    s.session.lanes_closed.insert(ghost.clone());
    let out = reopen().apply(&mut s, &mut c).unwrap();
    assert!(!s.session.lanes_open.contains(&ghost));
    assert!(matches!(&out.output,
        Output::View(view::Output::ReopenLanes { opened }) if !opened.contains(&ghost)));

    assert_eq!((&s.project.tracks, &s.history), (&project.tracks, &history));
}

/// The state is read back by `project.get`, and a deleted track leaves it; its undo does not bring it back.
#[test]
fn deleting_a_track_clears_its_lanes_and_project_get_reads_them() {
    use ::project::LaneOwner;
    use serde_json::json;
    let f = fixture();
    let mut s = f.state;
    let mut c = context();
    s.session.lanes_open = [LaneOwner::Track(f.track.clone()), LaneOwner::Master].into();
    s.session.lanes_closed = [LaneOwner::Track(f.track.clone())].into();
    let get: Command = serde_json::from_value(json!({"type": "project.get"})).unwrap();
    let got = serde_json::to_value(get.apply(&mut s, &mut c).unwrap().output).unwrap();
    assert_eq!(got["lanes_open"], json!([{"track": f.track}, "master"]));

    let delete = Command::Track(commands::track::Command::Delete {
        track: f.track.clone(),
    });
    let out = delete.apply(&mut s, &mut c).unwrap();
    assert_eq!(s.session.lanes_open, [LaneOwner::Master].into());
    assert!(s.session.lanes_closed.is_empty());
    assert!(out.events.contains(&ProjectEvent::LanesChanged {
        open: vec![LaneOwner::Master],
        closed: vec![]
    }));
    let commands::Undo::Inverse(inverse) = out.undo else {
        panic!("an inverse")
    };
    inverse.apply(&mut s, &mut c).unwrap();
    assert_eq!(s.session.lanes_open, [LaneOwner::Master].into());
    assert!(s.session.lanes_closed.is_empty());
}

/// The tools of the three commands: live, not undoable, with a schema that takes an owner.
#[test]
fn the_lanes_tools_are_live_and_their_schemas_take_an_owner() {
    use serde_json::json;
    let a = fixture().track;
    for name in [
        "view.set_lanes_open",
        "view.fold_all_lanes",
        "view.reopen_lanes",
    ] {
        let tool = catalog()
            .into_iter()
            .find(|t| t.name == name)
            .unwrap_or_else(|| panic!("a tool for {name}"));
        assert_eq!(tool.kind, commands::Kind::Live);
        assert_eq!(tool.undo, commands::UndoKind::None);
        assert!(!tool.destructive);
        assert!(tool.description.contains("not undoable"), "{name}");
    }
    let tool = catalog()
        .into_iter()
        .find(|t| t.name == "view.set_lanes_open")
        .unwrap();
    let valid = jsonschema::draft202012::new(&tool.input_schema).unwrap();
    assert!(valid.is_valid(&json!({ "owner": "master", "open": true })));
    assert!(valid.is_valid(&json!({ "owner": { "track": a }, "open": false })));
    for bad in [
        json!({ "owner": "master" }),
        json!({ "open": true }),
        json!({ "owner": "everything", "open": true }),
        json!({ "owner": { "track": 3 }, "open": true }),
    ] {
        assert!(!valid.is_valid(&bad), "{bad}");
    }
}
