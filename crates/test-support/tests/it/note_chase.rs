//! #1218: a note held at the position a read starts from is played from there (note chase),
//! and a render of a range of bars starts two bars before it and drops them (lead-in), so the
//! range sounds as it does in the song: the held note, the echo's repeats of the bar before.
//! At 120 BPM in 4/4 a bar is 2 s (3840 ticks).

use commands::export::{ExportRegion, ExportSettings};
use commands::{Command, Output, State, clip, device, transport};
use project::{Note, Tick};
use test_support::export::{export_native, export_wasm};
use test_support::{Session, parity};

const BAR: i64 = 3840;

fn note(start: i64, pitch: u8, length: i64) -> Note {
    Note {
        start: Tick(start),
        pitch,
        length: Tick(length),
        velocity: 100,
        cents: 0,
        chance: Note::DEFAULT_CHANCE,
        repeat: Note::DEFAULT_REPEAT,
    }
}

/// The synth track of `commands::testing::fixture` with a four-bar clip in the arrangement:
/// one note held from bar 1 to the end of bar 3, short notes in bars 1 and 2 and, with
/// `effects`, an echo whose repeats ring into the next bar and a compressor with a long
/// release (its state at a bar line depends on the bars before).
fn held(effects: bool) -> Session {
    let fixture = commands::testing::fixture();
    let mut s = Session::from_state(fixture.state.clone(), commands::testing::context());
    let Output::Clip(clip::Output::Create { clip, .. }) =
        s.exec(Command::Clip(clip::Command::Create {
            track: fixture.track.clone(),
            at: clip::ClipTarget::Arrangement { start: Tick(0) },
            length: Some(Tick(4 * BAR)),
            name: None,
        }))
    else {
        panic!("a clip")
    };
    s.run(Command::Clip(clip::Command::NotesAdd {
        clip,
        notes: vec![
            note(0, 48, 3 * BAR),
            note(0, 72, 480),
            note(BAR, 74, 480),
            note(2 * BAR - 960, 76, 480),
        ],
    }));
    if effects {
        let Output::Device(device::Output::Insert { device }) =
            s.exec(Command::Device(device::Command::Insert {
                track: Some(fixture.track.clone()),
                master: false,
                kind: "faulk.echo".into(),
                index: 0,
            }))
        else {
            panic!("an echo")
        };
        s.run(Command::Device(device::Command::SetParam {
            device,
            param: "feedback".into(),
            value: 0.7,
        }));
        let Output::Device(device::Output::Insert { device }) =
            s.exec(Command::Device(device::Command::Insert {
                track: Some(fixture.track.clone()),
                master: false,
                kind: "faulk.compressor".into(),
                index: 1,
            }))
        else {
            panic!("a compressor")
        };
        for (param, value) in [
            ("threshold", -30.0),
            ("ratio", 10.0),
            ("attack", 0.001),
            ("release", 1.0),
        ] {
            s.run(Command::Device(device::Command::SetParam {
                device: device.clone(),
                param: param.into(),
                value,
            }));
        }
    }
    s
}

#[test]
fn a_play_from_inside_a_held_note_sounds_it_from_the_first_block() {
    let mut s = held(false);
    // The playhead is put a bar and a beat into the held note (the short note of bar 2 is over
    // there, the next one starts a second later), then played.
    s.run(Command::Transport(transport::Command::Seek {
        tick: Tick(BAR + 960),
    }));
    s.run(Command::Transport(transport::Command::Play {}));
    s.render_secs(1.5);
    s.run(Command::Transport(transport::Command::Stop {}));
    s.render_secs(0.5);
    let r = parity(&s.into_scenario());
    r.assert_clean();
    // From the first block, and only the held note until the next one (1 s): its attack is
    // played again where the play starts.
    r.assert_onset_at(0.0, 0.01, 0.001, 0.0);
    r.assert_audible(0.02..0.95, 0.05);
    println!(
        "for listening: {}",
        r.write_wav("note-chase-play").display()
    );
}

#[test]
fn a_seek_while_playing_into_a_held_note_sounds_it_from_the_seek() {
    // Playing from the start, then sought into bar 2 beat 2 at 0.3 s: the short notes there are
    // over, the held note is started again at the seek, on both targets, until the next note
    // (1 s later).
    let mut s = held(false);
    s.run(Command::Transport(transport::Command::Play {}));
    s.render_secs(0.3);
    s.run(Command::Transport(transport::Command::Seek {
        tick: Tick(BAR + 960),
    }));
    s.render_secs(1.5);
    s.run(Command::Transport(transport::Command::Stop {}));
    s.render_secs(0.5);
    let r = parity(&s.into_scenario());
    r.assert_clean();
    r.assert_audible(0.35..1.25, 0.05);
}

fn bars(from: u32, to: u32) -> ExportSettings {
    ExportSettings {
        region: ExportRegion::Bars,
        from_bar: Some(from),
        to_bar: Some(to),
        ..ExportSettings::default()
    }
}

/// RMS in dB of the left channel over `window` seconds.
fn rms_db(r: &test_support::Render, window: core::ops::Range<f32>) -> f32 {
    20.0 * r.rms_in(window).log10()
}

/// The largest difference between `r`'s first `frames` frames and `song`'s from `at` seconds.
fn max_diff(r: &test_support::Render, song: &test_support::Render, at: f32, frames: usize) -> f32 {
    let at = (at * 48_000.0) as usize;
    r.left[..frames]
        .iter()
        .zip(&song.left[at..at + frames])
        .map(|(a, b)| (a - b).abs())
        .fold(0.0f32, f32::max)
}

#[test]
fn a_range_holds_the_note_the_echo_and_the_compressor_of_the_bars_before_it_as_the_song_does() {
    let state: State = held(true).state().clone();
    let song = export_native(&state, ExportSettings::default()).render();
    // Bar 3 alone: the held note started in bar 1, the echo repeats the note of bar 2 and the
    // compressor still holds what bars 1 and 2 pushed into it: the lead-in plays bars 1 and 2.
    // Bar 2 alone: its lead-in is bar 1 only (the song starts there).
    for (bar, from) in [(3u32, 4.0f32), (2, 2.0)] {
        let range = export_native(&state, bars(bar, bar));
        let r = range.render();
        r.assert_clean();
        assert_eq!(
            range.body_frames,
            2 * 48_000,
            "the file holds the range only"
        );
        let (in_song, alone) = (rms_db(&song, from..from + 2.0), rms_db(&r, 0.0..2.0));
        assert!(
            (in_song - alone).abs() < 0.1,
            "bar {bar} is {alone:.2} dB alone and {in_song:.2} dB in the song"
        );
        // The song's samples, from the range's first frame.
        let diff = max_diff(&r, &song, from, 90_000);
        assert!(diff < 1e-3, "bar {bar}: {diff}");
    }
    // The same render in the WASM module.
    let native = export_native(&state, bars(3, 3));
    let wasm = export_wasm(&state, bars(3, 3));
    assert_eq!(wasm.body_frames, native.body_frames);
    wasm.render()
        .assert_close(&native.render(), test_support::PARITY_TOLERANCE);
}

#[test]
fn without_the_lead_in_the_range_would_start_cold() {
    // The same job with its lead-in taken out: the transport starts at the range, so the held
    // note is chased but the echo and the compressor start empty, and the range is not the
    // song's (the lead-in is what makes it so, the test above).
    let state: State = held(true).state().clone();
    let song = export_native(&state, ExportSettings::default()).render();
    let mut job = test_support::export::job_of(&state, bars(3, 3));
    assert_eq!(job.plan.lead_in_tick, Tick(0));
    assert_eq!(job.plan.lead_in_frames, 4 * 48_000);
    let seq = engine::msg::Header::decode(&job.start, 1).unwrap().seq;
    job.plan.lead_in_frames = 0;
    job.start = engine::msg::encode_stream(
        1,
        seq,
        &[engine::msg::ControlMsg::Play {
            from: job.plan.start_tick,
        }],
    )
    .unwrap();
    let cold = test_support::export::export_job_native(&job, &test_support::Disk::default());
    let r = cold.render();
    r.assert_onset_at(0.0, 0.01, 0.001, 0.0);
    let diff = max_diff(&r, &song, 4.0, 90_000);
    assert!(diff > 1e-2, "a cold start sounds like the song: {diff}");
}

#[test]
fn a_range_whose_lead_in_starts_inside_a_note_chases_it_there() {
    // A note held from bar 1 to the end of bar 5; bar 4 alone has its lead-in from bar 2, inside
    // the note: the note is started again where the lead-in starts and sounds through the range
    // at the song's level (its attack is two bars back, its sustain the same).
    let fixture = commands::testing::fixture();
    let mut s = Session::from_state(fixture.state.clone(), commands::testing::context());
    let Output::Clip(clip::Output::Create { clip, .. }) =
        s.exec(Command::Clip(clip::Command::Create {
            track: fixture.track.clone(),
            at: clip::ClipTarget::Arrangement { start: Tick(0) },
            length: Some(Tick(6 * BAR)),
            name: None,
        }))
    else {
        panic!("a clip")
    };
    s.run(Command::Clip(clip::Command::NotesAdd {
        clip,
        notes: vec![note(0, 48, 5 * BAR)],
    }));
    let state: State = s.state().clone();
    let job = test_support::export::job_of(&state, bars(4, 4));
    assert_eq!(job.plan.lead_in_tick, Tick(BAR));
    let song = export_native(&state, ExportSettings::default()).render();
    let native = export_native(&state, bars(4, 4));
    let r = native.render();
    r.assert_clean();
    r.assert_audible(0.0..1.95, 0.05);
    let (in_song, alone) = (rms_db(&song, 6.0..8.0), rms_db(&r, 0.0..2.0));
    assert!(
        (in_song - alone).abs() < 0.1,
        "bar 4 is {alone:.2} dB alone and {in_song:.2} dB in the song"
    );
    let wasm = export_wasm(&state, bars(4, 4));
    wasm.render()
        .assert_close(&r, test_support::PARITY_TOLERANCE);
    println!(
        "for listening: {}",
        native.write("note-chase-bar-4").display()
    );
}
