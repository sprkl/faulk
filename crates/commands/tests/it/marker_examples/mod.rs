//! The section markers (#473): a fixture with two markers, and one example of each command.

#![allow(dead_code)]

use ::project::{Marker, MarkerId, Rgb, Tick};

/// The colour of the fixture's chorus: a hue of the palette.
pub const CHORUS_COLOR: Rgb = Rgb::new(0x4a, 0xc4, 0x95);
use commands::testing::fixture;
use commands::{Command, State, arrangement};

pub struct Fx {
    pub state: State,
    pub verse: MarkerId,
    pub chorus: MarkerId,
}

pub fn fx() -> Fx {
    let mut state = fixture().state;
    let verse = MarkerId::parse("01HF0000000000000000000M01").unwrap();
    let chorus = MarkerId::parse("01HF0000000000000000000M02").unwrap();
    state.project.markers.insert(
        verse.clone(),
        Marker {
            tick: Tick(0),
            name: "Verse".into(),
            color: None,
        },
    );
    state.project.markers.insert(
        chorus.clone(),
        Marker {
            tick: Tick(3840 * 8),
            name: "Chorus".into(),
            color: Some(CHORUS_COLOR),
        },
    );
    state.project.validate().unwrap();
    Fx {
        state,
        verse,
        chorus,
    }
}

pub fn m(c: arrangement::Command) -> Command {
    Command::Arrangement(c)
}

pub fn examples() -> Vec<(Command, State)> {
    let f = fx();
    let on = |c: arrangement::Command| (m(c), f.state.clone());
    let mut gone = f.state.clone();
    gone.project.markers.remove(&f.chorus);
    vec![
        on(arrangement::Command::AddMarker {
            tick: Tick(3840 * 16),
            name: Some("  Bridge ".into()),
            color: Some(Rgb::new(0x6b, 0xaf, 0xff)),
        }),
        on(arrangement::Command::AddMarker {
            tick: Tick(3840 * 4),
            name: None,
            color: None,
        }),
        on(arrangement::Command::RenameMarker {
            marker: f.verse.clone(),
            name: "Intro".into(),
        }),
        on(arrangement::Command::MoveMarker {
            marker: f.chorus.clone(),
            tick: Tick(3840 * 12),
        }),
        on(arrangement::Command::DeleteMarker {
            marker: f.verse.clone(),
        }),
        (
            m(arrangement::Command::RestoreMarker {
                marker: f.chorus.clone(),
                tick: Tick(3840 * 8),
                name: "Chorus".into(),
                color: Some(CHORUS_COLOR),
            }),
            gone,
        ),
        on(arrangement::Command::SetMarkerColor {
            marker: f.verse.clone(),
            color: Some(Rgb::new(0xf0, 0x80, 0x98)),
        }),
        on(arrangement::Command::SetMarkerColor {
            marker: f.chorus.clone(),
            color: None,
        }),
    ]
}
