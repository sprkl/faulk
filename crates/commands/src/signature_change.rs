//! `arrangement.time_signature_change.*`: the time-signature changes of the timeline (#990):
//! set, move, remove and list. Declared in the arrangement domain (`arrangement.rs`, the
//! sixteen domains are frozen); applied here. From the bar that starts at a change's tick the
//! project counts in its signature, until the next change; the starting signature is
//! `transport.set_time_signature`'s. A tick keeps its duration and the tempo does not change:
//! only the count of bars and beats does (4/4 to 6/8 keeps the eighth note).
//!
//! The contract, repeated in the descriptions for agents:
//!
//! - **Changes are `edit`s**: undoable and saved with the project (`project.json`, the
//!   `meter` list after its starting point).
//! - A change stands at the start of a bar after the first (a bar line of the meter in force,
//!   [`engine::time::Meter`]), at most 2^40 ticks; one change per tick; at most
//!   [`MAX_SIGNATURE_CHANGES`].
//! - Changes are stored at their tick; only the time edits (`arrangement.insert_time`,
//!   `delete_time`) move them, with the time; what follows a deletion keeps its signature: the
//!   last change of the range goes to its start, the others go (#962). An edit of the meter (this module's, `transport.set_time_signature`, a time
//!   edit) that would leave a later
//!   time-signature change that starts a bar off a bar line is refused with a message
//!   naming its bar ([`check_meter`], [`check_moved`]). `arrangement.restore_time` (the
//!   inverse of the time edits, and of these commands in the case below) writes a list as it
//!   is given, without that check. Key changes are not held to it: like before, they may end up
//!   off a bar line, where they still apply from their tick.
//! - A change is identified by its tick. `set` on an occupied tick replaces it; `move` onto
//!   an occupied tick is refused, so that an undo is a plain inverse command, except from a
//!   meter that holds a change off a bar line: the checks above could refuse that inverse, so
//!   it is `arrangement.restore_time`, which puts the meter back as it was (#999). An edit's
//!   own checks are the same from any meter.
//! - A command that changes nothing returns no inverse and no event.

use crate::arrangement::{Command, Output};
use crate::contract::{CommandError, Outcome, ProjectEvent, State, Undo};
use engine::time::Meter;
use project::limits::{MAX_SIGNATURE_CHANGES, MAX_TICK};
use project::{MeterPoint, Project, Tick, TimeSignature};

/// A time-signature change as `arrangement.time_signature_change.list` answers it.
#[derive(
    Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize, schemars::JsonSchema,
)]
#[serde(deny_unknown_fields)]
pub struct SignatureChangeInfo {
    /// Where it stands, in ticks.
    pub tick: Tick,
    /// The bar it starts, 1 being the first, counted by the signatures in force.
    pub bar: u32,
    /// Beats per bar from there.
    pub numerator: u8,
    /// The note value of one beat from there (4 = quarter note).
    pub denominator: u8,
}

type Out = Outcome<Command, Output>;

fn invalid(field: &str, message: impl Into<String>) -> CommandError {
    CommandError::Invalid {
        field: field.into(),
        message: message.into(),
    }
}

/// The 1-based bar of `tick` under `meter`, for a message.
fn bar_number(meter: Meter<'_>, tick: Tick) -> i64 {
    meter.bar_position(tick).bar.saturating_add(1)
}

/// Whether `changes` (the list an edit leaves, after the starting signature `start`) keeps
/// every time-signature change that started a bar on a bar line of the signature before it;
/// a change new to the list must start one too. A change already off a bar line (a file
/// merged from two branches, or a list `arrangement.restore_time` wrote) does not block the
/// edit. The
/// refusal, on `field`, names the bar of the first change in question as the project counts
/// it before the edit. Key changes are not checked: they may stand off a bar line, as before.
pub(crate) fn check_meter(
    project: &Project,
    field: &str,
    start: TimeSignature,
    changes: &[MeterPoint],
) -> Result<(), CommandError> {
    let kept: Vec<_> = changes.iter().map(|c| (c.tick, *c)).collect();
    check_moved(project, field, start, &kept).map(|_| ())
}

/// [`check_meter`] for an edit that moves changes (a time edit, #962): each comes with the tick
/// it stands at before the edit, which names its bar in the refusal and tells whether it was
/// off a bar line already. Answers the project's whole `meter` after the edit.
pub(crate) fn check_moved(
    project: &Project,
    field: &str,
    start: TimeSignature,
    moved: &[(Tick, MeterPoint)],
) -> Result<Vec<MeterPoint>, CommandError> {
    let before = project.meter_map();
    let old = project.signature_changes();
    let changes: Vec<MeterPoint> = moved.iter().map(|(_, change)| *change).collect();
    let mut previous = Tick::ZERO;
    for (i, (origin, change)) in moved.iter().enumerate() {
        if change.tick <= previous {
            return Err(invalid(
                field,
                "time-signature changes stand after the first bar, one per bar",
            ));
        }
        previous = change.tick;
        if Meter::new(start, &changes[..i]).is_bar_start(change.tick) {
            continue;
        }
        // Off a bar line after the edit: refused unless it already was one before.
        let was_off = old.iter().position(|c| c.tick == *origin).is_some_and(|j| {
            !Meter::new(project.time_signature(), &old[..j]).is_bar_start(*origin)
        });
        if !was_off {
            return Err(invalid(
                field,
                format!(
                    "the time-signature change at bar {} would no longer start a bar: move or remove it first",
                    bar_number(before, *origin)
                ),
            ));
        }
    }
    let first = MeterPoint {
        tick: Tick::ZERO,
        signature: start,
    };
    Ok(std::iter::once(first).chain(changes).collect())
}

/// The meter `arrangement.restore_time` writes: the model's rules (`Project::validate`), not
/// the bar lines, so that an undo gives back a change that stood inside a bar.
pub(crate) fn check_restored(meter: &[MeterPoint]) -> Result<(), CommandError> {
    if meter.len().saturating_sub(1) > MAX_SIGNATURE_CHANGES {
        return Err(CommandError::Limit {
            entity: "time signature changes".into(),
            max: MAX_SIGNATURE_CHANGES as u64,
        });
    }
    let starts = meter.first().is_some_and(|p| p.tick == Tick::ZERO);
    let ordered = meter.windows(2).all(|p| p[0].tick < p[1].tick);
    if !starts || !ordered || meter.iter().any(|p| p.tick.get() > MAX_TICK) {
        return Err(invalid(
            "meter",
            format!(
                "the starting signature is at tick 0, then the changes in order, one per tick, up to {MAX_TICK}"
            ),
        ));
    }
    Ok(())
}

fn signature(numerator: u8, denominator: u8) -> Result<TimeSignature, CommandError> {
    TimeSignature::new(numerator, denominator).ok_or_else(|| {
        invalid(
            "numerator",
            format!(
                "a numerator is 1 to 32 and a denominator a power of two from 1 to 32, not {numerator}/{denominator}"
            ),
        )
    })
}

/// The tick must be the start of a bar after the first, of the meter `meter`.
fn check_tick(meter: Meter<'_>, field: &str, tick: Tick) -> Result<(), CommandError> {
    if tick.get() == 0 {
        return Err(invalid(
            field,
            "the starting signature is not a change: set it with transport.set_time_signature",
        ));
    }
    if tick.get() < 0 || tick.get() > MAX_TICK || !meter.is_bar_start(tick) {
        let floor = meter.bar_floor(tick).get();
        return Err(invalid(
            field,
            format!(
                "a time-signature change is at the start of a bar (the bar holding tick {} starts at {floor}), up to {MAX_TICK}",
                tick.get()
            ),
        ));
    }
    Ok(())
}

fn not_found(tick: Tick) -> CommandError {
    CommandError::NotFound {
        entity: "time signature change".into(),
        id: tick.get().to_string(),
    }
}

/// Whether a time-signature change stands off a bar line of the signature before it (a file
/// merged from two branches, or a list `arrangement.restore_time` wrote). The inverse of an
/// edit of such a meter is not held to the bar lines (#999): it would not always pass a check
/// that the edit passed. When no change is off a bar line, the plain inverse passes: it gives
/// back a list whose changes all start a bar.
pub(crate) fn holds_off_bar(project: &Project) -> bool {
    Meter::check(project.time_signature(), project.signature_changes()).is_err()
}

/// Writes the changes `list` and answers with the inverse: `plain`, or the meter as it was
/// when a change in it stood off a bar line ([`holds_off_bar`]).
fn edited(state: &mut State, list: Vec<MeterPoint>, output: Output, plain: Command) -> Out {
    let inverse = if holds_off_bar(&state.project) {
        Command::RestoreTime {
            edits: vec![],
            lanes: vec![],
            transport: None,
            markers: vec![],
            keys: None,
            meter: state.project.meter.clone(),
            exact: false,
        }
    } else {
        plain
    };
    store(state, list);
    Outcome {
        output,
        undo: Undo::Inverse(Box::new(inverse)),
        events: vec![ProjectEvent::SignatureChangesChanged {}],
        control: vec![],
    }
}

fn unchanged(output: Output) -> Out {
    Outcome {
        output,
        undo: Undo::None,
        events: vec![],
        control: vec![],
    }
}

/// The changes with `change` in its place (replacing the one at its tick).
fn with(changes: &[MeterPoint], change: MeterPoint) -> Vec<MeterPoint> {
    let mut list = changes.to_vec();
    match list.binary_search_by_key(&change.tick, |c| c.tick) {
        Ok(i) => list[i] = change,
        Err(i) => list.insert(i, change),
    }
    list
}

fn without(changes: &[MeterPoint], tick: Tick) -> Vec<MeterPoint> {
    changes.iter().filter(|c| c.tick != tick).copied().collect()
}

/// Writes the changes after the starting point of the project's meter.
fn store(state: &mut State, changes: Vec<MeterPoint>) {
    let start = state.project.time_signature();
    let meter = &mut state.project.meter;
    // The starting point first (a project always has it; `validate` refuses one without).
    if meter.first().is_none_or(|p| p.tick != Tick::ZERO) {
        meter.insert(
            0,
            MeterPoint {
                tick: Tick::ZERO,
                signature: start,
            },
        );
    }
    meter.truncate(1);
    meter.extend(changes);
}

fn set_command(change: MeterPoint) -> Command {
    Command::SetTimeSignatureChange {
        tick: change.tick,
        numerator: change.signature.numerator(),
        denominator: change.signature.denominator(),
    }
}

/// Applies a time-signature change command of the arrangement domain; `None` for any other
/// command.
pub(crate) fn apply(command: &Command, state: &mut State) -> Option<Result<Out, CommandError>> {
    matches!(
        command,
        Command::SetTimeSignatureChange { .. }
            | Command::MoveTimeSignatureChange { .. }
            | Command::RemoveTimeSignatureChange { .. }
            | Command::ListTimeSignatureChanges {}
    )
    .then(|| run(command, state))
}

fn run(command: &Command, state: &mut State) -> Result<Out, CommandError> {
    let start = state.project.time_signature();
    let changes = state.project.signature_changes().to_vec();
    match command {
        Command::SetTimeSignatureChange {
            tick,
            numerator,
            denominator,
        } => {
            let new = signature(*numerator, *denominator)?;
            // The bar line is the one of the meter before the change: a change at a tick
            // never moves the bar lines before it.
            check_tick(state.project.meter_map(), "tick", *tick)?;
            let existing = changes.iter().find(|c| c.tick == *tick).copied();
            if existing.is_none() && changes.len() >= MAX_SIGNATURE_CHANGES {
                return Err(CommandError::Limit {
                    entity: "time signature changes".into(),
                    max: MAX_SIGNATURE_CHANGES as u64,
                });
            }
            // The signature in force at `tick` before the command.
            let previous = state.project.meter_map().signature_at(*tick);
            let output = Output::SetTimeSignatureChange {
                replaced: existing.is_some(),
                previous_numerator: previous.numerator(),
                previous_denominator: previous.denominator(),
            };
            if existing.is_some_and(|c| c.signature == new) {
                return Ok(unchanged(output));
            }
            let change = MeterPoint {
                tick: *tick,
                signature: new,
            };
            let list = with(&changes, change);
            check_meter(&state.project, "tick", start, &list)?;
            let inverse = match existing {
                Some(old) => set_command(old),
                None => Command::RemoveTimeSignatureChange { tick: *tick },
            };
            Ok(edited(state, list, output, inverse))
        }
        Command::MoveTimeSignatureChange { from_tick, to_tick } => {
            let Some(change) = changes.iter().find(|c| c.tick == *from_tick).copied() else {
                return Err(not_found(*from_tick));
            };
            if from_tick == to_tick {
                return Ok(unchanged(Output::MoveTimeSignatureChange {}));
            }
            if changes.iter().any(|c| c.tick == *to_tick) {
                return Err(invalid(
                    "to_tick",
                    "a time-signature change already stands there: remove it first",
                ));
            }
            // Where it goes must be a bar start of the meter without it.
            let rest = without(&changes, *from_tick);
            check_tick(Meter::new(start, &rest), "to_tick", *to_tick)?;
            let list = with(
                &rest,
                MeterPoint {
                    tick: *to_tick,
                    signature: change.signature,
                },
            );
            check_meter(&state.project, "to_tick", start, &list)?;
            Ok(edited(
                state,
                list,
                Output::MoveTimeSignatureChange {},
                Command::MoveTimeSignatureChange {
                    from_tick: *to_tick,
                    to_tick: *from_tick,
                },
            ))
        }
        Command::RemoveTimeSignatureChange { tick } => {
            let change = changes
                .iter()
                .find(|c| c.tick == *tick)
                .copied()
                .ok_or_else(|| not_found(*tick))?;
            let list = without(&changes, *tick);
            check_meter(&state.project, "tick", start, &list)?;
            Ok(edited(
                state,
                list,
                Output::RemoveTimeSignatureChange {
                    numerator: change.signature.numerator(),
                    denominator: change.signature.denominator(),
                },
                set_command(change),
            ))
        }
        Command::ListTimeSignatureChanges {} => {
            let meter = state.project.meter_map();
            Ok(crate::query::answer(Output::ListTimeSignatureChanges {
                time_signature_changes: changes
                    .iter()
                    .map(|c| SignatureChangeInfo {
                        tick: c.tick,
                        bar: u32::try_from(bar_number(meter, c.tick)).unwrap_or(u32::MAX),
                        numerator: c.signature.numerator(),
                        denominator: c.signature.denominator(),
                    })
                    .collect(),
            }))
        }
        _ => Err(CommandError::Unsupported {
            command: command.name().into(),
        }),
    }
}
