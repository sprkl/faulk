//! A key change (#953) crossed by a track whose blocks are cut into sub-blocks (#1107), built by
//! commands only: Lattice before the fixture's synth at its defaults (the project's scale, the
//! nearest note), C major with a change to D major at bar 2, a two-bar clip with C#4 on the
//! downbeat of each bar (C major plays it as C4, D major keeps C#4). The track's blocks are cut
//! by an automation lane on the synth's gain (a slope: a cut at every control frame) or by a
//! loop over the clip (a cut at the wrap). Shared by the engine's allocation test and the
//! native/WASM render test. At 120 BPM in 4/4 a bar is 2 s.

use commands::testing;
use commands::{Command, Output, arrangement, automation, clip, device, project as p, transport};
use project::{AutomationTarget, Note, ScaleKind, Shape, Tick, TickLoop};

use crate::scenario::{Scenario, Session};

/// The pitch of the clip's notes: C#4, out of C major, in D major.
pub const PLAYED: u8 = 61;
/// What Lattice makes of it in C major: C4 (nearest, a tie goes down).
pub const IN_C: u8 = 60;
/// The key change, on the downbeat of bar 2.
pub const CHANGE_TICK: i64 = 3840;
/// How long the song is rendered: the loop wraps at 4 s and plays bar 1 again.
pub const END_SECS: f32 = 6.0;

/// What cuts the track's blocks.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Cuts {
    /// A gain lane of the synth that moves over the whole song.
    pub lane: bool,
    /// A loop over the two bars of the clip, on.
    pub looped: bool,
}

fn note(start: i64) -> Note {
    Note {
        start: Tick(start),
        pitch: PLAYED,
        length: Tick(1920),
        velocity: 110,
        cents: 0,
        chance: Note::DEFAULT_CHANCE,
        repeat: Note::DEFAULT_REPEAT,
    }
}

fn set(s: &mut Session, device: &project::DeviceId, param: &str, value: f64) {
    s.run(Command::Device(device::Command::SetParam {
        device: device.clone(),
        param: param.into(),
        value,
    }));
}

/// The song, played from the start for [`END_SECS`].
pub fn song(cuts: Cuts) -> Scenario {
    let f = testing::fixture();
    let mut s = Session::from_state(f.state.clone(), testing::context());
    s.run(Command::Project(p::Command::SetScale {
        root: 0,
        mode: ScaleKind::Major,
    }));
    s.run(Command::Device(device::Command::Insert {
        track: Some(f.track.clone()),
        master: false,
        kind: "faulk.lattice".into(),
        index: 0,
    }));
    set(&mut s, &f.device, "release", 0.2);
    set(&mut s, &f.device, "gain", 0.5);
    s.run(Command::Arrangement(arrangement::Command::SetKeyChange {
        tick: Tick(CHANGE_TICK),
        root: 2,
        mode: ScaleKind::Major,
    }));
    let Output::Clip(clip::Output::Create { clip: c, .. }) =
        s.exec(Command::Clip(clip::Command::Create {
            track: f.track.clone(),
            at: clip::ClipTarget::Arrangement { start: Tick(0) },
            length: Some(Tick(2 * CHANGE_TICK)),
            name: None,
        }))
    else {
        panic!("a clip")
    };
    s.run(Command::Clip(clip::Command::NotesAdd {
        clip: c,
        notes: vec![note(0), note(CHANGE_TICK)],
    }));
    if cuts.lane {
        let Output::Automation(automation::Output::LaneCreate { lane }) =
            s.exec(Command::Automation(automation::Command::LaneCreate {
                track: Some(f.track.clone()),
                master: false,
                target: AutomationTarget::Device {
                    device: f.device.clone(),
                    param: "gain".into(),
                },
            }))
        else {
            panic!("a lane")
        };
        let point = |tick: i64, value: f64| automation::Point {
            tick: Tick(tick),
            value,
            shape: Shape::Linear,
        };
        s.run(Command::Automation(automation::Command::PointsAdd {
            lane,
            points: vec![point(0, 0.45), point(4 * CHANGE_TICK, 0.55)],
        }));
    }
    if cuts.looped {
        s.run(Command::Transport(transport::Command::SetLoop {
            loop_region: Some(TickLoop {
                start: Tick(0),
                end: Tick(2 * CHANGE_TICK),
            }),
            enabled: Some(true),
        }));
    }
    s.run(Command::Transport(transport::Command::Seek {
        tick: Tick(0),
    }));
    s.run(Command::Transport(transport::Command::Play {}));
    s.render_secs(END_SECS);
    s.into_scenario()
}
