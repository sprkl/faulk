//! #996: a looped audio clip sent to the arrangement with its scene (`arrangement.place_scene`)
//! plays its start once, then its loop, to the end of the section, and a looped MIDI clip of the
//! same scene plays its notes round its loop: the export of the section is the playback of the
//! scene in the launch grid, sample for sample, over the same time. The
//! engine reads the file through the disk planner, served from the blobs
//! ([`test_support::Disk`]).

use commands::export::{ExportBitDepth, ExportSettings};
use commands::{Command, Output, clip, scene, track};
use project::{AudioMedia, Frame, Hash, SampleRate, SceneId};
use serde_json::{Value, json};
use test_support::export::{export_native_with_disk, export_wasm_with_disk};
use test_support::{
    Disk, PARITY_TOLERANCE, QUANTUM, Render, SAMPLE_RATE, Session, render_native_with_disk,
};

fn cmd(v: Value) -> Command {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"))
}

const MEDIA: [u8; 32] = [0x49; 32];
const RATE: u32 = 48_000;
/// A 2 s file: a rising tone, so that a frame played twice or at the wrong place shows.
const FRAMES: u64 = 2 * RATE as u64;
/// The loop: from 0.25 s to 1.25 s of the file.
const LOOP: (u64, u64) = (12_000, 60_000);
/// Three bars at 120 bpm: 6 s, more than four times the loop.
const SECTION: i64 = 3 * 3840;
/// One bar: 2 s, exactly the clip (#1021).
const CLIP_SECTION: i64 = 3840;

fn wav() -> Vec<u8> {
    let data = FRAMES as usize * 4;
    let mut w = Vec::with_capacity(44 + data);
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + data as u32).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&RATE.to_le_bytes());
    w.extend_from_slice(&(RATE * 4).to_le_bytes());
    w.extend_from_slice(&4u16.to_le_bytes());
    w.extend_from_slice(&16u16.to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&(data as u32).to_le_bytes());
    for f in 0..FRAMES {
        let t = f as f64 / f64::from(RATE);
        // 200 Hz rising by 150 Hz per second.
        let phase = core::f64::consts::TAU * (200.0 * t + 75.0 * t * t);
        for gain in [1.0, 0.7] {
            let v = phase.sin() * 12_000.0 * gain;
            w.extend_from_slice(&(v as i16).to_le_bytes());
        }
    }
    w
}

fn disk() -> Disk {
    let mut d = Disk::default();
    d.blob(MEDIA, wav());
    d
}

/// A session whose audio track holds the looped file, and whose synth track holds a one-bar
/// looped clip of two notes, in the slots of scene A.
fn grid() -> (Session, SceneId) {
    let mut s = Session::single_synth();
    let track = match s.exec(cmd(json!({"type": "track.create", "kind": "audio"}))) {
        Output::Track(track::Output::Create { track, .. }) => track,
        other => panic!("{other:?}"),
    };
    let scene = match s.exec(cmd(json!({"type": "scene.create", "name": "A"}))) {
        Output::Scene(scene::Output::Create { scene }) => scene,
        other => panic!("{other:?}"),
    };
    s.stage_media(AudioMedia {
        hash: Hash(MEDIA),
        sample_rate: SampleRate::new(RATE).expect("a rate"),
        channels: 2,
        frames: Frame::new(FRAMES),
        name: "ramp.wav".into(),
    });
    let clip = match s.exec(cmd(json!({
        "type": "clip.import_audio", "track": track, "media": Hash(MEDIA).to_string(),
        "at": {"at": "slot", "scene": scene}
    }))) {
        Output::Clip(clip::Output::ImportAudio { clip, .. }) => clip,
        other => panic!("{other:?}"),
    };
    s.run(cmd(json!({
        "type": "clip.audio.set_loop", "clip": clip,
        "looping": {"start": LOOP.0, "end": LOOP.1}
    })));
    let synth = commands::testing::fixture().track;
    let midi = match s.exec(cmd(json!({
        "type": "clip.create", "track": synth, "length": 3840,
        "at": {"at": "slot", "scene": scene}
    }))) {
        Output::Clip(clip::Output::Create { clip, .. }) => clip,
        other => panic!("{other:?}"),
    };
    let note = |start: i64, pitch: u8| {
        json!({"start": start, "pitch": pitch, "length": 1500, "velocity": 100,
               "cents": 0, "chance": 100, "repeat": 1})
    };
    s.run(cmd(json!({
        "type": "clip.notes.add", "clip": midi, "notes": [note(0, 48), note(1920, 55)]
    })));
    s.run(cmd(json!({
        "type": "clip.set_loop", "clip": midi, "looping": {"start": 0, "end": 3840}
    })));
    (s, scene)
}

fn blocks(secs: f32) -> usize {
    (secs * SAMPLE_RATE / QUANTUM as f32).ceil() as usize * QUANTUM as usize
}

fn window(render: &Render, from: usize, frames: usize) -> Render {
    Render::new(
        render.sample_rate,
        render.left[from..from + frames].to_vec(),
        render.right[from..from + frames].to_vec(),
    )
}

#[test]
fn a_looped_audio_clip_sent_to_the_arrangement_is_exported_as_the_grid_plays_it() {
    exported_as_the_grid_plays_it(SECTION);
}

/// #1021: the section ends with the clip, whose loop (which starts again before that) is played.
#[test]
fn a_section_of_the_clip_length_is_exported_as_the_grid_plays_it() {
    exported_as_the_grid_plays_it(CLIP_SECTION);
}

fn exported_as_the_grid_plays_it(section: i64) {
    let secs = section as f32 / 1920.0;
    // The grid: the planner loads the clip's start, then the scene is launched (the transport
    // starts with it) and plays a second past the section.
    let (mut played, scene) = grid();
    played.render_secs(0.5);
    played.run(cmd(json!({"type": "launch.scene", "scene": scene})));
    played.render_secs(secs + 1.0);
    let before = blocks(0.5);
    let in_grid = render_native_with_disk(played.scenario(), &disk());
    in_grid.assert_clean();
    // Heard all along: the intro (to 1.25 s), then the loop again and again.
    let from = before as f32 / SAMPLE_RATE;
    in_grid.assert_audible(from + 0.1..from + secs - 0.1, 0.05);

    // The arrangement: the scene sent from bar 1 as a section of that length, then exported.
    let (mut sent, scene) = grid();
    let out = sent.exec(cmd(json!({
        "type": "arrangement.place_scene", "scene": scene, "start": 0,
        "linked": true, "length": section
    })));
    let Output::Arrangement(commands::arrangement::Output::PlaceScene {
        placements, length, ..
    }) = out
    else {
        panic!("{out:?}")
    };
    // One placement per clip: the audio clip is not placed again and again.
    assert_eq!((placements.len(), length.get()), (2, section));
    let settings = ExportSettings {
        bit_depth: ExportBitDepth::Float32,
        sample_rate: RATE,
        ..ExportSettings::default()
    };
    let exported = export_native_with_disk(sent.state(), settings, &disk());
    assert!(exported.missing.is_empty(), "{:?}", exported.missing);
    assert_eq!(exported.underruns, 0);
    assert_eq!(exported.silenced, 0);
    let body = exported.body_frames as usize;
    assert_eq!(body, secs as usize * RATE as usize, "the section's bars");
    let file = window(&exported.render(), 0, body);
    file.assert_clean();

    // Sample for sample over the section but its last few ms (the end of a placement fades
    // out; the grid goes on playing).
    let n = body - (0.01 * SAMPLE_RATE) as usize;
    let (diff, at) = window(&file, 0, n).max_difference(&window(&in_grid, before, n));
    assert_eq!(diff, 0.0, "the export differs from the grid at frame {at}");

    // The page's WASM build writes the same file.
    let wasm = export_wasm_with_disk(sent.state(), settings, &disk());
    assert_eq!(wasm.underruns, 0);
    exported
        .render()
        .assert_close(&wasm.render(), PARITY_TOLERANCE);
}
