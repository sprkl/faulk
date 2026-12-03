//! #1069: the undo of `preset.load` (a `preset.restore_device`) gives back exactly the device
//! before: a value out of its range stays out of it, a parameter the device does not hold stays
//! absent. A restore sent by hand keeps its checks.

use crate::preset_examples::{ROUND_BASS, factory, fx, p, reference};
use ::project::IdGenerator;
use ::project::preset::PresetLocation;
use commands::testing::context;
use commands::{Command, CommandError, Context, State, Undo, history, preset, run};
use serde_json::json;

fn fresh() -> Context {
    let mut ctx = context();
    ctx.ids = IdGenerator::new(1_750_000_000_000, 0x00EF_1000_0000_0000_0000);
    ctx
}

fn undo(s: &mut State) -> Result<(), CommandError> {
    run(
        &Command::History(history::Command::Undo {}),
        s,
        &mut fresh(),
    )
    .map(|_| ())
}

fn redo(s: &mut State) -> Result<(), CommandError> {
    run(
        &Command::History(history::Command::Redo {}),
        s,
        &mut fresh(),
    )
    .map(|_| ())
}

#[derive(Clone, Copy, Debug)]
enum Bad {
    /// A value out of its range, which `project.open` keeps.
    Range,
    /// Parameters the device does not hold, which the preset sets.
    Missing,
    /// Both at once.
    Both,
    Sound,
}

fn state_with(bad: Bad) -> (State, ::project::DeviceId) {
    let f = fx();
    let mut s = f.state.clone();
    let device = s.project.device_mut(&f.synth).unwrap();
    if matches!(bad, Bad::Range | Bad::Both) {
        device.params.insert("attack".into(), 1.0e9);
        device.params.insert("waveform".into(), -3.0);
    }
    if matches!(bad, Bad::Missing | Bad::Both) {
        device.params.remove("gain");
        device.params.remove("release");
    }
    s.project.validate().unwrap();
    s.history = State::new(s.project.clone()).history;
    (s, f.synth)
}

#[test]
fn undoing_a_preset_load_is_exact_when_the_device_is_outside_the_rules() {
    for bad in [Bad::Range, Bad::Missing, Bad::Both, Bad::Sound] {
        for name in ["factory", "project", "library"] {
            let (mut s, synth) = state_with(bad);
            let f = fx();
            let preset = match name {
                "factory" => factory(ROUND_BASS),
                "project" => reference(PresetLocation::Project, &f.warm),
                _ => reference(PresetLocation::Library, &f.bright),
            };
            let before = s.project.clone();
            let load = p(preset::Command::Load {
                device: synth,
                preset,
            });
            run(&load, &mut s, &mut fresh()).unwrap();
            let after = s.project.clone();
            assert_ne!(after, before, "{bad:?} {name}");
            for _ in 0..2 {
                undo(&mut s).unwrap_or_else(|e| panic!("{bad:?} {name}: {e}"));
                assert_eq!(s.project, before, "{bad:?} {name}: undo");
                redo(&mut s).unwrap_or_else(|e| panic!("{bad:?} {name}: {e}"));
                assert_eq!(s.project, after, "{bad:?} {name}: redo");
            }
        }
    }
}

#[test]
fn a_restore_device_sent_by_hand_still_clamps_and_the_flags_are_not_sendable() {
    let (mut s, synth) = state_with(Bad::Sound);
    let sent = json!({
        "type": "preset.restore_device", "device": synth, "params": {"attack": 1.0e9},
    });
    let command: Command = serde_json::from_value(sent.clone()).unwrap();
    run(&command, &mut s, &mut fresh()).unwrap();
    let attack = s.project.device(&synth).unwrap().params["attack"];
    assert!(attack < 1.0e9, "clamped: {attack}");
    for field in ["exact", "absent"] {
        let mut with = sent.clone();
        with[field] = json!(true);
        let err = serde_json::from_value::<Command>(with).unwrap_err();
        assert!(err.to_string().contains("unknown field"), "{field}: {err}");
    }
}

#[test]
fn a_sound_device_keeps_its_plain_inverse() {
    let (mut s, synth) = state_with(Bad::Sound);
    let load = p(preset::Command::Load {
        device: synth,
        preset: factory(ROUND_BASS),
    });
    let outcome = run(&load, &mut s, &mut fresh()).unwrap();
    let Undo::Inverse(back) = outcome.undo else {
        panic!("an inverse")
    };
    let Command::Preset(preset::Command::RestoreDevice { exact, absent, .. }) = *back else {
        panic!("a restore of a device")
    };
    assert!(!exact && absent.is_empty());
}

#[test]
fn the_undo_of_a_restore_device_sent_by_hand_is_exact_too() {
    let (mut s, synth) = state_with(Bad::Both);
    let before = s.project.clone();
    let sent = json!({
        "type": "preset.restore_device", "device": synth,
        "params": {"gain": 0.25, "attack": 3.0},
    });
    let command: Command = serde_json::from_value(sent).unwrap();
    run(&command, &mut s, &mut fresh()).unwrap();
    let after = s.project.clone();
    assert_ne!(after, before);
    for _ in 0..2 {
        undo(&mut s).unwrap();
        assert_eq!(s.project, before);
        redo(&mut s).unwrap();
        assert_eq!(s.project, after);
    }
}

#[test]
fn undoing_a_preset_delete_or_rename_is_exact_with_the_device_showing_it() {
    for location in [PresetLocation::Project, PresetLocation::Library] {
        for rename in [false, true] {
            let f = fx();
            let id = if location == PresetLocation::Project {
                &f.warm
            } else {
                &f.bright
            };
            let reference = reference(location, id);
            let command = if rename {
                p(preset::Command::Rename {
                    preset: reference,
                    name: "\u{e9}".repeat(::project::limits::MAX_NAME_CHARS),
                })
            } else {
                p(preset::Command::Delete { preset: reference })
            };
            let mut s = f.state.clone();
            s.history = State::new(s.project.clone()).history;
            let before = (s.project.clone(), s.library.clone());
            run(&command, &mut s, &mut fresh()).unwrap();
            let after = (s.project.clone(), s.library.clone());
            assert_ne!(before, after, "{location:?} {rename}");
            for _ in 0..2 {
                undo(&mut s).unwrap();
                assert_eq!((&s.project, &s.library), (&before.0, &before.1));
                redo(&mut s).unwrap();
                assert_eq!((&s.project, &s.library), (&after.0, &after.1));
            }
        }
    }
}
