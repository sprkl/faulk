//! #1058: the undo of `track.set_instrument` puts back exactly the state before, whatever
//! automation the old instrument carried that the commands refuse to write: a point out of its
//! parameter's range, a lane on a parameter the instrument does not know, a lane on a parameter
//! it knows but does not hold. A restore sent by hand keeps every check.

use crate::arrangement_examples;
use ::project::{
    AutomationLane, AutomationPoint, AutomationTarget, DeviceId, DeviceRole, DeviceSource,
    IdGenerator, LaneId, Shape, Tick, TrackId,
};
use commands::testing::{check, context};
use commands::{Command, CommandError, Context, State, Undo, history, run};
use serde_json::{Value, json};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Bad {
    Range,
    UnknownParam,
    MissingParam,
    /// An instrument that lacks a parameter its type declares, with no lane at all.
    IncompleteNoLane,
    /// An instrument that holds a parameter its type no longer declares, with no lane.
    UndeclaredKey,
    /// Nothing wrong: the plain inverse must stay.
    Sound,
}

const ALL: [Bad; 5] = [
    Bad::Range,
    Bad::UnknownParam,
    Bad::MissingParam,
    Bad::IncompleteNoLane,
    Bad::UndeclaredKey,
];

struct Fx {
    state: State,
    track: TrackId,
    old: DeviceId,
    /// A built-in instrument of another kind than the track's.
    other: String,
}

fn cmd(v: Value) -> Command {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"))
}

fn ids(seed: u64) -> IdGenerator {
    IdGenerator::new(
        1_730_000_000_000 + seed,
        0x00DD_1000_0000_0000_0000 + u128::from(seed),
    )
}

fn fresh() -> Context {
    let mut ctx = context();
    ctx.ids = ids(500);
    ctx
}

fn fx(bad: Bad) -> Fx {
    let f = arrangement_examples::fx();
    let mut s = f.state.clone();
    let track = s.project.tracks.get_mut(&f.track).unwrap();
    let (old, device) = track
        .devices
        .iter_mut()
        .find(|(_, d)| d.role == DeviceRole::Instrument)
        .map(|(id, d)| (id.clone(), d))
        .unwrap();
    let DeviceSource::Builtin { id: kind, .. } = &device.source else {
        panic!("a built-in instrument")
    };
    let other = if kind == "faulk.drums" {
        "faulk.osc_synth"
    } else {
        "faulk.drums"
    };
    let param = device.params.keys().next().unwrap().clone();
    let (lane_param, value) = match bad {
        Bad::Range => (Some(param), 1.0e9),
        Bad::UnknownParam => (Some("gone.long_ago".to_owned()), 7.5),
        Bad::MissingParam => {
            assert!(device.params.remove(&param).is_some());
            (Some(param), 0.5)
        }
        Bad::IncompleteNoLane => {
            assert!(device.params.remove(&param).is_some());
            (None, 0.0)
        }
        Bad::UndeclaredKey => {
            device.params.insert("dropped.long_ago".to_owned(), 1.0);
            (None, 0.0)
        }
        Bad::Sound => (None, 0.0),
    };
    if let Some(param) = lane_param {
        let points = [0, 960, 5000]
            .into_iter()
            .map(|t| {
                let shape = Shape::Linear;
                (Tick(t), AutomationPoint { value, shape })
            })
            .collect();
        let target = AutomationTarget::Device {
            device: old.clone(),
            param,
        };
        let id = LaneId::generate(&mut ids(1));
        track
            .automation
            .insert(id, AutomationLane { target, points });
    }
    s.project.validate().unwrap();
    s.history = State::new(s.project.clone()).history;
    Fx {
        state: s,
        track: f.track.clone(),
        old,
        other: other.to_owned(),
    }
}

fn set(f: &Fx) -> Command {
    cmd(json!({"type": "track.set_instrument", "track": f.track, "instrument": f.other}))
}

fn h(c: history::Command) -> Command {
    Command::History(c)
}

fn undo(s: &mut State) -> Result<(), CommandError> {
    run(&h(history::Command::Undo {}), s, &mut fresh()).map(|_| ())
}

fn redo(s: &mut State) -> Result<(), CommandError> {
    run(&h(history::Command::Redo {}), s, &mut fresh()).map(|_| ())
}

#[test]
fn a_change_of_instrument_is_undone_and_redone_exactly_whatever_the_automation() {
    for bad in ALL {
        let f = fx(bad);
        let command = set(&f);
        check(&command, &f.state, &fresh()).unwrap_or_else(|e| panic!("{bad:?}: {e}"));
        let mut s = f.state.clone();
        run(&command, &mut s, &mut fresh()).unwrap();
        let after = s.project.clone();
        assert_ne!(after, f.state.project, "{bad:?}");
        for _ in 0..2 {
            undo(&mut s).unwrap_or_else(|e| panic!("{bad:?}: {e}"));
            assert_eq!(s.project, f.state.project, "{bad:?}");
            redo(&mut s).unwrap_or_else(|e| panic!("{bad:?}: {e}"));
            assert_eq!(s.project, after, "{bad:?}");
        }
    }
}

fn inverse(from: &State, command: &Command) -> (Command, State) {
    let mut s = from.clone();
    let outcome = run(command, &mut s, &mut fresh()).unwrap();
    let Undo::Inverse(inverse) = outcome.undo else {
        panic!("an inverse")
    };
    (*inverse, s)
}

#[test]
fn a_restore_of_an_instrument_sent_by_hand_keeps_every_check() {
    for bad in ALL {
        let f = fx(bad);
        let (back, s) = inverse(&f.state, &set(&f));
        let mut sent = serde_json::to_value(&back).unwrap();
        assert!(sent.get("exact").is_none(), "{bad:?}");
        // Sent by hand, the restore is refused or completes the instrument: not the exact state.
        let mut by_hand = s.clone();
        match run(&cmd(sent.clone()), &mut by_hand, &mut fresh()) {
            Err(_) => assert_eq!(by_hand, s, "{bad:?}: a refusal leaves the state"),
            Ok(_) => assert_ne!(by_hand.project, f.state.project, "{bad:?}"),
        }
        // Nor can a call ask for the exception.
        sent["exact"] = json!(true);
        let err = serde_json::from_value::<Command>(sent).unwrap_err();
        assert!(err.to_string().contains("unknown field `exact`"), "{err}");
        // The undo itself is not refused.
        let mut s = s;
        undo(&mut s).unwrap();
        assert_eq!(s.project, f.state.project, "{bad:?}");
    }
}

#[test]
fn exact_is_absent_from_the_schema() {
    let schema = serde_json::to_string(&schemars::schema_for!(commands::track::Command)).unwrap();
    assert!(!schema.contains("\"exact\""));
}

#[test]
fn a_sound_project_keeps_its_plain_inverse() {
    let f = fx(Bad::Sound);
    let (back, _) = inverse(&f.state, &set(&f));
    let sent = cmd(serde_json::to_value(&back).unwrap());
    assert_eq!(sent, back);
    // The same with a sound lane on the instrument.
    let mut g = fx(Bad::Range);
    let track = g.state.project.tracks.get_mut(&g.track).unwrap();
    let old = g.old.clone();
    let params = track.devices.get(&old).unwrap().params.clone();
    for lane in track.automation.values_mut() {
        let AutomationTarget::Device { param, .. } = &lane.target else {
            continue;
        };
        let value = params[param];
        for p in lane.points.values_mut() {
            p.value = value;
        }
    }
    g.state.project.validate().unwrap();
    let (back, _) = inverse(&g.state, &set(&g));
    let sent = cmd(serde_json::to_value(&back).unwrap());
    assert_eq!(sent, back);
}

#[test]
fn an_exact_restore_still_refuses_what_no_project_may_hold() {
    let f = fx(Bad::Range);
    let (back, mut s) = inverse(&f.state, &set(&f));
    let Command::Track(commands::track::Command::RestoreInstrument {
        track,
        current,
        device,
        snapshot,
        mut lanes,
        exact,
    }) = back
    else {
        panic!("a restore of an instrument")
    };
    assert!(exact);
    for lane in lanes.values_mut() {
        for p in lane.points.values_mut() {
            p.value = f64::NAN;
        }
    }
    let bad = Command::Track(commands::track::Command::RestoreInstrument {
        track,
        current,
        device,
        snapshot,
        lanes,
        exact,
    });
    let before = s.clone();
    bad.apply(&mut s, &mut fresh()).unwrap_err();
    assert_eq!(s, before);
}
