//! What the history says an entry acted on (#473): the names the panel's labels are built
//! from ("Mute Lead", "Delete 17 clips (Bass, Drums, Lead)"), read before the command
//! applies, merged across a group, kept by undo and redo.

use ::project::{PlacementId, Tick, TrackId};
use commands::clip::ClipTarget;
use commands::describe::Subject;
use commands::testing::{context, fixture};
use commands::{Command, Context, Output, State, arrangement, clip, history, mixer, run, track};

fn create_track(s: &mut State, ctx: &mut Context, name: &str) -> TrackId {
    let out = run(
        &Command::Track(track::Command::Create {
            kind: ::project::TrackKind::Midi,
            instrument: None,
            name: Some(name.into()),
            color: None,
        }),
        s,
        ctx,
    )
    .unwrap();
    let Output::Track(track::Output::Create { track, .. }) = out.output else {
        panic!()
    };
    track
}

fn placed_clip(s: &mut State, ctx: &mut Context, track: &TrackId, start: i64) -> PlacementId {
    let out = run(
        &Command::Clip(clip::Command::Create {
            track: track.clone(),
            at: ClipTarget::Arrangement { start: Tick(start) },
            length: None,
            name: None,
        }),
        s,
        ctx,
    )
    .unwrap();
    let Output::Clip(clip::Output::Create { placement, .. }) = out.output else {
        panic!()
    };
    placement.unwrap()
}

fn top(s: &State) -> (&'static str, Subject, u32) {
    let entry = s.history.undo.last().unwrap();
    (entry.name, entry.subject.clone().unwrap(), entry.others)
}

#[test]
fn a_mute_names_its_track_and_its_value() {
    let f = fixture();
    let mut s = f.state.clone();
    run(
        &Command::Mixer(mixer::Command::SetMute {
            track: f.track.clone(),
            mute: true,
        }),
        &mut s,
        &mut context(),
    )
    .unwrap();
    let (name, subject, others) = top(&s);
    assert_eq!(name, "mixer.set_mute");
    assert_eq!(subject.objects, ["Synth"]);
    assert_eq!(subject.on, Some(true));
    assert_eq!((subject.count, others), (1, 0));
    // The panel reads it from the view.
    let view = s.history.view();
    assert_eq!(view.undo.last().unwrap().subject, Some(subject));
}

#[test]
fn a_delete_of_many_placements_counts_them_and_names_their_tracks() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let mut all = Vec::new();
    for name in ["Bass", "Drums", "Lead"] {
        let t = create_track(&mut s, &mut ctx, name);
        for i in 0..3 {
            all.push(placed_clip(&mut s, &mut ctx, &t, i * 3840));
        }
    }
    // A created clip is named from the project after the command (it had no name before).
    let (name, subject, _) = top(&s);
    assert_eq!(name, "clip.create");
    assert_eq!(subject.objects, ["Lead 3"]);
    assert_eq!(subject.within, ["Lead"]);
    run(
        &Command::Arrangement(arrangement::Command::Delete {
            placements: all.clone(),
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let (name, subject, _) = top(&s);
    assert_eq!(name, "arrangement.delete");
    assert_eq!(subject.count, 9);
    assert_eq!(subject.within, ["Bass", "Drums", "Lead"]);
    assert_eq!(subject.objects.len(), 8, "at most eight names are kept");
    // Undo and redo keep the words with the entry.
    run(
        &Command::History(history::Command::Undo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(
        s.history.redo.last().unwrap().subject.as_ref(),
        Some(&subject)
    );
    run(
        &Command::History(history::Command::Redo {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(top(&s).1, subject);
}

#[test]
fn a_group_merges_the_commands_of_its_first_name_and_counts_the_others() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let bass = create_track(&mut s, &mut ctx, "Bass");
    let drums = create_track(&mut s, &mut ctx, "Drums");
    run(
        &Command::History(history::Command::BeginGroup {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    for t in [&bass, &drums, &f.track] {
        run(
            &Command::Mixer(mixer::Command::SetMute {
                track: t.clone(),
                mute: true,
            }),
            &mut s,
            &mut ctx,
        )
        .unwrap();
    }
    // An edit of another name joins the entry as one of its "others".
    run(
        &Command::Track(track::Command::Rename {
            track: bass.clone(),
            name: "Sub".into(),
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    run(
        &Command::History(history::Command::EndGroup {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    let (name, subject, others) = top(&s);
    assert_eq!(name, "mixer.set_mute");
    assert_eq!(subject.count, 3);
    assert_eq!(subject.objects, ["Bass", "Drums", "Synth"]);
    assert_eq!(subject.on, Some(true));
    assert_eq!(others, 1);
    // A mute and an unmute in one group say no single value.
    let keys = create_track(&mut s, &mut ctx, "Keys");
    run(
        &Command::History(history::Command::BeginGroup {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    for (t, mute) in [(&bass, false), (&keys, true)] {
        run(
            &Command::Mixer(mixer::Command::SetMute {
                track: t.clone(),
                mute,
            }),
            &mut s,
            &mut ctx,
        )
        .unwrap();
    }
    run(
        &Command::History(history::Command::EndGroup {}),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(top(&s).1.on, None);
}

#[test]
fn a_rename_says_the_old_and_the_new_name() {
    let f = fixture();
    let mut s = f.state.clone();
    run(
        &Command::Track(track::Command::Rename {
            track: f.track.clone(),
            name: "  Keys ".into(),
        }),
        &mut s,
        &mut context(),
    )
    .unwrap();
    let (_, subject, _) = top(&s);
    assert_eq!(subject.objects, ["Synth"]);
    assert_eq!(subject.to.as_deref(), Some("Keys"));
}

#[test]
fn a_refused_command_records_nothing_and_changes_nothing() {
    let f = fixture();
    let mut s = f.state.clone();
    let before = s.clone();
    let missing = TrackId::generate(&mut ::project::IdGenerator::for_tests());
    run(
        &Command::Mixer(mixer::Command::SetMute {
            track: missing,
            mute: true,
        }),
        &mut s,
        &mut context(),
    )
    .unwrap_err();
    assert_eq!(s, before);
}

#[test]
fn a_take_is_one_entry_that_counts_its_notes_in_its_tracks() {
    use commands::record::{Command as R, RecordTarget, TakeNote, TakeTrack};
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let bass = create_track(&mut s, &mut ctx, "Bass");
    let note = |start| TakeNote {
        start: Tick(start),
        length: Tick(240),
        pitch: 60,
        velocity: 100,
    };
    let entries = s.history.undo.len();
    run(
        &Command::Record(R::CommitTake {
            replace: None,
            quantize_on_input: None,
            quantize_strength: None,
            take: None,
            target: RecordTarget::Arrangement {},
            shift_ms: 0.0,
            tracks: vec![
                TakeTrack {
                    track: f.track.clone(),
                    notes: vec![note(0), note(480), note(960)],
                    anchor: None,
                },
                TakeTrack {
                    track: bass,
                    notes: vec![note(0)],
                    anchor: None,
                },
            ],
        }),
        &mut s,
        &mut ctx,
    )
    .unwrap();
    assert_eq!(s.history.undo.len(), entries + 1, "one take, one entry");
    let (name, subject, others) = top(&s);
    assert_eq!(name, "record.commit_take");
    assert_eq!(subject.count, 4);
    assert_eq!(subject.within, ["Synth", "Bass"]);
    assert_eq!(others, 0);
}

/// Runs a command that must apply.
fn go(s: &mut State, ctx: &mut Context, command: Command) -> Output {
    run(&command, s, ctx).unwrap().output
}

#[test]
fn a_new_track_is_said_by_its_instrument_name_and_an_old_unnamed_one_by_its_position() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    for _ in 0..2 {
        go(
            &mut s,
            &mut ctx,
            Command::Track(track::Command::Create {
                kind: ::project::TrackKind::Midi,
                instrument: None,
                name: None,
                color: None,
            }),
        );
    }
    let (name, subject, _) = top(&s);
    assert_eq!(name, "track.create");
    assert_eq!(
        subject.objects,
        ["Oscillator 2"],
        "the name its instrument gave it (#1100)"
    );
    assert!(subject.unnamed.is_empty());
    assert_eq!(subject.within, ["Oscillator"], "the instrument it plays");
    // A project saved before #1100 holds unnamed tracks: a clip made on one names its track
    // by position, never by an empty name.
    let track = s.project.tracks_in_order()[2].0.clone();
    s.project.tracks.get_mut(&track).unwrap().name.clear();
    go(
        &mut s,
        &mut ctx,
        Command::Clip(clip::Command::Create {
            track,
            at: ClipTarget::Arrangement { start: Tick(0) },
            length: None,
            name: None,
        }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "clip.create");
    assert!(subject.within.is_empty());
    assert_eq!(subject.within_unnamed, [3]);
    assert_eq!(subject.objects.len(), 1, "the clip has a name");
}

#[test]
fn a_scene_is_said_by_its_name_or_its_position() {
    use commands::scene;
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    for name in [None, Some("Chorus".to_owned())] {
        go(
            &mut s,
            &mut ctx,
            Command::Scene(scene::Command::Create { name }),
        );
    }
    let (name, subject, _) = top(&s);
    assert_eq!(name, "scene.create");
    assert_eq!(subject.objects, ["Chorus"]);
    let first = s.project.scenes_in_order()[0].0.clone();
    go(
        &mut s,
        &mut ctx,
        Command::Scene(scene::Command::Delete { scene: first }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "scene.delete");
    assert!(subject.objects.is_empty());
    assert_eq!(subject.unnamed, [1]);
}

#[test]
fn an_automation_entry_names_its_parameter_and_a_parameter_change_its_value() {
    use commands::{automation, device};
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let Output::Automation(automation::Output::LaneCreate { lane }) = go(
        &mut s,
        &mut ctx,
        Command::Automation(automation::Command::LaneCreate {
            track: Some(f.track.clone()),
            master: false,
            target: ::project::AutomationTarget::Device {
                device: f.device.clone(),
                param: "attack".into(),
            },
        }),
    ) else {
        panic!()
    };
    let param = |subject: &Subject| {
        let p = subject.param.clone().unwrap();
        (p.kind, p.device, p.key)
    };
    let expected = (
        Some("faulk.osc_synth".to_owned()),
        Some("Oscillator".to_owned()),
        "attack".to_owned(),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "automation.lane.create");
    assert_eq!(param(&subject), expected);
    assert_eq!(subject.within, ["Synth"]);
    let point = |tick| automation::Point {
        tick: Tick(tick),
        value: 0.5,
        shape: ::project::Shape::Linear,
    };
    go(
        &mut s,
        &mut ctx,
        Command::Automation(automation::Command::PointsAdd {
            lane: lane.clone(),
            points: vec![point(0), point(960)],
        }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!((name, subject.count), ("automation.points.add", 2));
    assert_eq!(param(&subject), expected);
    // A ramp is one `points.restore`: it names the lane too.
    go(
        &mut s,
        &mut ctx,
        Command::Automation(automation::Command::PointsRestore {
            lane,
            points: vec![point(0), point(1920)],
            remove: vec![],
            exact: false,
        }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!((name, subject.count), ("automation.points.restore", 2));
    assert_eq!(param(&subject), expected);
    go(
        &mut s,
        &mut ctx,
        Command::Device(device::Command::SetParam {
            device: f.device.clone(),
            param: "attack".into(),
            value: 0.25,
        }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "device.set_param");
    assert_eq!(param(&subject), expected);
    assert_eq!(subject.value, Some(0.25));
}

#[test]
fn an_unnamed_track_is_said_by_its_position_when_deleted_or_renamed() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    for _ in 0..2 {
        go(
            &mut s,
            &mut ctx,
            Command::Track(track::Command::Create {
                kind: ::project::TrackKind::Audio,
                instrument: None,
                name: None,
                color: None,
            }),
        );
    }
    // Tracks of a project saved before #1100 have no name.
    let later: Vec<_> = s
        .project
        .tracks_in_order()
        .into_iter()
        .skip(1)
        .map(|(id, _)| id.clone())
        .collect();
    for id in later {
        s.project.tracks.get_mut(&id).unwrap().name.clear();
    }
    let second = s.project.tracks_in_order()[1].0.clone();
    go(
        &mut s,
        &mut ctx,
        Command::Track(track::Command::Rename {
            track: second,
            name: "Pad".into(),
        }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "track.rename");
    assert_eq!(subject.unnamed, [2]);
    assert_eq!(subject.to.as_deref(), Some("Pad"));
    let third = s.project.tracks_in_order()[2].0.clone();
    go(
        &mut s,
        &mut ctx,
        Command::Track(track::Command::Delete { track: third }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "track.delete");
    assert_eq!(subject.unnamed, [3]);
}

#[test]
fn a_group_keeps_the_parameter_only_when_every_command_agrees() {
    use commands::device;
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    go(
        &mut s,
        &mut ctx,
        Command::History(history::Command::BeginGroup {}),
    );
    for value in [0.1, 0.2] {
        go(
            &mut s,
            &mut ctx,
            Command::Device(device::Command::SetParam {
                device: f.device.clone(),
                param: "attack".into(),
                value,
            }),
        );
    }
    go(
        &mut s,
        &mut ctx,
        Command::History(history::Command::EndGroup {}),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "device.set_param");
    assert_eq!(subject.count, 2);
    assert_eq!(subject.param.as_ref().unwrap().key, "attack");
    assert_eq!(subject.value, None, "two values, none said");
}

/// A volume and a pan say what they were and what they became, a drag from where it began to where it ended (#1082).
#[test]
fn a_volume_and_a_pan_say_the_value_before_and_after() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let set_volume = |gain_db| {
        Command::Mixer(mixer::Command::SetVolume {
            track: f.track.clone(),
            gain_db,
        })
    };
    go(&mut s, &mut ctx, set_volume(Some(-7.0)));
    go(&mut s, &mut ctx, set_volume(Some(-9.0)));
    let (name, subject, _) = top(&s);
    assert_eq!(name, "mixer.set_volume");
    assert_eq!(subject.param.as_ref().unwrap().key, "gain");
    assert_eq!((subject.from, subject.value), (Some(-7.0), Some(-9.0)));
    // Silence is the lowest gain, still a number.
    go(&mut s, &mut ctx, set_volume(None));
    assert_eq!(top(&s).1.value, Some(::project::MIN_GAIN_DB));
    assert_eq!(top(&s).1.from, Some(-9.0));
    // A pan, and the master's, which names no object.
    go(
        &mut s,
        &mut ctx,
        Command::Mixer(mixer::Command::SetPan {
            track: f.track.clone(),
            pan: -0.3,
        }),
    );
    let subject = top(&s).1;
    assert_eq!(subject.param.as_ref().unwrap().key, "pan");
    assert_eq!((subject.from, subject.value), (Some(0.0), Some(-0.3)));
    go(
        &mut s,
        &mut ctx,
        Command::Mixer(mixer::Command::SetMasterVolume {
            gain_db: Some(-3.0),
        }),
    );
    let subject = top(&s).1;
    assert!(subject.objects.is_empty() && subject.from.is_some());
    assert_eq!(subject.value, Some(-3.0));
    go(
        &mut s,
        &mut ctx,
        Command::Mixer(mixer::Command::SetMasterPan { pan: 0.5 }),
    );
    let subject = top(&s).1;
    assert_eq!(subject.param.as_ref().unwrap().key, "pan");
    assert_eq!((subject.from, subject.value), (Some(0.0), Some(0.5)));
    // A group on one track: from its first value to its last.
    go(
        &mut s,
        &mut ctx,
        Command::History(history::Command::BeginGroup {}),
    );
    for gain in [-1.0, -2.0, -4.0] {
        go(&mut s, &mut ctx, set_volume(Some(gain)));
    }
    go(
        &mut s,
        &mut ctx,
        Command::History(history::Command::EndGroup {}),
    );
    let subject = top(&s).1;
    assert_eq!(
        (subject.from, subject.value),
        (Some(::project::MIN_GAIN_DB), Some(-4.0))
    );
    // Three commands on one fader are still one track.
    assert_eq!(
        (subject.count, subject.objects.clone()),
        (1, vec!["Synth".to_string()])
    );
}

/// A group over two tracks says no single change: no value before, none after, two tracks (#1082).
#[test]
fn a_volume_group_over_two_tracks_says_no_single_change() {
    volume_group_over_two_tracks("Bass");
}

/// Two tracks of the same name are still two tracks: only an identity tells them apart (#1082).
#[test]
fn a_volume_group_over_two_tracks_of_one_name_says_no_single_change() {
    volume_group_over_two_tracks("Synth");
}

fn volume_group_over_two_tracks(other_name: &str) {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let other = create_track(&mut s, &mut ctx, other_name);
    go(
        &mut s,
        &mut ctx,
        Command::History(history::Command::BeginGroup {}),
    );
    for (track, gain) in [(f.track.clone(), -3.0), (other, -5.0)] {
        go(
            &mut s,
            &mut ctx,
            Command::Mixer(mixer::Command::SetVolume {
                track,
                gain_db: Some(gain),
            }),
        );
    }
    go(
        &mut s,
        &mut ctx,
        Command::History(history::Command::EndGroup {}),
    );
    let subject = top(&s).1;
    assert_eq!(
        (subject.count, subject.from, subject.value),
        (2, None, None)
    );
}

/// Inserted and deleted time are said by where and how much, in the bars the musician counts (#978).
#[test]
fn a_time_edit_says_its_position_and_its_length_in_bars() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let track = create_track(&mut s, &mut ctx, "Lead");
    let bar = 3840;
    placed_clip(&mut s, &mut ctx, &track, 60 * bar);
    go(
        &mut s,
        &mut ctx,
        Command::Arrangement(arrangement::Command::InsertTime {
            at: Tick(40 * bar),
            length: Tick(4 * bar),
        }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "arrangement.insert_time");
    assert_eq!(subject.at.as_deref(), Some("41"));
    assert_eq!(subject.value, Some(4.0));
    // Off a bar line: the beat, then the sixteenth.
    go(
        &mut s,
        &mut ctx,
        Command::Arrangement(arrangement::Command::InsertTime {
            at: Tick(40 * bar + 960 + 240),
            length: Tick(bar / 2),
        }),
    );
    let (_, subject, _) = top(&s);
    assert_eq!(subject.at.as_deref(), Some("41.2.2"));
    assert_eq!(subject.value, Some(0.5));
    go(
        &mut s,
        &mut ctx,
        Command::Arrangement(arrangement::Command::DeleteTime {
            from: Tick(40 * bar),
            to: Tick(44 * bar),
        }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "arrangement.delete_time");
    assert_eq!(subject.at.as_deref(), Some("41"));
    assert_eq!(subject.to.as_deref(), Some("45"));
}

#[test]
fn inserted_time_counts_in_the_signature_in_force_before_its_position() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let track = create_track(&mut s, &mut ctx, "Lead");
    placed_clip(&mut s, &mut ctx, &track, 100 * 3840);
    // 3/4 from bar 5: a bar there is 2880 ticks.
    go(
        &mut s,
        &mut ctx,
        Command::Arrangement(arrangement::Command::SetTimeSignatureChange {
            tick: Tick(4 * 3840),
            numerator: 3,
            denominator: 4,
        }),
    );
    let at = 4 * 3840 + 4 * 2880;
    go(
        &mut s,
        &mut ctx,
        Command::Arrangement(arrangement::Command::InsertTime {
            at: Tick(at),
            length: Tick(4 * 2880),
        }),
    );
    let (_, subject, _) = top(&s);
    assert_eq!(subject.at.as_deref(), Some("9"));
    assert_eq!(subject.value, Some(4.0));
}

#[test]
fn a_time_edit_off_the_sixteenth_grid_says_nothing_of_its_place() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let track = create_track(&mut s, &mut ctx, "Lead");
    placed_clip(&mut s, &mut ctx, &track, 60 * 3840);
    go(
        &mut s,
        &mut ctx,
        Command::Arrangement(arrangement::Command::InsertTime {
            at: Tick(40 * 3840 + 10),
            length: Tick(3840),
        }),
    );
    let entry = s.history.undo.last().unwrap();
    assert_eq!(entry.name, "arrangement.insert_time");
    assert_eq!(
        entry.subject, None,
        "a bar line it is not: the page keeps the generic words"
    );
    go(
        &mut s,
        &mut ctx,
        Command::Arrangement(arrangement::Command::DeleteTime {
            from: Tick(40 * 3840 + 10),
            to: Tick(44 * 3840 + 100),
        }),
    );
    assert_eq!(s.history.undo.last().unwrap().subject, None);
}

#[test]
fn several_time_edits_of_one_group_do_not_state_the_amount_of_one() {
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let track = create_track(&mut s, &mut ctx, "Lead");
    placed_clip(&mut s, &mut ctx, &track, 100 * 3840);
    go(
        &mut s,
        &mut ctx,
        Command::History(history::Command::BeginGroup {}),
    );
    for _ in 0..2 {
        go(
            &mut s,
            &mut ctx,
            Command::Arrangement(arrangement::Command::DeleteTime {
                from: Tick(40 * 3840),
                to: Tick(41 * 3840),
            }),
        );
    }
    go(
        &mut s,
        &mut ctx,
        Command::History(history::Command::EndGroup {}),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "arrangement.delete_time");
    assert_eq!(
        subject.at, None,
        "two bars went: the entry must not say one"
    );
}

#[test]
fn a_loop_region_says_its_bounds_in_bars() {
    use ::project::TickLoop;
    use commands::transport;
    let f = fixture();
    let mut s = f.state.clone();
    let mut ctx = context();
    let bar = 3840;
    go(
        &mut s,
        &mut ctx,
        Command::Transport(transport::Command::SetLoop {
            loop_region: Some(TickLoop {
                start: Tick(32 * bar),
                end: Tick(40 * bar),
            }),
            enabled: Some(true),
        }),
    );
    let (name, subject, _) = top(&s);
    assert_eq!(name, "transport.set_loop");
    assert_eq!(subject.at.as_deref(), Some("33"));
    assert_eq!(subject.to.as_deref(), Some("41"));
    // Off the sixteenth grid the words stay generic.
    go(
        &mut s,
        &mut ctx,
        Command::Transport(transport::Command::SetLoop {
            loop_region: Some(TickLoop {
                start: Tick(32 * bar + 1),
                end: Tick(40 * bar),
            }),
            enabled: None,
        }),
    );
    assert_eq!(s.history.undo.last().unwrap().subject, None);
}
