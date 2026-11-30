//! The time-signature changes (#990), in the `meter` list after its starting point. A project
//! without any writes the same `project.json` as before (one point, the format unchanged);
//! with some it writes and reads them back the same, in the folder, the cache snapshot and
//! the pack; unordered, duplicate, tick 0 or too many are refused; a change off a bar line
//! (a rule of the commands, not of the file) opens.

use project::file::*;
use project::*;
use std::io::Cursor;

fn six_eight() -> TimeSignature {
    TimeSignature::new(6, 8).unwrap()
}

fn point(tick: i64, signature: TimeSignature) -> MeterPoint {
    MeterPoint {
        tick: Tick(tick),
        signature,
    }
}

fn song(changes: Vec<MeterPoint>) -> Project {
    let mut ids = IdGenerator::for_tests();
    let mut project = Project::new(ProjectId::generate(&mut ids), "Song");
    project.meter.extend(changes);
    let mut track = Track::new(TrackKind::Midi, "T", OrderKey::first());
    // The colour a save gives a track without one, so that a round trip compares equal.
    track.color = Some(Rgb {
        r: 240,
        g: 128,
        b: 152,
    });
    project.tracks.insert(TrackId::generate(&mut ids), track);
    project
}

/// 6/8 from bar 25 (tick 92160), 4/4 again from bar 57.
fn detour() -> Vec<MeterPoint> {
    vec![
        point(92_160, six_eight()),
        point(92_160 + 32 * 2880, TimeSignature::COMMON),
    ]
}

fn save_all(project: &Project, options: &SaveOptions) -> MemFs {
    let mut fs = MemFs::new();
    save(&mut fs, project, &mut SaveState::new(), None, options).unwrap();
    fs
}

fn text(fs: &MemFs) -> String {
    String::from_utf8(fs.read("project.json").unwrap()).unwrap()
}

#[test]
fn a_project_without_changes_writes_one_meter_point_and_the_same_format() {
    let fs = save_all(&song(vec![]), &SaveOptions::default());
    let json: serde_json::Value = serde_json::from_str(&text(&fs)).unwrap();
    assert_eq!(json["format"], 10, "the format of this build");
    assert_eq!(
        json["meter"],
        serde_json::json!([{ "tick": 0, "signature": { "numerator": 4, "denominator": 4 } }])
    );
    let opened = open(&fs, &OpenOptions::default()).unwrap().project;
    assert!(opened.signature_changes().is_empty());
}

#[test]
fn changes_are_written_and_read_back_the_same() {
    let project = song(detour());
    let fs = save_all(&project, &SaveOptions::default());
    let opened = open(&fs, &OpenOptions::default()).unwrap();
    assert_eq!(opened.project, project);
    assert_eq!(opened.project.signature_changes(), &detour()[..]);
    let again = save_all(&opened.project, &SaveOptions::default());
    assert_eq!(again.files(), fs.files());
    // The meter the project gives counts by them.
    let m = opened.project.meter_map();
    assert_eq!(m.bar_position(Tick(92_160)).bar, 24);
    assert_eq!(m.bar_start(56), Some(Tick(92_160 + 32 * 2880)));
}

#[test]
fn the_cache_snapshot_and_the_pack_carry_the_changes() {
    let project = song(detour());
    let options = SaveOptions {
        write_cache: true,
        ..SaveOptions::default()
    };
    let fs = save_all(&project, &options);
    let cached = open(&fs, &OpenOptions { use_cache: true }).unwrap();
    assert!(cached.report.files_from_cache > 0);
    assert_eq!(cached.project, project);
    let mut out = Cursor::new(Vec::new());
    export_pack(&fs, &mut out).unwrap();
    let mut dest = MemFs::new();
    let opened = import_pack(
        Cursor::new(out.into_inner()),
        &mut dest,
        &PackLimits::default(),
    )
    .unwrap();
    assert_eq!(opened.project, project);
}

#[test]
fn broken_lists_refuse_the_folder() {
    let ok = song(detour());
    let mut unordered = ok.clone();
    unordered.meter.swap(1, 2);
    let mut twice = ok.clone();
    twice.meter[2].tick = twice.meter[1].tick;
    let mut at_zero = ok.clone();
    at_zero.meter[1].tick = Tick(0);
    let mut too_far = ok.clone();
    too_far.meter[2].tick = Tick(limits::MAX_TICK + 1);
    let mut no_start = ok.clone();
    no_start.meter.clear();
    let mut many = ok.clone();
    many.meter.truncate(1);
    many.meter.extend(
        (1..=(limits::MAX_SIGNATURE_CHANGES as i64 + 1)).map(|b| point(b * 3840, six_eight())),
    );
    assert!(ok.validate().is_ok());
    for (name, p) in [
        ("unordered", &unordered),
        ("twice", &twice),
        ("tick 0", &at_zero),
        ("too far", &too_far),
        ("no start", &no_start),
        ("too many", &many),
    ] {
        assert!(p.validate().is_err(), "{name}");
    }
    let fs = save_all(&unordered, &SaveOptions::default());
    assert!(open(&fs, &OpenOptions::default()).is_err());
}

#[test]
fn a_change_off_a_bar_line_opens() {
    // Two edits merged from two branches may leave one: the project is read, the change
    // still starts a bar (the bar before it is short).
    let project = song(vec![point(5000, six_eight())]);
    assert!(project.validate().is_ok());
    let fs = save_all(&project, &SaveOptions::default());
    assert_eq!(open(&fs, &OpenOptions::default()).unwrap().project, project);
}

#[test]
fn the_engine_and_the_project_share_the_limit() {
    assert_eq!(
        limits::MAX_SIGNATURE_CHANGES,
        engine::meter::MAX_SIGNATURE_CHANGES
    );
}
