//! The fades of an audio placement (#1237) in the folder: `arrangement.tsv` gains the columns
//! `fade_in` and `fade_out` only when a placement of the track has a fade (a track without
//! one writes the same bytes as before), they are read back unchanged through the folder, the
//! cache snapshot and the pack, a header with one of them alone or a value that is not a
//! number refuses the file, and a folder of format 10 opens and is saved in the current one.

use crate::common::reference::{self, id};
use project::file::*;
use project::*;
use std::io::Cursor;

/// The reference song's audio track.
fn audio_track() -> TrackId {
    TrackId(id(51))
}

/// The reference song with fades on its audio placement: 960 ticks in, 1920 out.
fn faded() -> Project {
    let mut p = reference::song();
    let placement = p
        .tracks
        .get_mut(&audio_track())
        .unwrap()
        .placements
        .values_mut()
        .next()
        .unwrap();
    placement.fade_in = Tick(960);
    placement.fade_out = Tick(1920);
    p.validate().unwrap();
    p
}

fn saved(project: &Project, options: &SaveOptions) -> MemFs {
    let mut fs = MemFs::new();
    save(&mut fs, project, &mut SaveState::new(), None, options).unwrap();
    fs
}

fn arrangement(fs: &MemFs) -> String {
    let path = format!("tracks/{}/arrangement.tsv", audio_track());
    String::from_utf8(fs.read(&path).unwrap()).unwrap()
}

#[test]
fn fades_are_written_as_two_columns_and_read_back() {
    let plain = saved(&reference::song(), &SaveOptions::default());
    let text = arrangement(&plain);
    assert!(!text.contains("fade_in"), "{text}");
    let fs = saved(&faded(), &SaveOptions::default());
    let text = arrangement(&fs);
    let mut lines = text.lines();
    assert!(
        lines
            .next()
            .unwrap()
            .ends_with("\tid\tstart\tlength\tclip\toffset\tfade_in\tfade_out"),
        "{text}"
    );
    assert!(lines.next().unwrap().ends_with("\t960\t1920"), "{text}");
    // Only the audio track's file changed.
    for (path, bytes) in fs.files() {
        if !path.ends_with("arrangement.tsv") || path.contains(&audio_track().to_string()) {
            continue;
        }
        assert_eq!(plain.files().get(path), Some(bytes), "{path}");
    }
    let opened = open(&fs, &OpenOptions::default()).unwrap();
    assert_eq!(opened.project, faded());
}

#[test]
fn the_cache_snapshot_and_the_pack_carry_the_fades() {
    let project = faded();
    let options = SaveOptions {
        write_cache: true,
        ..SaveOptions::default()
    };
    let fs = saved(&project, &options);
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
fn a_broken_fade_column_refuses_the_file() {
    let fs = saved(&faded(), &SaveOptions::default());
    let path = format!("tracks/{}/arrangement.tsv", audio_track());
    let text = arrangement(&fs);
    for broken in [
        text.replacen("\tfade_in\tfade_out", "\tfade_in", 1),
        text.replacen("\tfade_in\tfade_out", "\tfade_out\tfade_in", 1),
        text.replacen("\t960\t1920", "\t960", 1),
        text.replacen("\t960\t1920", "\tsoft\t1920", 1),
        text.replacen("\t960\t1920", "\t960\t1920\t0", 1),
    ] {
        let mut fs = fs.clone();
        fs.insert(&path, broken.clone());
        assert!(
            matches!(
                open(&fs, &OpenOptions::default()),
                Err(FileError::Corrupt { .. })
            ),
            "{broken}"
        );
    }
    // A negative fade reads, and `validate` refuses it.
    let mut fs = fs.clone();
    fs.insert(&path, text.replacen("\t960\t1920", "\t-1\t1920", 1));
    assert!(open(&fs, &OpenOptions::default()).is_err());
}

#[test]
fn a_format_ten_folder_opens_and_is_saved_in_the_current_format() {
    let song = reference::song();
    let mut fs = saved(&song, &SaveOptions::default());
    let current = format!("\"format\": {FORMAT_VERSION}");
    assert_eq!(FORMAT_VERSION, 11);
    let text = String::from_utf8(fs.read("project.json").unwrap()).unwrap();
    assert!(text.contains(&current));
    fs.insert("project.json", text.replacen(&current, "\"format\": 10", 1));
    let opened = open(&fs, &OpenOptions::default()).unwrap();
    assert_eq!(opened.report.migrated_from, Some(10));
    assert_eq!(opened.project, song);
    let again = saved(&opened.project, &SaveOptions::default());
    assert_eq!(again.files(), saved(&song, &SaveOptions::default()).files());
}
