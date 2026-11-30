//! #999: an undo puts back exactly the state before, a time-signature change or a key change
//! that stood inside a bar included (a project merged from two branches, a key change left
//! there by another signature). The user's own edit keeps the bar check and its refusal.

use crate::signature_change_examples::{BAR, BAR_6_8, fx as meter_fx, k};
use ::project::file::{MemFs, OpenOptions, SaveOptions, SaveState, open, save};
use ::project::{IdGenerator, TimeSignature};
use ::project::{KeyChange, Marker, MarkerId, MeterPoint, Scale, ScaleKind, ScaleMode, Tick};
use commands::arrangement::{Command as A, KeysRecord};
use commands::testing::{check, check_refusal, context};
use commands::{Author, Command, CommandError, Context, State, Undo, history, run, transport};
use engine::time::Meter;
use std::collections::{BTreeMap, BTreeSet};

/// A bar of 3/4.
const BAR_3_4: i64 = 2880;

fn point(tick: i64, numerator: u8, denominator: u8) -> MeterPoint {
    MeterPoint {
        tick: Tick(tick),
        signature: TimeSignature::new(numerator, denominator).unwrap(),
    }
}

fn key(tick: i64, root: u8) -> KeyChange {
    KeyChange {
        tick: Tick(tick),
        scale: Some(Scale {
            root,
            mode: ScaleMode::Major,
        }),
    }
}

/// A project with this meter, the starting signature first.
fn with_meter(meter: &[(i64, u8, u8)]) -> State {
    let mut s = commands::testing::fixture().state;
    s.project.meter = meter.iter().map(|(t, n, d)| point(*t, *n, *d)).collect();
    s.project.validate().unwrap();
    s
}

/// A project merged from two branches: one put a change at bar 2 of 4/4, the other made the
/// song 3/4. Written with the folder format and opened.
fn merged() -> State {
    let mut s = with_meter(&[(0, 3, 4), (BAR, 6, 8), (BAR + 2 * BAR_6_8, 4, 4)]);
    s.project.color_uncolored_tracks();
    let mut fs = MemFs::new();
    let options = SaveOptions::default();
    save(&mut fs, &s.project, &mut SaveState::new(), None, &options).unwrap();
    let opened = open(&fs, &OpenOptions::default()).unwrap().project;
    assert_eq!(opened, s.project);
    s.project = opened;
    s
}

fn set(tick: i64, numerator: u8, denominator: u8) -> Command {
    k(A::SetTimeSignatureChange {
        tick: Tick(tick),
        numerator,
        denominator,
    })
}

fn moved(from: i64, to: i64) -> Command {
    k(A::MoveTimeSignatureChange {
        from_tick: Tick(from),
        to_tick: Tick(to),
    })
}

fn remove(tick: i64) -> Command {
    k(A::RemoveTimeSignatureChange { tick: Tick(tick) })
}

fn start(numerator: u8, denominator: u8) -> Command {
    serde_json::from_value(serde_json::json!({
        "type": "transport.set_time_signature",
        "numerator": numerator,
        "denominator": denominator,
    }))
    .unwrap()
}

fn h(command: history::Command) -> Command {
    Command::History(command)
}

fn undo(s: &mut State) {
    run(&h(history::Command::Undo {}), s, &mut context()).unwrap();
}

fn redo(s: &mut State) {
    run(&h(history::Command::Redo {}), s, &mut context()).unwrap();
}

fn meter(s: &State) -> Vec<(i64, u8, u8)> {
    s.project
        .meter
        .iter()
        .map(|p| {
            let sig = p.signature;
            (p.tick.get(), sig.numerator(), sig.denominator())
        })
        .collect()
}

/// Whether every time-signature change starts a bar of the signature before it.
fn on_bar_lines(s: &State) -> bool {
    Meter::check(s.project.time_signature(), &s.project.meter[1..]).is_ok()
}

/// Runs the commands, each one history entry, then undoes everything and redoes everything,
/// twice: every state on the way is the exact one. Answers the state after the last command.
fn chain(from: &State, commands: &[Command]) -> State {
    let mut s = from.clone();
    let mut states = vec![s.project.clone()];
    for command in commands {
        check(command, &s, &context()).unwrap();
        run(command, &mut s, &mut context()).unwrap_or_else(|e| panic!("{command:?}: {e}"));
        s.project.validate().unwrap();
        states.push(s.project.clone());
    }
    assert_eq!(
        s.history.undo.len(),
        from.history.undo.len() + commands.len()
    );
    for round in 0..2 {
        for (i, expected) in states.iter().enumerate().rev().skip(1) {
            undo(&mut s);
            assert_eq!(s.project, *expected, "round {round}: undo of {i}");
        }
        for (i, expected) in states.iter().enumerate().skip(1) {
            redo(&mut s);
            assert_eq!(s.project, *expected, "round {round}: redo of {i}");
        }
    }
    s
}

#[test]
fn an_off_bar_change_removed_moved_or_replaced_comes_back() {
    let s = with_meter(&[(0, 4, 4), (5000, 6, 8)]);
    let after = chain(&s, &[remove(5000)]);
    assert_eq!(meter(&after), [(0, 4, 4)]);
    let after = chain(&s, &[moved(5000, 2 * BAR)]);
    assert_eq!(meter(&after), [(0, 4, 4), (2 * BAR, 6, 8)]);
    let after = chain(&s, &[set(5000, 5, 8)]);
    assert_eq!(meter(&after), [(0, 4, 4), (5000, 5, 8)]);
    // One edit after the other, then back to the first state.
    let edits = [
        set(5000, 3, 4),
        moved(5000, BAR),
        set(BAR, 4, 4),
        remove(BAR),
    ];
    chain(&s, &edits);
    // A change on a bar line of the off-bar one's signature, edited next to it.
    let far = 5000 + 2 * BAR_6_8;
    let s = with_meter(&[(0, 4, 4), (5000, 6, 8), (far, 3, 4)]);
    chain(&s, &[remove(far), remove(5000)]);
    chain(&s, &[moved(far, 5000 + BAR_6_8), set(5000, 6, 16)]);
}

#[test]
fn the_undo_of_an_edit_that_brought_an_off_bar_change_onto_a_bar_line_is_not_refused() {
    let cases = [
        // A new change, then a replaced one: 6/8 at 6720 is on a bar line of 3/4 from bar 2.
        (
            with_meter(&[(0, 4, 4), (BAR + BAR_3_4, 6, 8)]),
            set(BAR, 3, 4),
        ),
        (
            with_meter(&[(0, 4, 4), (BAR, 5, 4), (BAR + BAR_3_4, 6, 8)]),
            set(BAR, 3, 4),
        ),
        // A moved one, then a removed one.
        (
            with_meter(&[(0, 4, 4), (2 * BAR, 3, 4), (3 * BAR + BAR_3_4, 6, 8)]),
            moved(2 * BAR, 3 * BAR),
        ),
        (
            with_meter(&[(0, 4, 4), (BAR, 3, 4), (3 * BAR, 6, 8)]),
            remove(BAR),
        ),
        // The starting signature.
        (with_meter(&[(0, 4, 4), (BAR_3_4, 6, 8)]), start(3, 4)),
    ];
    for (s, command) in cases {
        assert!(!on_bar_lines(&s), "{command:?}");
        let after = chain(&s, std::slice::from_ref(&command));
        assert!(on_bar_lines(&after), "{command:?}");
    }
    // Further edits of the starting signature, the change gone at the end.
    let s = with_meter(&[(0, 4, 4), (BAR_3_4, 6, 8)]);
    let edits = [start(3, 4), start(6, 8), remove(BAR_3_4), start(4, 4)];
    chain(&s, &edits);
}

#[test]
fn the_undo_holds_across_a_starting_signature_changed_in_between() {
    // The issue: a key change at bar 2, then 3/4, then the key change removed (or moved).
    let mut s = with_meter(&[(0, 4, 4)]);
    s.project.key_changes = vec![key(BAR, 2)];
    let remove_key = k(A::RemoveKeyChange { tick: Tick(BAR) });
    chain(&s, &[start(3, 4), remove_key, start(4, 4)]);
    let move_key = k(A::MoveKeyChange {
        from_tick: Tick(BAR),
        to_tick: Tick(BAR_3_4),
    });
    chain(&s, &[start(3, 4), move_key, start(5, 4)]);
    // The same with a time-signature change, the starting signature changed before and after.
    let s = merged();
    let far = BAR + 2 * BAR_6_8;
    assert!(!on_bar_lines(&s));
    chain(&s, &[start(4, 4), remove(far), remove(BAR), start(5, 4)]);
    let edits = [
        moved(far, BAR + BAR_6_8),
        start(5, 4),
        set(BAR, 6, 16),
        start(3, 4),
        remove(BAR + BAR_6_8),
        moved(BAR, 2 * BAR_3_4),
    ];
    chain(&s, &edits);
}

fn agent() -> Context {
    let mut ctx = context();
    ctx.author = Author::Agent {
        name: "assistant".into(),
    };
    ctx
}

#[test]
fn the_undo_holds_after_an_agents_edits_and_in_a_group() {
    let from = merged();
    let far = BAR + 2 * BAR_6_8;
    let mut s = from.clone();
    run(&remove(far), &mut s, &mut context()).unwrap();
    let user = s.project.clone();
    // An agent's turn (one entry): it changes the starting signature, then takes the change.
    for command in [start(4, 4), remove(BAR), set(2 * BAR, 7, 8)] {
        run(&command, &mut s, &mut agent()).unwrap();
    }
    let last = s.project.clone();
    for _ in 0..2 {
        undo(&mut s);
        assert_eq!(s.project, user);
        undo(&mut s);
        assert_eq!(s.project, from.project);
        redo(&mut s);
        redo(&mut s);
        assert_eq!(s.project, last);
    }
    // The agent undoes the user's edit too: it is the history of the project.
    run(&remove(2 * BAR), &mut s, &mut context()).unwrap();
    run(&h(history::Command::Undo {}), &mut s, &mut agent()).unwrap();
    assert_eq!(s.project, last);
    // A group taken back as a whole.
    let mut s = from.clone();
    run(&h(history::Command::BeginGroup {}), &mut s, &mut context()).unwrap();
    for command in [remove(far), moved(BAR, 2 * BAR_3_4), start(6, 4)] {
        run(&command, &mut s, &mut context()).unwrap();
    }
    run(&h(history::Command::AbortGroup {}), &mut s, &mut context()).unwrap();
    assert_eq!(s.project, from.project);
}

fn refused(s: &State, command: &Command) -> String {
    match check_refusal(command, s, &context()).unwrap() {
        CommandError::Invalid { message, .. } => message,
        other => panic!("not invalid: {other:?}"),
    }
}

#[test]
fn the_users_own_edit_keeps_the_bar_check_after_an_undo_too() {
    let far = 5000 + 2 * BAR_6_8;
    let from = with_meter(&[(0, 4, 4), (5000, 6, 8), (far, 3, 4)]);
    let mut s = from.clone();
    run(&remove(far), &mut s, &mut context()).unwrap();
    run(&remove(5000), &mut s, &mut context()).unwrap();
    // The change may not be put back by hand where it stood.
    assert!(refused(&s, &set(5000, 6, 8)).contains("start of a bar"));
    undo(&mut s);
    undo(&mut s);
    assert_eq!(s.project, from.project);
    for command in [
        set(5001, 3, 4),
        set(5000 + BAR_6_8 + 1, 3, 4),
        moved(far, 5001),
        moved(far, far + 1),
    ] {
        let message = refused(&s, &command);
        assert!(message.contains("start of a bar"), "{command:?}: {message}");
    }
    // The change that starts a bar of the off-bar one stays held to a bar line.
    for command in [remove(5000), set(5000, 4, 4), moved(5000, BAR)] {
        let message = refused(&s, &command);
        assert!(message.contains("would no longer start a bar"), "{message}");
    }
    // So do the changes of a project on its bar lines, before and after an undo.
    let mut s = meter_fx();
    let message = refused(&s, &start(5, 4));
    assert!(message.contains("would no longer start a bar"), "{message}");
    run(&set(BAR, 4, 4), &mut s, &mut context()).unwrap();
    undo(&mut s);
    refused(&s, &start(5, 4));
}

#[test]
fn a_call_cannot_ask_for_the_unchecked_starting_signature() {
    // What an undo carries is not in the command's JSON, in either direction, nor its schema.
    let sent = serde_json::json!({
        "type": "transport.set_time_signature", "numerator": 5, "denominator": 4, "restore": true
    });
    let err = serde_json::from_value::<Command>(sent)
        .unwrap_err()
        .to_string();
    assert!(err.contains("unknown field `restore`"), "{err}");
    let mut s = with_meter(&[(0, 4, 4), (BAR_3_4, 6, 8)]);
    let outcome = run(&start(3, 4), &mut s, &mut context()).unwrap();
    let Undo::Inverse(inverse) = outcome.undo else {
        panic!("an inverse")
    };
    assert_eq!(
        serde_json::to_value(&*inverse).unwrap(),
        serde_json::json!({
            "type": "transport.set_time_signature", "numerator": 4, "denominator": 4
        })
    );
    let schema = serde_json::to_string(&schemars::schema_for!(transport::Command)).unwrap();
    assert!(!schema.contains("\"restore\""));
}

#[test]
fn a_project_on_its_bar_lines_keeps_its_plain_inverses() {
    for (command, from) in crate::signature_change_examples::examples() {
        if command.meta().kind != commands::Kind::Edit {
            continue;
        }
        let outcome = run(&command, &mut from.clone(), &mut context()).unwrap();
        let Undo::Inverse(inverse) = outcome.undo else {
            panic!("{command:?}: an inverse")
        };
        let name = inverse.name();
        assert!(
            name.starts_with("arrangement.time_signature_change."),
            "{command:?}: {name}"
        );
    }
}

/// Every edit that writes the markers, the key changes (the starting key included) or the time
/// signatures: the random chain below runs each of them.
const WRITERS: [&str; 17] = [
    "arrangement.delete_time",
    "arrangement.insert_time",
    "arrangement.key_change.move",
    "arrangement.key_change.remove",
    "arrangement.key_change.set",
    "arrangement.marker.add",
    "arrangement.marker.delete",
    "arrangement.marker.move",
    "arrangement.marker.rename",
    "arrangement.marker.set_color",
    "arrangement.marker.restore",
    "arrangement.restore_time",
    "arrangement.time_signature_change.move",
    "arrangement.time_signature_change.remove",
    "arrangement.time_signature_change.set",
    "project.set_scale",
    "transport.set_time_signature",
];

/// A command whose example (every command has one) writes one of these lists, of whatever
/// domain, must be in [`WRITERS`]. A command that writes one only from another state than its
/// examples' is out of this test's sight.
#[test]
fn every_undoable_command_that_writes_these_lists_is_in_the_chain() {
    for (command, from) in crate::contract::examples() {
        let mut s = from.clone();
        let mut ctx = crate::contract::context_for(&command, &from);
        let outcome = command.apply(&mut s, &mut ctx).unwrap();
        let (a, b) = (&s.project, &from.project);
        let wrote = a.markers != b.markers
            || a.key_changes != b.key_changes
            || a.scale != b.scale
            || a.meter != b.meter;
        if wrote {
            // Nothing else than an edit writes them.
            assert_eq!(command.meta().kind, commands::Kind::Edit, "{command:?}");
            let name = command.name();
            let undoable = matches!(outcome.undo, Undo::Inverse(_));
            assert!(
                !undoable || name.starts_with("history.") || WRITERS.contains(&name),
                "{name} writes one of the lists"
            );
        }
    }
    // The catalog's own names, examples or not.
    for entry in commands::catalog() {
        let listed = ["marker.", "key_change.", "time_signature_change."]
            .iter()
            .any(|p| entry.name.starts_with(&format!("arrangement.{p}")));
        if listed && !entry.name.ends_with(".list") {
            assert!(WRITERS.contains(&entry.name.as_str()), "{}", entry.name);
        }
    }
}

struct Rng(u64);

impl Rng {
    fn below(&mut self, n: i64) -> i64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n as u64) as i64
    }

    fn pick<T: Clone>(&mut self, of: &[T]) -> T {
        of[usize::try_from(self.below(of.len() as i64)).unwrap()].clone()
    }

    fn signature(&mut self) -> (u8, u8) {
        (
            u8::try_from(1 + self.below(9)).unwrap(),
            self.pick(&[2, 4, 8, 16]),
        )
    }

    /// Distinct ticks in order, about half of them on the grid of eighth notes.
    fn ticks(&mut self) -> BTreeSet<i64> {
        (0..self.below(6))
            .map(|_| match self.below(2) {
                0 => 480 * (1 + self.below(60)),
                _ => 1 + self.below(28_000),
            })
            .collect()
    }

    fn meter(&mut self) -> Vec<MeterPoint> {
        let ticks = self.ticks();
        std::iter::once(0)
            .chain(ticks)
            .map(|t| {
                let (n, d) = self.signature();
                point(t, n, d)
            })
            .collect()
    }

    fn keys(&mut self) -> Vec<KeyChange> {
        let ticks = self.ticks();
        ticks
            .into_iter()
            .map(|t| key(t, u8::try_from(self.below(12)).unwrap()))
            .collect()
    }

    /// A tick of the list, a bar line of the meter, or any.
    fn tick(&mut self, s: &State, held: &[i64]) -> i64 {
        let any = self.below(30_000);
        match self.below(4) {
            0 => any,
            1 if !held.is_empty() => self.pick(held),
            _ => s.project.meter_map().bar_floor(Tick(any)).get(),
        }
    }

    fn command(&mut self, s: &State, name: &str, ids: &mut IdGenerator) -> Command {
        let points: Vec<i64> = s.project.meter[1..].iter().map(|p| p.tick.get()).collect();
        let changes: Vec<i64> = s.project.key_changes.iter().map(|c| c.tick.get()).collect();
        let marks: Vec<MarkerId> = s.project.markers.keys().cloned().collect();
        let marker = if marks.is_empty() {
            MarkerId::generate(ids)
        } else {
            self.pick(&marks)
        };
        let (numerator, denominator) = self.signature();
        let root = u8::try_from(self.below(12)).unwrap();
        let mode = self.pick(&[ScaleKind::Major, ScaleKind::Dorian, ScaleKind::Chromatic]);
        let part = format!("Part {}", self.below(1000));
        let held = if name.contains("key") {
            &changes
        } else {
            &points
        };
        // Where an edit takes a change from is one of the list's three times in four.
        let from = if held.is_empty() || self.below(4) == 0 {
            self.tick(s, held)
        } else {
            self.pick(held)
        };
        let (a, b) = (self.tick(s, held), self.tick(s, held));
        let (from_tick, to_tick, tick) = (Tick(from), Tick(a), Tick(a));
        k(match name {
            "arrangement.delete_time" => A::DeleteTime {
                from: Tick(a.min(b)),
                to: Tick(a.max(b)),
            },
            "arrangement.insert_time" => A::InsertTime {
                at: tick,
                length: Tick(1 + b),
            },
            "arrangement.key_change.move" => A::MoveKeyChange { from_tick, to_tick },
            "arrangement.key_change.remove" => A::RemoveKeyChange { tick: from_tick },
            "arrangement.key_change.set" => A::SetKeyChange { tick, root, mode },
            "arrangement.marker.add" => A::AddMarker {
                tick,
                name: None,
                color: None,
            },
            "arrangement.marker.delete" => A::DeleteMarker { marker },
            "arrangement.marker.move" => A::MoveMarker { marker, tick },
            "arrangement.marker.rename" => A::RenameMarker { marker, name: part },
            "arrangement.marker.restore" => A::RestoreMarker {
                marker: MarkerId::generate(ids),
                tick,
                name: part,
                color: Some(::project::Rgb::new(0x4a, 0xc4, 0x95)),
            },
            "arrangement.marker.set_color" => A::SetMarkerColor {
                marker,
                color: [None, Some(::project::Rgb::new(0xf0, 0x80, 0x98))][usize::from(b % 2 == 0)],
            },
            "arrangement.restore_time" => A::RestoreTime {
                edits: vec![],
                lanes: vec![],
                transport: None,
                markers: vec![],
                keys: Some(KeysRecord {
                    scale: None,
                    changes: self.keys(),
                }),
                meter: self.meter(),
                exact: false,
            },
            "arrangement.time_signature_change.move" => {
                A::MoveTimeSignatureChange { from_tick, to_tick }
            }
            "arrangement.time_signature_change.remove" => {
                A::RemoveTimeSignatureChange { tick: from_tick }
            }
            "arrangement.time_signature_change.set" => A::SetTimeSignatureChange {
                tick,
                numerator,
                denominator,
            },
            "project.set_scale" => {
                return Command::Project(commands::project::Command::SetScale { root, mode });
            }
            "transport.set_time_signature" => return start(numerator, denominator),
            other => panic!("{other} has no random command"),
        })
    }
}

/// Random edits of the user and of an agent over projects whose key and signature changes stand
/// anywhere: every accepted edit is undone and redone exactly, whatever the state, and a refusal
/// changes nothing.
#[test]
fn every_accepted_edit_of_these_lists_is_undone_and_redone_exactly() {
    let mut accepted = BTreeMap::<&str, u32>::new();
    let mut off_bar = 0;
    for seed in 1u64..=60 {
        let mut rng = Rng(0x9E37_79B9_7F4A_7C15u64.wrapping_mul(seed));
        let mut ids = IdGenerator::new(1_700_000_000_000, (u128::from(seed) << 64) | 0xABCD);
        let mut s = commands::testing::fixture().state;
        s.project.meter = rng.meter();
        s.project.key_changes = rng.keys();
        for n in 0..3 {
            let tick = Tick(rng.below(20_000));
            let name = format!("M{n}");
            let id = MarkerId::generate(&mut ids);
            s.project.markers.insert(
                id,
                Marker {
                    tick,
                    name,
                    color: None,
                },
            );
        }
        s.project.validate().unwrap();
        let first = s.history.undo.len();
        // The project after each entry of the undo stack.
        let mut states = vec![s.project.clone()];
        let mut ctx = context();
        for _ in 0..80 {
            let name = rng.pick(&WRITERS);
            let command = rng.command(&s, name, &mut ids);
            let before = s.clone();
            ctx.author = match rng.below(3) {
                0 => agent().author,
                _ => Author::User,
            };
            if run(&command, &mut s, &mut ctx).is_err() {
                assert_eq!(s, before, "a refusal changes nothing: {command:?}");
                continue;
            }
            if s.project == before.project {
                continue;
            }
            s.project.validate().unwrap();
            *accepted.entry(name).or_default() += 1;
            off_bar += u32::from(!on_bar_lines(&before));
            check(&command, &before, &ctx).unwrap_or_else(|e| panic!("seed {seed}: {e}"));
            // The agent's edits that follow one another are one entry.
            states.truncate(s.history.undo.len() - first);
            states.push(s.project.clone());
        }
        assert_eq!(states.len(), s.history.undo.len() - first + 1);
        for _ in 0..2 {
            for expected in states.iter().rev().skip(1) {
                undo(&mut s);
                assert_eq!(s.project, *expected, "seed {seed}: undo");
            }
            for expected in states.iter().skip(1) {
                redo(&mut s);
                assert_eq!(s.project, *expected, "seed {seed}: redo");
            }
        }
    }
    for name in WRITERS {
        let n = accepted.get(name).copied().unwrap_or(0);
        assert!(n >= 10, "{name} ran {n} times");
    }
    assert!(off_bar > 500, "edits from an off-bar meter: {off_bar}");
}

#[test]
fn the_engine_takes_the_meter_back_once_with_the_undo() {
    use commands::ControlMsg;
    use commands::engine_msgs::Synced;
    let far = BAR_3_4 + BAR_6_8;
    let state = with_meter(&[(0, 4, 4), (BAR_3_4, 6, 8), (far, 4, 4)]);
    let mut s = Synced::new(state, context(), 1);
    s.setup().unwrap();
    // How many times the starting signature is sent, and the lists of changes sent.
    let mut sent = |command: &Command| {
        let (outcome, _) = s.run(command).unwrap();
        let (mut transport, mut lists) = (vec![], vec![]);
        for m in outcome.control {
            match m {
                ControlMsg::SetTransport { signature, .. } => {
                    transport.push(signature.numerator());
                }
                ControlMsg::SetSignatureChanges { changes } => {
                    lists.push(changes.iter().map(|c| c.0.get()).collect::<Vec<_>>());
                }
                _ => {}
            }
        }
        (transport, lists)
    };
    let (undo, redo) = (h(history::Command::Undo {}), h(history::Command::Redo {}));
    assert_eq!(sent(&start(3, 4)).0, [3]);
    assert_eq!(sent(&undo).0, [4]);
    assert_eq!(sent(&redo).0, [3]);
    assert_eq!(sent(&undo).0, [4]);
    let (without, with) = (vec![vec![BAR_3_4]], vec![vec![BAR_3_4, far]]);
    assert_eq!(sent(&remove(far)), (vec![], without.clone()));
    assert_eq!(sent(&undo), (vec![], with.clone()));
    assert_eq!(sent(&redo), (vec![], without));
    assert_eq!(sent(&undo), (vec![], with));
}
