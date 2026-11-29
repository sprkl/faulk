//! The time-signature changes (#990): a fixture with two changes, and one example of each
//! command.

#![allow(dead_code)]

use ::project::{MeterPoint, Tick, TimeSignature};
use commands::testing::fixture;
use commands::{Command, State, arrangement};

/// A bar of 4/4.
pub const BAR: i64 = 3840;
/// A bar of 6/8.
pub const BAR_6_8: i64 = 2880;
/// Where 6/8 starts: bar 5.
pub const SIX_EIGHT_AT: i64 = BAR * 4;
/// Where 4/4 comes back: bar 8, three bars of 6/8 later (tick 24000, no bar line of 4/4
/// counted from 0, so removing the 6/8 is refused).
pub const BACK_AT: i64 = SIX_EIGHT_AT + 3 * BAR_6_8;

pub fn six_eight() -> TimeSignature {
    TimeSignature::new(6, 8).unwrap()
}

pub fn fx() -> State {
    let mut state = fixture().state;
    state.project.meter.extend([
        MeterPoint {
            tick: Tick(SIX_EIGHT_AT),
            signature: six_eight(),
        },
        MeterPoint {
            tick: Tick(BACK_AT),
            signature: TimeSignature::COMMON,
        },
    ]);
    state.project.validate().unwrap();
    state
}

pub fn k(c: arrangement::Command) -> Command {
    Command::Arrangement(c)
}

pub fn examples() -> Vec<(Command, State)> {
    let s = fx();
    let on = |c: arrangement::Command| (k(c), s.clone());
    vec![
        on(arrangement::Command::SetTimeSignatureChange {
            tick: Tick(BACK_AT + BAR * 2),
            numerator: 3,
            denominator: 4,
        }),
        on(arrangement::Command::SetTimeSignatureChange {
            tick: Tick(BACK_AT),
            numerator: 2,
            denominator: 4,
        }),
        on(arrangement::Command::MoveTimeSignatureChange {
            from_tick: Tick(BACK_AT),
            to_tick: Tick(BACK_AT + BAR_6_8),
        }),
        on(arrangement::Command::RemoveTimeSignatureChange {
            tick: Tick(BACK_AT),
        }),
        on(arrangement::Command::ListTimeSignatureChanges {}),
    ]
}
