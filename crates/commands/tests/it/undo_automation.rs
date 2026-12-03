//! #1038: the undo of the deletion of an automation lane, of points, of a device or of a track
//! puts back exactly the state before, whatever automation a project may hold that the commands
//! refuse to write: a point out of its parameter's range, a lane on a parameter the device does
//! not know, a lane on a parameter the device knows but does not hold. A restore sent by hand
//! keeps every check.

use crate::arrangement_examples;
use ::project::{
    AutomationLane, AutomationPoint, AutomationTarget, DeviceId, IdGenerator, LaneId, Shape, Tick,
    TrackId,
};
use commands::testing::{check, context};
use commands::{Command, CommandError, Context, State, Undo, history, run};
use serde_json::{Value, json};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Bad {
    /// Points out of the parameter's range, on a track's lane and on the master's.
    Range,
    /// Lanes on a parameter the device does not know.
    UnknownParam,
    /// A lane on a parameter the device knows but does not hold.
    MissingParam,
}

const ALL: [Bad; 3] = [Bad::Range, Bad::UnknownParam, Bad::MissingParam];

struct Fx {
    state: State,
    track: TrackId,
    on_track: DeviceId,
    on_master: DeviceId,
    track_lane: LaneId,
    master_lane: LaneId,
}

fn cmd(v: Value) -> Command {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"))
}

fn created(state: &mut State, ctx: &mut Context, v: Value, field: &str) -> String {
    let out = run(&cmd(v), state, ctx).unwrap().output;
    let out = serde_json::to_value(out).unwrap();
    out[field].as_str().unwrap().to_owned()
}

fn ids(seed: u64) -> IdGenerator {
    IdGenerator::new(
        1_720_000_000_000 + seed,
        0x00DD_0000_0000_0000_0000 + u128::from(seed),
    )
}

fn lane(
    state: &mut State,
    owner: Option<&TrackId>,
    device: &DeviceId,
    param: &str,
    value: f64,
    g: &mut IdGenerator,
) -> LaneId {
    let points = [0, 960, 5000, 9000]
        .into_iter()
        .map(|tick| {
            let shape = Shape::Linear;
            (Tick(tick), AutomationPoint { value, shape })
        })
        .collect();
    let target = AutomationTarget::Device {
        device: device.clone(),
        param: param.into(),
    };
    let id = LaneId::generate(g);
    let lane = AutomationLane { target, points };
    state
        .project
        .lanes_mut(owner)
        .unwrap()
        .insert(id.clone(), lane);
    id
}

/// A track and the master each with an effect and a lane on it, the bad automation asked for.
fn fx(bad: Bad) -> Fx {
    let f = arrangement_examples::fx();
    let mut s = f.state.clone();
    let mut ctx = context();
    let kind = "faulk.filter";
    let on_track = created(
        &mut s,
        &mut ctx,
        json!({"type": "device.insert", "track": f.track, "kind": kind, "index": 0}),
        "device",
    );
    let on_master = created(
        &mut s,
        &mut ctx,
        json!({"type": "device.insert", "master": true, "kind": kind, "index": 0}),
        "device",
    );
    let on_track = DeviceId::parse(&on_track).unwrap();
    let on_master = DeviceId::parse(&on_master).unwrap();
    let mut g = ids(1);
    let (param, value) = match bad {
        Bad::Range => ("cutoff", 1.0e9),
        Bad::UnknownParam => ("gone.long_ago", 7.5),
        Bad::MissingParam => ("resonance", 0.5),
    };
    if bad == Bad::MissingParam {
        let track = s.project.tracks.get_mut(&f.track).unwrap();
        let device = track.devices.get_mut(&on_track).unwrap();
        assert!(device.params.remove(param).is_some());
        let master = s.project.master_devices.get_mut(&on_master).unwrap();
        assert!(master.params.remove(param).is_some());
    }
    let track_lane = lane(&mut s, Some(&f.track), &on_track, param, value, &mut g);
    let master_lane = lane(&mut s, None, &on_master, param, -value, &mut g);
    s.project.validate().unwrap();
    s.history = State::new(s.project.clone()).history;
    Fx {
        state: s,
        track: f.track.clone(),
        on_track,
        on_master,
        track_lane,
        master_lane,
    }
}

/// A context whose ids are apart from the fixture's.
fn fresh() -> Context {
    let mut ctx = context();
    ctx.ids = ids(500);
    ctx
}

fn h(command: history::Command) -> Command {
    Command::History(command)
}

fn undo(s: &mut State) -> Result<(), CommandError> {
    run(&h(history::Command::Undo {}), s, &mut fresh()).map(|_| ())
}

fn redo(s: &mut State) -> Result<(), CommandError> {
    run(&h(history::Command::Redo {}), s, &mut fresh()).map(|_| ())
}

/// The commands that take automation, a device or a track out, by name.
fn removals(f: &Fx) -> Vec<(&'static str, Command)> {
    let ticks = json!([0, 960]);
    vec![
        (
            "lane.delete",
            cmd(json!({"type": "automation.lane.delete", "lane": f.track_lane})),
        ),
        (
            "lane.delete (master)",
            cmd(json!({"type": "automation.lane.delete", "lane": f.master_lane})),
        ),
        (
            "points.remove",
            cmd(json!({"type": "automation.points.remove", "lane": f.track_lane, "ticks": ticks})),
        ),
        (
            "points.remove (master)",
            cmd(json!({"type": "automation.points.remove", "lane": f.master_lane, "ticks": ticks})),
        ),
        (
            "lane.clear",
            cmd(json!({"type": "automation.lane.clear", "lane": f.track_lane})),
        ),
        (
            "device.remove",
            cmd(json!({"type": "device.remove", "device": f.on_track})),
        ),
        (
            "device.remove (master)",
            cmd(json!({"type": "device.remove", "device": f.on_master})),
        ),
        (
            "track.delete",
            cmd(json!({"type": "track.delete", "track": f.track})),
        ),
    ]
}

#[test]
fn a_deletion_is_undone_and_redone_exactly_whatever_the_automation() {
    for bad in ALL {
        let f = fx(bad);
        for (name, command) in removals(&f) {
            check(&command, &f.state, &fresh()).unwrap_or_else(|e| panic!("{bad:?} {name}: {e}"));
            let mut s = f.state.clone();
            run(&command, &mut s, &mut fresh()).unwrap();
            let after = s.project.clone();
            assert_ne!(after, f.state.project, "{bad:?} {name}");
            for _ in 0..2 {
                undo(&mut s).unwrap_or_else(|e| panic!("{bad:?} {name}: {e}"));
                assert_eq!(s.project, f.state.project, "{bad:?} {name}");
                redo(&mut s).unwrap_or_else(|e| panic!("{bad:?} {name}: {e}"));
                assert_eq!(s.project, after, "{bad:?} {name}");
            }
        }
    }
}

#[test]
fn an_update_of_points_is_undone_exactly_whatever_the_automation() {
    // A point of a lane whose points are out of the parameter's range is moved: the new value is
    // clamped into the range, the previous one is put back as it was. On a parameter the device
    // lacks or does not hold, the forward command is refused (nothing to undo).
    let f = fx(Bad::Range);
    let update = cmd(
        json!({"type": "automation.points.update", "lane": f.track_lane,
        "points": [{"tick": 0, "value": 440.0}]}),
    );
    check(&update, &f.state, &fresh()).unwrap();
    let mut s = f.state.clone();
    run(&update, &mut s, &mut fresh()).unwrap();
    let after = s.project.clone();
    assert_ne!(after, f.state.project);
    for _ in 0..2 {
        undo(&mut s).unwrap();
        assert_eq!(s.project, f.state.project);
        redo(&mut s).unwrap();
        assert_eq!(s.project, after);
    }
    for bad in [Bad::UnknownParam, Bad::MissingParam] {
        let f = fx(bad);
        let mut s = f.state.clone();
        let err = run(&update, &mut s, &mut fresh()).unwrap_err();
        assert!(format!("{err}").contains("param"), "{bad:?}: {err}");
        assert_eq!(s.project, f.state.project, "{bad:?}");
    }
}

/// The inverse of `command` from `from`, and the state it is sent from.
fn inverse(from: &State, command: &Command) -> (Command, State) {
    let mut s = from.clone();
    let outcome = run(command, &mut s, &mut fresh()).unwrap();
    let Undo::Inverse(inverse) = outcome.undo else {
        panic!("an inverse")
    };
    (*inverse, s)
}

#[test]
fn a_restore_sent_by_hand_keeps_every_check() {
    // Each removal with the bad automation that makes its plain restore refuse.
    for (bad, name, message) in [
        (Bad::Range, "lane.delete", "this parameter is"),
        (Bad::Range, "points.remove", "this parameter is"),
        (Bad::Range, "device.remove", "this parameter is"),
        (Bad::UnknownParam, "lane.delete", "param"),
        (Bad::UnknownParam, "points.remove", "param"),
        (Bad::UnknownParam, "device.remove", "param"),
        (Bad::MissingParam, "lane.delete", "param"),
        (Bad::MissingParam, "points.remove", "param"),
    ] {
        let f = fx(bad);
        let command = removals(&f)
            .into_iter()
            .find(|(n, _)| *n == name)
            .unwrap()
            .1;
        let (back, s) = inverse(&f.state, &command);
        let mut sent = serde_json::to_value(&back).unwrap();
        assert!(sent.get("exact").is_none(), "{bad:?} {name}");
        let err = run(&cmd(sent.clone()), &mut s.clone(), &mut fresh()).unwrap_err();
        assert!(format!("{err}").contains(message), "{bad:?} {name}: {err}");
        // Nor can a call ask for the exception.
        sent["exact"] = json!(true);
        let err = serde_json::from_value::<Command>(sent).unwrap_err();
        assert!(err.to_string().contains("unknown field `exact`"), "{err}");
        // The undo itself is not refused.
        let mut s = s;
        undo(&mut s).unwrap();
        assert_eq!(s.project, f.state.project, "{bad:?} {name}");
    }
    let schema = serde_json::to_string(&schemars::schema_for!(commands::automation::Command))
        .unwrap()
        + &serde_json::to_string(&schemars::schema_for!(commands::device::Command)).unwrap()
        + &serde_json::to_string(&schemars::schema_for!(commands::track::Command)).unwrap();
    assert!(!schema.contains("\"exact\""));
}

#[test]
fn a_sound_project_keeps_its_plain_inverses() {
    // The exception is only there for automation that needs it: with lanes in the rules, the
    // inverse is the one a call may send.
    let mut f = fx(Bad::Range);
    let (a, b) = (f.track_lane.clone(), f.master_lane.clone());
    for (owner, lane) in [(Some(f.track.clone()), a), (None, b)] {
        let lanes = f.state.project.lanes_mut(owner.as_ref()).unwrap();
        let target = match &lanes[&lane].target {
            AutomationTarget::Device { device, .. } => device.clone(),
            AutomationTarget::Mixer { .. } => panic!("a device lane"),
        };
        let mut sound = lanes.remove(&lane).unwrap();
        sound.target = AutomationTarget::Device {
            device: target,
            param: "cutoff".into(),
        };
        for p in sound.points.values_mut() {
            p.value = 440.0;
        }
        lanes.insert(lane, sound);
    }
    f.state.project.validate().unwrap();
    for (name, command) in removals(&f) {
        let (back, _) = inverse(&f.state, &command);
        let sent = cmd(serde_json::to_value(&back).unwrap());
        assert_eq!(sent, back, "{name}");
    }
}

#[test]
fn an_inverse_still_refuses_what_no_project_may_hold() {
    let f = fx(Bad::Range);
    // A value that is not finite stays refused in an exact restore of points.
    let remove = cmd(
        json!({"type": "automation.points.remove", "lane": f.track_lane,
        "ticks": [0]}),
    );
    let (back, s) = inverse(&f.state, &remove);
    let Command::Automation(commands::automation::Command::PointsRestore {
        lane,
        mut points,
        remove,
        exact,
    }) = back
    else {
        panic!("a points restore")
    };
    assert!(exact);
    points[0].value = f64::NAN;
    let bad = Command::Automation(commands::automation::Command::PointsRestore {
        lane,
        points,
        remove,
        exact,
    });
    let before = s.clone();
    let mut s = s;
    bad.apply(&mut s, &mut fresh()).unwrap_err();
    assert_eq!(s, before);
    // A lane whose device is gone stays refused.
    let delete = cmd(json!({"type": "automation.lane.delete", "lane": f.track_lane}));
    let (back, mut s) = inverse(&f.state, &delete);
    s.project
        .tracks
        .get_mut(&f.track)
        .unwrap()
        .devices
        .remove(&f.on_track);
    let before = s.clone();
    back.apply(&mut s, &mut fresh()).unwrap_err();
    assert_eq!(s, before);
}
