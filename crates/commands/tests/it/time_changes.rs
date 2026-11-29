//! #962: inserting and deleting time move the key changes (#953) and the time-signature
//! changes (#990) as they move the section markers, and a deletion removes those inside its
//! range. A time-signature change is never left inside a bar (the refusal names its bar), a
//! key change may be; one that lands on tick 0 becomes the starting key or signature; every
//! edit is one history entry, undone and redone exactly.

use crate::signature_change_examples::{
    BACK_AT, BAR, BAR_6_8, SIX_EIGHT_AT, fx as meter_fx, k, six_eight,
};
use ::project::{KeyChange, MeterPoint, Scale, ScaleMode, Tick, TimeSignature};
use commands::arrangement::{self, KeysRecord};
use commands::testing::{check, check_refusal, context};
use commands::{Command, CommandError, ProjectEvent, State, Undo, history, run};

const MAX: i64 = 1 << 40;

fn scale(root: u8) -> Option<Scale> {
    Some(Scale {
        root,
        mode: ScaleMode::Major,
    })
}

fn key(tick: i64, root: u8) -> KeyChange {
    KeyChange {
        tick: Tick(tick),
        scale: scale(root),
    }
}

fn point(tick: i64, numerator: u8, denominator: u8) -> MeterPoint {
    MeterPoint {
        tick: Tick(tick),
        signature: TimeSignature::new(numerator, denominator).unwrap(),
    }
}

/// 4/4, 6/8 at bar 5, 4/4 at bar 8; the key changes given (tick, tonic), the starting key C.
fn with_keys(keys: &[(i64, u8)]) -> State {
    let mut s = meter_fx();
    s.project.scale = scale(0);
    s.project.key_changes = keys.iter().map(|(t, r)| key(*t, *r)).collect();
    s.project.validate().unwrap();
    s
}

/// The same with a 4/4 song: no time-signature change.
fn plain(keys: &[(i64, u8)]) -> State {
    let mut s = with_keys(keys);
    s.project.meter.truncate(1);
    s
}

fn insert(at: i64, length: i64) -> Command {
    k(arrangement::Command::InsertTime {
        at: Tick(at),
        length: Tick(length),
    })
}

fn delete(from: i64, to: i64) -> Command {
    k(arrangement::Command::DeleteTime {
        from: Tick(from),
        to: Tick(to),
    })
}

/// The key changes as (tick, root).
fn keys(state: &State) -> Vec<(i64, u8)> {
    state
        .project
        .key_changes
        .iter()
        .map(|c| (c.tick.get(), c.scale.unwrap().root))
        .collect()
}

/// The time-signature changes as (tick, numerator).
fn signatures(state: &State) -> Vec<(i64, u8)> {
    state
        .project
        .signature_changes()
        .iter()
        .map(|c| (c.tick.get(), c.signature.numerator()))
        .collect()
}

fn undo(state: &mut State) {
    run(
        &Command::History(history::Command::Undo {}),
        state,
        &mut context(),
    )
    .unwrap();
}

/// Runs the edit, checks the contract (undo and redo exact, one history entry), and answers
/// the state after it and its events.
fn edited(before: &State, command: &Command) -> (State, Vec<ProjectEvent>) {
    check(command, before, &context()).unwrap();
    let mut s = before.clone();
    let outcome = run(command, &mut s, &mut context()).unwrap();
    s.project.validate().unwrap();
    assert_eq!(s.history.undo.len(), before.history.undo.len() + 1);
    let after = s.clone();
    undo(&mut s);
    assert_eq!(s.project, before.project, "the undo of {command:?}");
    run(
        &Command::History(history::Command::Redo {}),
        &mut s,
        &mut context(),
    )
    .unwrap();
    assert_eq!(s.project, after.project, "the redo of {command:?}");
    (after, outcome.events)
}

fn refused(before: &State, command: &Command) -> (String, String) {
    match check_refusal(command, before, &context()).unwrap() {
        CommandError::Invalid { field, message } => (field, message),
        other => panic!("not invalid: {other:?}"),
    }
}

#[test]
fn an_insertion_moves_the_key_changes_from_the_point_on() {
    let s = plain(&[(BAR, 2), (4 * BAR, 4), (8 * BAR, 7)]);
    // Before, exactly at, after.
    let (after, events) = edited(&s, &insert(4 * BAR, 2 * BAR));
    assert_eq!(keys(&after), [(BAR, 2), (6 * BAR, 4), (10 * BAR, 7)]);
    assert_eq!(after.project.scale, scale(0));
    assert!(events.contains(&ProjectEvent::KeyChangesChanged {}));
    assert!(!events.contains(&ProjectEvent::SignatureChangesChanged {}));
    // A point one tick after a change leaves it.
    let (after, _) = edited(&s, &insert(4 * BAR + 1, BAR));
    assert_eq!(keys(&after), [(BAR, 2), (4 * BAR, 4), (9 * BAR, 7)]);
    // At the start of the song the starting key stays and every change moves.
    let (after, events) = edited(&s, &insert(0, BAR));
    assert_eq!(keys(&after), [(2 * BAR, 2), (5 * BAR, 4), (9 * BAR, 7)]);
    assert_eq!(after.project.scale, scale(0));
    assert!(
        !events
            .iter()
            .any(|e| matches!(e, ProjectEvent::ScaleChanged { .. }))
    );
}

#[test]
fn an_insertion_moves_the_time_signature_changes_from_the_point_on() {
    let s = with_keys(&[(BACK_AT, 5)]);
    // In the first section: both move, the key change with them.
    let (after, events) = edited(&s, &insert(2 * BAR, 2 * BAR));
    assert_eq!(
        signatures(&after),
        [(SIX_EIGHT_AT + 2 * BAR, 6), (BACK_AT + 2 * BAR, 4)]
    );
    assert_eq!(keys(&after), [(BACK_AT + 2 * BAR, 5)]);
    assert!(events.contains(&ProjectEvent::SignatureChangesChanged {}));
    assert!(events.contains(&ProjectEvent::KeyChangesChanged {}));
    assert!(
        !events
            .iter()
            .any(|e| matches!(e, ProjectEvent::TimeSignatureChanged { .. }))
    );
    // Exactly at the 6/8 change: it moves, the inserted bars are 4/4 ones.
    let (after, _) = edited(&s, &insert(SIX_EIGHT_AT, BAR));
    assert_eq!(
        signatures(&after),
        [(SIX_EIGHT_AT + BAR, 6), (BACK_AT + BAR, 4)]
    );
    // Inside the 6/8 section: a 6/8 bar, and only the 4/4 change moves.
    let (after, _) = edited(&s, &insert(SIX_EIGHT_AT + BAR_6_8, BAR_6_8));
    assert_eq!(
        signatures(&after),
        [(SIX_EIGHT_AT, 6), (BACK_AT + BAR_6_8, 4)]
    );
    // At the 4/4 change: the inserted bar is a 6/8 one.
    let (after, _) = edited(&s, &insert(BACK_AT, BAR_6_8));
    assert_eq!(
        signatures(&after),
        [(SIX_EIGHT_AT, 6), (BACK_AT + BAR_6_8, 4)]
    );
    // A whole bar from the middle of one: the changes stay on bar lines.
    let (after, _) = edited(&s, &insert(BAR + 960, BAR));
    assert_eq!(
        signatures(&after),
        [(SIX_EIGHT_AT + BAR, 6), (BACK_AT + BAR, 4)]
    );
    // After the last change, any length: none moves.
    let mut far = s.clone();
    far.project.key_changes = vec![key(BACK_AT + 4 * BAR, 3)];
    let (after, _) = edited(&far, &insert(BACK_AT + BAR, 100));
    assert_eq!(signatures(&after), signatures(&s));
    assert_eq!(keys(&after), [(BACK_AT + 4 * BAR + 100, 3)]);
    // At tick 0 the starting signature stays.
    let (after, _) = edited(&s, &insert(0, BAR));
    assert_eq!(after.project.time_signature(), TimeSignature::COMMON);
    assert_eq!(
        signatures(&after),
        [(SIX_EIGHT_AT + BAR, 6), (BACK_AT + BAR, 4)]
    );
}

#[test]
fn one_change_of_one_kind_is_enough_for_a_history_entry() {
    for (keys_only, command) in [
        (true, insert(0, BAR)),
        (true, delete(0, BAR)),
        (false, insert(0, BAR)),
        (false, delete(0, BAR)),
    ] {
        // A song with nothing on its timeline but the change.
        let mut s = plain(&[]);
        for track in s.project.tracks.values_mut() {
            track.placements.clear();
            track.automation.clear();
        }
        s.project.master_automation.clear();
        s.project.markers.clear();
        s.project.transport.loop_region = None;
        s.project.transport.loop_enabled = false;
        if keys_only {
            s.project.key_changes = vec![key(4 * BAR, 4)];
        } else {
            s.project.meter.push(point(4 * BAR, 6, 8));
        }
        let (_, events) = edited(&s, &command);
        let events: Vec<_> = events
            .iter()
            .filter(|e| !matches!(e, ProjectEvent::HistoryChanged { .. }))
            .collect();
        assert_eq!(events.len(), 1, "{command:?}: {events:?}");
        let outcome = run(&command, &mut s.clone(), &mut context()).unwrap();
        let Undo::Inverse(inverse) = outcome.undo else {
            panic!("an inverse")
        };
        let Command::Arrangement(arrangement::Command::RestoreTime {
            edits, keys, meter, ..
        }) = *inverse
        else {
            panic!("a restore_time")
        };
        // Only what changed comes back.
        assert!(edits.is_empty());
        assert_eq!(keys.is_some(), keys_only);
        assert_eq!(meter.is_empty(), keys_only);
        // After the change nothing lies there: no entry.
        let mut after = s.clone();
        let outcome = run(&insert(5 * BAR, BAR), &mut after, &mut context()).unwrap();
        assert!(matches!(outcome.undo, Undo::None));
        assert!(outcome.events.is_empty());
    }
}

#[test]
fn a_deletion_removes_the_changes_of_its_range_and_moves_the_later_ones_back() {
    let s = plain(&[
        (BAR, 1),
        (4 * BAR, 2),
        (5 * BAR, 3),
        (6 * BAR, 4),
        (8 * BAR, 5),
    ]);
    // Before it stays; at `from` and inside go; at `to` lands on `from`; after moves back.
    let (after, events) = edited(&s, &delete(4 * BAR, 6 * BAR));
    assert_eq!(keys(&after), [(BAR, 1), (4 * BAR, 4), (6 * BAR, 5)]);
    assert!(events.contains(&ProjectEvent::KeyChangesChanged {}));
    assert_eq!(after.project.scale, scale(0));

    // The section of a removed change that continues after the range takes the key before it.
    let (after, _) = edited(&s, &delete(7 * BAR, 9 * BAR));
    assert_eq!(
        keys(&after),
        [(BAR, 1), (4 * BAR, 2), (5 * BAR, 3), (6 * BAR, 4)]
    );

    // The time-signature changes: a whole 6/8 section.
    let m = with_keys(&[]);
    let (after, events) = edited(&m, &delete(SIX_EIGHT_AT, BACK_AT));
    assert_eq!(signatures(&after), [(SIX_EIGHT_AT, 4)]);
    assert!(events.contains(&ProjectEvent::SignatureChangesChanged {}));
    // Part of the 6/8 section, its change kept.
    let (after, _) = edited(&m, &delete(SIX_EIGHT_AT + BAR_6_8, BACK_AT));
    assert_eq!(
        signatures(&after),
        [(SIX_EIGHT_AT, 6), (SIX_EIGHT_AT + BAR_6_8, 4)]
    );
    // Bars of the first section: both move back.
    let (after, _) = edited(&m, &delete(BAR, 3 * BAR));
    assert_eq!(
        signatures(&after),
        [(SIX_EIGHT_AT - 2 * BAR, 6), (BACK_AT - 2 * BAR, 4)]
    );
    // The last change, with the section that continues after it: 6/8 goes on.
    let (after, _) = edited(&m, &delete(BACK_AT - BAR_6_8, BACK_AT + BAR));
    assert_eq!(signatures(&after), [(SIX_EIGHT_AT, 6)]);
}

#[test]
fn a_change_that_lands_on_tick_0_becomes_the_starting_one() {
    let s = with_keys(&[(SIX_EIGHT_AT, 7), (BACK_AT, 9)]);
    let (after, events) = edited(&s, &delete(0, SIX_EIGHT_AT));
    assert_eq!(after.project.scale, scale(7));
    assert_eq!(keys(&after), [(BACK_AT - SIX_EIGHT_AT, 9)]);
    assert_eq!(after.project.time_signature(), six_eight());
    assert_eq!(signatures(&after), [(BACK_AT - SIX_EIGHT_AT, 4)]);
    for event in [
        ProjectEvent::ScaleChanged {
            root: 7,
            mode: ::project::ScaleKind::Major,
        },
        ProjectEvent::KeyChangesChanged {},
        ProjectEvent::TimeSignatureChanged {
            numerator: 6,
            denominator: 8,
        },
        ProjectEvent::SignatureChangesChanged {},
    ] {
        assert!(events.contains(&event), "{event:?} in {events:?}");
    }
    // A change to no key: the project then has none at its start.
    let mut none = plain(&[]);
    none.project.key_changes = vec![KeyChange {
        tick: Tick(2 * BAR),
        scale: None,
    }];
    let (after, _) = edited(&none, &delete(0, 2 * BAR));
    assert_eq!(after.project.scale, None);
    assert_eq!(keys(&after), []);
    // A change inside the range is removed like anywhere else: the starting ones stay.
    let (after, events) = edited(&s, &delete(0, SIX_EIGHT_AT + BAR_6_8 * 3));
    assert_eq!(after.project.scale, scale(9), "the change at `to`");
    assert_eq!(after.project.time_signature(), TimeSignature::COMMON);
    assert_eq!(signatures(&after), []);
    assert!(
        !events
            .iter()
            .any(|e| matches!(e, ProjectEvent::TimeSignatureChanged { .. })),
        "4/4 replaces 4/4: {events:?}"
    );
    let (after, _) = edited(&s, &delete(0, BACK_AT + BAR));
    assert_eq!(after.project.scale, scale(0));
    assert_eq!(after.project.time_signature(), TimeSignature::COMMON);
    assert_eq!(keys(&after), []);
    assert_eq!(signatures(&after), []);
}

#[test]
fn an_edit_that_leaves_a_signature_change_inside_a_bar_is_refused_and_names_its_bar() {
    let s = with_keys(&[]);
    let cases = [
        // Not whole bars of the section that grows: the first change in question is named.
        (insert(BAR, 960), "length", "at bar 5 "),
        (insert(SIX_EIGHT_AT, BAR_6_8), "length", "at bar 5 "),
        (insert(SIX_EIGHT_AT + BAR_6_8, BAR), "length", "at bar 8 "),
        (insert(BACK_AT, BAR), "length", "at bar 8 "),
        // Part of a bar deleted; the bar named is the one it starts before the edit.
        (delete(BAR, BAR + 960), "to", "at bar 5 "),
        (
            delete(SIX_EIGHT_AT + BAR_6_8, SIX_EIGHT_AT + BAR_6_8 + 480),
            "to",
            "at bar 8 ",
        ),
        // The 6/8 change goes, its last bars stay: the 4/4 change is inside a bar.
        (
            delete(SIX_EIGHT_AT, SIX_EIGHT_AT + BAR_6_8),
            "to",
            "at bar 8 ",
        ),
        // From the first section into the 6/8 one, from 0 as well.
        (delete(0, SIX_EIGHT_AT + BAR_6_8), "to", "at bar 8 "),
    ];
    for (command, field, bar) in cases {
        let (on, message) = refused(&s, &command);
        assert_eq!(on, field, "{command:?}");
        assert!(
            message.contains(bar) && message.contains("no longer start a bar"),
            "{command:?}: {message}"
        );
    }
}

#[test]
fn a_key_change_inside_a_bar_blocks_nothing() {
    let s = plain(&[(4 * BAR, 4)]);
    let (after, _) = edited(&s, &insert(BAR, 100));
    assert_eq!(keys(&after), [(4 * BAR + 100, 4)]);
    let (after, _) = edited(&after, &delete(0, 50));
    assert_eq!(keys(&after), [(4 * BAR + 50, 4)]);
}

#[test]
fn a_key_change_left_inside_a_bar_is_edited_and_undone_to_the_start() {
    let start = plain(&[(4 * BAR, 4)]);
    let mut s = start.clone();
    run(&delete(0, 960), &mut s, &mut context()).unwrap();
    let off = 4 * BAR - 960;
    assert_eq!(keys(&s), [(off, 4)]);
    let remove = k(arrangement::Command::RemoveKeyChange { tick: Tick(off) });
    let moved = k(arrangement::Command::MoveKeyChange {
        from_tick: Tick(off),
        to_tick: Tick(3 * BAR),
    });
    let set = k(arrangement::Command::SetKeyChange {
        tick: Tick(off),
        root: 9,
        mode: ::project::ScaleKind::Major,
    });
    for (command, expected) in [
        (&remove, vec![]),
        (&moved, vec![(3 * BAR, 4)]),
        (&set, vec![(off, 9)]),
    ] {
        let (after, _) = edited(&s, command);
        assert_eq!(keys(&after), expected, "{command:?}");
        let mut back = after;
        undo(&mut back);
        // The history goes on to the time edit itself.
        undo(&mut back);
        assert_eq!(back.project, start.project, "{command:?}");
    }
    // A new change inside a bar is still refused.
    refused(
        &s,
        &k(arrangement::Command::SetKeyChange {
            tick: Tick(off + 1),
            root: 9,
            mode: ::project::ScaleKind::Major,
        }),
    );
}

#[test]
fn a_signature_change_already_inside_a_bar_blocks_nothing_and_comes_back() {
    // A merged file: 6/8 at a beat of 4/4, then a change on a bar line of it.
    let mut s = plain(&[]);
    s.project
        .meter
        .extend([point(5000, 6, 8), point(5000 + 2 * BAR_6_8, 3, 4)]);
    s.project.validate().unwrap();
    let (after, _) = edited(&s, &insert(BAR, BAR));
    assert_eq!(
        signatures(&after),
        [(5000 + BAR, 6), (5000 + BAR + 2 * BAR_6_8, 3)]
    );
    // Whatever the length, even onto a bar line: the undo gives the beat back.
    let (after, _) = edited(&s, &insert(BAR, 2 * BAR - 5000));
    assert_eq!(signatures(&after)[0], (2 * BAR, 6));
    edited(&s, &delete(0, 5000 - BAR));
    // The change after it is on a bar line: it is still held to one.
    let (_, message) = refused(&s, &insert(5000 + BAR_6_8, 100));
    assert!(message.contains("at bar 5 "), "{message}");
}

#[test]
fn a_change_pushed_past_the_timeline_is_refused() {
    for (s, what) in [
        (plain(&[(MAX - BAR, 2)]), "key change"),
        (
            {
                let mut s = plain(&[]);
                s.project.meter.push(point(MAX - MAX % BAR, 3, 4));
                s
            },
            "time-signature change",
        ),
    ] {
        let (field, message) = refused(&s, &insert(0, 2 * BAR));
        assert_eq!(field, "length");
        assert!(message.contains(what), "{message}");
    }
    // The extreme a tick can hold: checked, never a wrap.
    let s = plain(&[(4 * BAR, 2)]);
    refused(&s, &insert(0, i64::MAX));
    refused(&s, &delete(0, i64::MAX));
    refused(&s, &delete(i64::MIN, 4 * BAR));
}

fn restore(keys: Option<KeysRecord>, meter: Vec<MeterPoint>) -> Command {
    k(arrangement::Command::RestoreTime {
        edits: vec![],
        lanes: vec![],
        transport: None,
        markers: vec![],
        keys,
        meter,
    })
}

#[test]
fn restore_time_checks_the_keys_and_the_signatures_it_writes() {
    let s = with_keys(&[(BAR, 2)]);
    let record = |scale, changes| restore(Some(KeysRecord { scale, changes }), vec![]);
    let many_keys = (1..=257).map(|n| key(n * BAR, 0)).collect();
    let mut many_points = vec![point(0, 4, 4)];
    many_points.extend((1..=257).map(|n| point(n * BAR, 3, 4)));
    let cases = [
        (restore(None, vec![]), "invalid"),
        (record(None, vec![key(0, 1)]), "invalid"),
        (record(None, vec![key(-BAR, 1)]), "invalid"),
        (record(None, vec![key(MAX + 1, 1)]), "invalid"),
        (record(None, vec![key(BAR, 1), key(BAR, 2)]), "invalid"),
        (record(None, vec![key(2 * BAR, 1), key(BAR, 2)]), "invalid"),
        (record(None, vec![key(BAR, 12)]), "invalid"),
        (record(scale(12), vec![]), "invalid"),
        (record(None, many_keys), "limit"),
        // No starting signature, out of order, twice at a tick, outside the timeline.
        (restore(None, vec![point(BAR, 3, 4)]), "invalid"),
        (
            restore(
                None,
                vec![point(0, 4, 4), point(2 * BAR, 3, 4), point(BAR, 3, 4)],
            ),
            "invalid",
        ),
        (
            restore(None, vec![point(0, 4, 4), point(0, 3, 4)]),
            "invalid",
        ),
        (
            restore(None, vec![point(0, 4, 4), point(MAX + 1, 3, 4)]),
            "invalid",
        ),
        (restore(None, many_points), "limit"),
    ];
    for (command, code) in cases {
        let err = check_refusal(&command, &s, &context()).unwrap();
        assert_eq!(err.code(), code, "{command:?}");
    }
    // Both the keys and the signatures, the inside of a bar included (a merged project's
    // list comes back as it was): what is not given stays.
    let off = restore(None, vec![point(0, 3, 4), point(100, 4, 4)]);
    let (after, _) = edited(&s, &off);
    assert_eq!(signatures(&after), [(100, 4)]);
    assert_eq!(keys(&after), [(BAR, 2)]);
    let (after, _) = edited(&s, &record(None, vec![key(100, 5)]));
    assert_eq!(keys(&after), [(100, 5)]);
    assert_eq!(signatures(&after), signatures(&s));
    // Nothing that is not already so: no entry.
    let same = restore(
        Some(KeysRecord {
            scale: scale(0),
            changes: vec![key(BAR, 2)],
        }),
        s.project.meter.clone(),
    );
    let outcome = run(&same, &mut s.clone(), &mut context()).unwrap();
    assert!(matches!(outcome.undo, Undo::None));
    assert!(outcome.events.is_empty());
}

#[test]
fn the_descriptions_say_what_the_changes_do() {
    for name in ["arrangement.insert_time", "arrangement.delete_time"] {
        let entry = commands::catalog()
            .into_iter()
            .find(|c| c.name == name)
            .unwrap();
        for word in ["key changes", "time-signature", "names its bar"] {
            assert!(entry.description.contains(word), "{name}: {word}");
        }
        assert!(!entry.description.contains("do not move (the bar lines"));
    }
}

/// Random edits by bars and by ticks over a song with markers, key and signature changes: the
/// project stays valid, a refusal changes nothing, every accepted edit keeps the signature
/// changes on bar lines, and undoing everything then redoing it gives the same projects.
#[test]
fn random_time_edits_keep_the_changes_in_order_and_undo_and_redo_exactly() {
    let mut restarted = 0;
    for seed in 1u64..=12 {
        let mut state = with_keys(&[(BAR, 2), (SIX_EIGHT_AT, 4), (BACK_AT + 2 * BAR, 7)]);
        for (i, sig) in [(3, 3), (9, 7)] {
            state.project.meter.push(point(BACK_AT + i * BAR, sig, 8));
        }
        state.project.validate().unwrap();
        let start = state.clone();
        let mut ctx = context();
        let mut x = 0x2545_F491_4F6C_DD1Du64.wrapping_mul(seed);
        let mut next = |n: i64| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            (x % n as u64) as i64
        };
        let (mut done, mut refusals) = (0, 0);
        let mut states = Vec::new();
        for _ in 0..150 {
            // A bar line of the meter, or any tick one time in four.
            let meter = state.project.meter_map();
            let mut at = next(60_000);
            let mut length = 1 + next(9_000);
            if next(4) != 0 {
                at = meter.bar_floor(Tick(at)).get();
                let before = meter.signature_at(Tick((at - 1).max(0)));
                length = before.ticks_per_bar().get() * (1 + next(3));
            }
            let command = match next(3) {
                0 => insert(at, length),
                1 => delete(at, at + length),
                _ => delete(next(2) * at, at + length),
            };
            let before = state.clone();
            match run(&command, &mut state, &mut ctx) {
                Ok(outcome) => {
                    state.project.validate().unwrap();
                    let points = state.project.signature_changes();
                    for (i, c) in points.iter().enumerate() {
                        let meter =
                            engine::time::Meter::new(state.project.time_signature(), &points[..i]);
                        assert!(meter.is_bar_start(c.tick), "seed {seed}: {command:?}");
                    }
                    if matches!(outcome.undo, Undo::Inverse(_)) {
                        done += 1;
                        states.push(state.project.clone());
                    }
                    if state.project.time_signature() != before.project.time_signature()
                        || state.project.scale != before.project.scale
                    {
                        restarted += 1;
                    }
                }
                Err(_) => {
                    refusals += 1;
                    assert_eq!(state.project, before.project, "a refusal changes nothing");
                }
            }
            // The song empties fast: put changes back where a bar starts.
            if state.project.signature_changes().len() < 3 {
                let bar = state
                    .project
                    .meter_map()
                    .bar_floor(Tick(50_000 + next(9_000)));
                let set = k(arrangement::Command::SetTimeSignatureChange {
                    tick: bar,
                    numerator: 2 + u8::try_from(next(6)).unwrap(),
                    denominator: 8,
                });
                if let Ok(outcome) = run(&set, &mut state, &mut ctx)
                    && matches!(outcome.undo, Undo::Inverse(_))
                {
                    done += 1;
                    states.push(state.project.clone());
                }
            }
        }
        assert!(done > 30 && refusals > 5, "seed {seed}: {done}, {refusals}");

        for i in (0..done).rev() {
            undo(&mut state);
            let expected = if i == 0 {
                &start.project
            } else {
                &states[i - 1]
            };
            assert_eq!(state.project, *expected, "seed {seed}: undo {i}");
        }
        for expected in &states {
            run(
                &Command::History(history::Command::Redo {}),
                &mut state,
                &mut ctx,
            )
            .unwrap();
            assert_eq!(state.project, *expected, "seed {seed}: redo");
        }
    }
    assert!(
        restarted > 10,
        "the starting key or signature changed: {restarted}"
    );
}
