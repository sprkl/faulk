//! #1063: the undo of `device.remove` (on a track and on the master) and of `track.delete` puts
//! back exactly the state before when a device holds a parameter key its type no longer declares,
//! which `project.open` keeps. A restore sent by hand keeps every check.

use crate::arrangement_examples;
use ::project::{DeviceId, IdGenerator, TrackId};
use commands::testing::{check, context};
use commands::{Command, CommandError, Context, State, Undo, history, run};
use serde_json::{Value, json};

const KEY: &str = "dropped.long_ago";

struct Fx {
    state: State,
    track: TrackId,
    /// A device of the track's chain, then one of the master's, each holding `KEY` or not.
    on_track: DeviceId,
    on_master: DeviceId,
}

fn cmd(v: Value) -> Command {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"))
}

fn fresh() -> Context {
    let mut ctx = context();
    ctx.ids = IdGenerator::new(1_740_000_000_000, 0x00EE_1000_0000_0000_0000);
    ctx
}

fn add(s: &mut State, ctx: &mut Context, v: Value) -> DeviceId {
    let out = serde_json::to_value(run(&cmd(v), s, ctx).unwrap().output).unwrap();
    serde_json::from_value(out["device"].clone()).unwrap()
}

fn fx(stale: bool) -> Fx {
    let f = arrangement_examples::fx();
    let mut s = f.state.clone();
    let track = f.track.clone();
    let mut ctx = context();
    ctx.ids = IdGenerator::new(1_740_000_100_000, 0x00EE_2000_0000_0000_0000);
    let on_track = add(
        &mut s,
        &mut ctx,
        json!({"type": "device.insert", "track": track, "kind": "faulk.compressor", "index": 0}),
    );
    let on_master = add(
        &mut s,
        &mut ctx,
        json!({"type": "device.insert", "master": true, "kind": "faulk.compressor", "index": 0}),
    );
    if stale {
        for id in [&on_track, &on_master] {
            let device = s.project.device_mut(id).unwrap();
            device.params.insert(KEY.to_owned(), 1.0);
        }
    }
    s.project.validate().unwrap();
    s.history = State::new(s.project.clone()).history;
    Fx {
        state: s,
        track,
        on_track,
        on_master,
    }
}

fn commands_of(f: &Fx) -> Vec<(&'static str, Command)> {
    vec![
        (
            "device.remove on a track",
            cmd(json!({"type": "device.remove", "device": f.on_track})),
        ),
        (
            "device.remove on the master",
            cmd(json!({"type": "device.remove", "device": f.on_master})),
        ),
        (
            "track.delete",
            cmd(json!({"type": "track.delete", "track": f.track})),
        ),
    ]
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

fn inverse(from: &State, command: &Command) -> (Command, State) {
    let mut s = from.clone();
    let outcome = run(command, &mut s, &mut fresh()).unwrap();
    let Undo::Inverse(inverse) = outcome.undo else {
        panic!("an inverse")
    };
    (*inverse, s)
}

/// The internal `exact` flag of a restore, which no call can send.
fn exact_of(command: &Command) -> bool {
    match command {
        Command::Device(commands::device::Command::Restore { exact, .. })
        | Command::Track(commands::track::Command::Restore { exact, .. }) => *exact,
        other => panic!("a restore: {other:?}"),
    }
}

#[test]
fn removing_a_device_or_a_track_with_an_undeclared_key_is_undone_exactly() {
    let f = fx(true);
    for (name, command) in commands_of(&f) {
        check(&command, &f.state, &fresh()).unwrap_or_else(|e| panic!("{name}: {e}"));
        let mut s = f.state.clone();
        run(&command, &mut s, &mut fresh()).unwrap();
        let after = s.project.clone();
        assert_ne!(after, f.state.project, "{name}");
        for _ in 0..2 {
            undo(&mut s).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert_eq!(s.project, f.state.project, "{name}");
            redo(&mut s).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert_eq!(s.project, after, "{name}");
        }
    }
}

#[test]
fn a_restore_sent_by_hand_still_refuses_the_undeclared_key() {
    let f = fx(true);
    for (name, command) in commands_of(&f) {
        let (back, s) = inverse(&f.state, &command);
        let mut sent = serde_json::to_value(&back).unwrap();
        assert!(sent.get("exact").is_none(), "{name}");
        let mut by_hand = s.clone();
        let err = run(&cmd(sent.clone()), &mut by_hand, &mut fresh()).unwrap_err();
        assert!(err.to_string().contains(KEY), "{name}: {err}");
        assert_eq!(by_hand, s, "{name}: a refusal leaves the state");
        sent["exact"] = json!(true);
        let err = serde_json::from_value::<Command>(sent).unwrap_err();
        assert!(
            err.to_string().contains("unknown field `exact`"),
            "{name}: {err}"
        );
    }
}

#[test]
fn a_sound_project_keeps_its_plain_inverse() {
    let f = fx(false);
    for (name, command) in commands_of(&f) {
        let (back, _) = inverse(&f.state, &command);
        assert!(!exact_of(&back), "{name}: exact stays false");
    }
}

#[test]
fn an_undeclared_key_makes_the_inverse_exact() {
    let f = fx(true);
    for (name, command) in commands_of(&f) {
        let (back, _) = inverse(&f.state, &command);
        assert!(exact_of(&back), "{name}: exact is set");
    }
}

#[test]
fn an_exact_restore_still_refuses_an_unknown_kind_or_a_wrong_role() {
    use ::project::{DeviceRole, DeviceSource};
    let f = fx(true);
    let remove = cmd(json!({"type": "device.remove", "device": f.on_track}));
    let (back, s) = inverse(&f.state, &remove);
    let Command::Device(commands::device::Command::Restore {
        track,
        master,
        device,
        snapshot,
        lanes,
        exact,
    }) = back
    else {
        panic!("a restore of a device")
    };
    assert!(exact);
    let restore = |snapshot| {
        Command::Device(commands::device::Command::Restore {
            track: track.clone(),
            master,
            device: device.clone(),
            snapshot,
            lanes: lanes.clone(),
            exact,
        })
    };
    let mut unknown = snapshot.clone();
    unknown.source = DeviceSource::Builtin {
        id: "faulk.gone".to_owned(),
        version: 1,
    };
    let mut role = snapshot.clone();
    role.role = DeviceRole::MidiEffect;
    for (name, bad, said) in [
        ("unknown kind", unknown, "unknown device"),
        ("wrong role", role, "not a"),
    ] {
        let mut by_hand = s.clone();
        let err = run(&restore(bad), &mut by_hand, &mut fresh()).unwrap_err();
        assert!(err.to_string().contains(said), "{name}: {err}");
        assert_eq!(by_hand, s, "{name}: a refusal leaves the state");
    }
    // `track.restore` in exact mode keeps the same refusals on the devices of the snapshot.
    let delete = cmd(json!({"type": "track.delete", "track": f.track}));
    let (back, gone) = inverse(&f.state, &delete);
    let Command::Track(commands::track::Command::Restore {
        track,
        snapshot: track_snapshot,
        listeners,
        exact,
    }) = back
    else {
        panic!("a restore of a track")
    };
    assert!(exact);
    for (name, source, said) in [
        (
            "unknown kind",
            DeviceSource::Builtin {
                id: "faulk.gone".to_owned(),
                version: 1,
            },
            "unknown device",
        ),
        (
            "clip player with parameters",
            DeviceSource::Builtin {
                id: ::project::CLIP_PLAYER.to_owned(),
                version: 1,
            },
            "no parameters",
        ),
    ] {
        let mut bad = track_snapshot.clone();
        let device = bad.devices.get_mut(&f.on_track).unwrap();
        device.source = source;
        device.role = DeviceRole::Instrument;
        let mut by_hand = gone.clone();
        let command = Command::Track(commands::track::Command::Restore {
            track: track.clone(),
            snapshot: bad,
            listeners: listeners.clone(),
            exact,
        });
        let err = run(&command, &mut by_hand, &mut fresh()).unwrap_err();
        assert!(err.to_string().contains(said), "{name}: {err}");
        assert_eq!(by_hand, gone, "{name}: a refusal leaves the state");
    }
    // The same device with only the undeclared key goes back.
    let mut ok = s.clone();
    run(&restore(snapshot), &mut ok, &mut fresh()).unwrap();
    assert_eq!(ok.project, f.state.project);
}
