//! #1032, #1033: the undo of a time edit (and of the placement commands that share its commit)
//! puts back exactly the state before, whatever a project may hold that the commands refuse to
//! write: an automation point out of its parameter's range, a lane on a parameter the device
//! lacks, audio placements that overlap or end past their clip. A restore sent by hand keeps
//! every check.

use crate::arrangement_examples;
use ::project::{
    AutomationLane, AutomationPoint, AutomationTarget, ClipContent, DeviceId, Frame, IdGenerator,
    LaneId, Marker, MarkerId, Placement, PlacementId, Shape, Span, Tick, TrackId,
};
use commands::arrangement::{Command as A, Edge, IfOccupied, TrackMove};
use commands::testing::{check, check_refusal, context};
use commands::{Author, Command, CommandError, Context, State, Undo, arrangement, history, run};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const BAR: i64 = 3840;

/// What a project that opens may hold and a command does not write.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Bad {
    /// Points out of the parameter's range, on a track's lane and on the master's.
    Range,
    /// Lanes on a parameter the device does not know.
    UnknownParam,
    /// A lane on a parameter the device knows but does not hold.
    MissingParam,
    /// Two audio placements that overlap.
    AudioOverlap,
    /// An audio placement that ends past its clip, which has no loop.
    PastClip,
    /// Two MIDI placements that overlap.
    MidiOverlap,
}

const ALL: [Bad; 6] = [
    Bad::Range,
    Bad::UnknownParam,
    Bad::MissingParam,
    Bad::AudioOverlap,
    Bad::PastClip,
    Bad::MidiOverlap,
];

/// A state with some of the bad values and the ids the tests use.
struct Fx {
    state: State,
    midi: [TrackId; 2],
    audio: [TrackId; 2],
    /// The audio placement whose start the overlap follows.
    placement: PlacementId,
}

fn cmd(v: Value) -> Command {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"))
}

fn a(command: A) -> Command {
    Command::Arrangement(command)
}

fn created(state: &mut State, ctx: &mut Context, v: Value, field: &str) -> String {
    let out = run(&cmd(v), state, ctx).unwrap().output;
    let out = serde_json::to_value(out).unwrap();
    out[field].as_str().unwrap().to_owned()
}

fn ids(seed: u64) -> IdGenerator {
    IdGenerator::new(
        1_710_000_000_000 + seed,
        0x00CC_0000_0000_0000_0000 + u128::from(seed),
    )
}

/// Adds a lane on `param` of the device, the value of its points as given.
fn lane(
    state: &mut State,
    owner: Option<&TrackId>,
    device: &DeviceId,
    param: &str,
    value: f64,
    gen_ids: &mut IdGenerator,
) {
    let points = [0, 960, 5000, 9000]
        .into_iter()
        .map(|tick| {
            let shape = Shape::Linear;
            (Tick(tick), AutomationPoint { value, shape })
        })
        .collect();
    let target = AutomationTarget::Device {
        device: device.clone(),
        param: param.into(),
    };
    state
        .project
        .lanes_mut(owner)
        .unwrap()
        .insert(LaneId::generate(gen_ids), AutomationLane { target, points });
}

/// The frames of the audio fixture's clip.
fn clip_frames(state: &State, track: &TrackId, clip: &::project::ClipId) -> u64 {
    match &state.project.tracks[track].clips[clip].content {
        ClipContent::Audio { frames, .. } => frames.get(),
        ClipContent::Midi { .. } => panic!("not audio"),
    }
}

/// The arrangement fixture with an audio placement at bar 2, a second track of each kind, an
/// effect on the track and on the master, and the bad values asked for. It opens.
fn fx(bad: &[Bad]) -> Fx {
    let f = arrangement_examples::fx();
    let (mut s, placement) = arrangement_examples::with_audio_placement(&f);
    let mut ctx = context();
    let kind = "faulk.filter";
    let on_track = created(
        &mut s,
        &mut ctx,
        json!({"type": "device.insert", "track": f.track, "kind": kind, "index": 0}),
        "device",
    );
    let on_master = created(
        &mut s,
        &mut ctx,
        json!({"type": "device.insert", "master": true, "kind": kind, "index": 0}),
        "device",
    );
    let mut more = |kind: &str| {
        let v = json!({"type": "track.create", "kind": kind});
        TrackId::parse(&created(&mut s, &mut ctx, v, "track")).unwrap()
    };
    let (midi, audio) = (more("midi"), more("audio"));
    let on_track = DeviceId::parse(&on_track).unwrap();
    let on_master = DeviceId::parse(&on_master).unwrap();
    let mut g = ids(1);
    // Something after every cut, so that each time edit changes the project.
    let (tick, name) = (Tick(20 * BAR), "End".into());
    let marker = MarkerId::generate(&mut g);
    s.project.markers.insert(
        marker,
        Marker {
            tick,
            name,
            color: None,
        },
    );
    for kind in bad {
        match kind {
            Bad::Range => {
                lane(&mut s, Some(&f.track), &on_track, "cutoff", 1.0e9, &mut g);
                lane(&mut s, None, &on_master, "cutoff", -1.0e9, &mut g);
            }
            Bad::UnknownParam => {
                lane(
                    &mut s,
                    Some(&f.track),
                    &on_track,
                    "gone.long_ago",
                    7.5,
                    &mut g,
                );
                lane(&mut s, None, &on_master, "gone.long_ago", 7.5, &mut g);
            }
            Bad::MissingParam => {
                let track = s.project.tracks.get_mut(&f.track).unwrap();
                let device = track.devices.get_mut(&on_track).unwrap();
                assert!(device.params.remove("resonance").is_some());
                lane(&mut s, Some(&f.track), &on_track, "resonance", 0.5, &mut g);
            }
            Bad::AudioOverlap => {
                let track = s.project.tracks.get_mut(&f.audio_track).unwrap();
                let mut p = track.placements[&placement].clone();
                p.start = Tick(p.start.get() + 10);
                track.placements.insert(PlacementId::generate(&mut g), p);
            }
            Bad::PastClip => {
                let frames = clip_frames(&s, &f.audio_track, &f.audio_clip);
                let track = s.project.tracks.get_mut(&f.audio_track).unwrap();
                let span = Span::Frames {
                    length: Frame::new(frames),
                    offset: Frame::new(frames / 2),
                };
                let p = Placement {
                    clip: f.audio_clip.clone(),
                    start: Tick(5 * BAR),
                    span,
                    fade_in: Tick::ZERO,
                    fade_out: Tick::ZERO,
                };
                track.placements.insert(PlacementId::generate(&mut g), p);
            }
            Bad::MidiOverlap => {
                let track = s.project.tracks.get_mut(&f.track).unwrap();
                let mut p = track.placements[&f.a].clone();
                p.start = Tick(p.start.get() + 100);
                track.placements.insert(PlacementId::generate(&mut g), p);
            }
        }
    }
    s.project.validate().unwrap();
    s.history = State::new(s.project.clone()).history;
    Fx {
        state: s,
        midi: [f.track.clone(), midi],
        audio: [f.audio_track.clone(), audio],
        placement,
    }
}

fn insert(at: i64, length: i64) -> Command {
    a(A::InsertTime {
        at: Tick(at),
        length: Tick(length),
    })
}

fn delete(from: i64, to: i64) -> Command {
    a(A::DeleteTime {
        from: Tick(from),
        to: Tick(to),
    })
}

fn h(command: history::Command) -> Command {
    Command::History(command)
}

/// A context whose ids are apart from the fixture's.
fn fresh() -> Context {
    let mut ctx = context();
    ctx.ids = ids(500);
    ctx
}

fn undo(s: &mut State) -> Result<(), CommandError> {
    run(&h(history::Command::Undo {}), s, &mut fresh()).map(|_| ())
}

fn redo(s: &mut State) -> Result<(), CommandError> {
    run(&h(history::Command::Redo {}), s, &mut fresh()).map(|_| ())
}

/// The commands that cut or move what the bad values are on.
fn time_edits() -> Vec<Command> {
    vec![
        insert(0, BAR),
        insert(BAR + 500, 700),
        insert(BAR + 5, 7),
        delete(0, BAR),
        delete(BAR + 100, BAR + 900),
        delete(0, 8 * BAR),
        delete(5 * BAR + 100, 6 * BAR),
    ]
}

#[test]
fn a_time_edit_is_undone_and_redone_exactly_whatever_the_project_holds() {
    let mut sets: Vec<Vec<Bad>> = ALL.iter().map(|b| vec![*b]).collect();
    sets.push(ALL.to_vec());
    sets.push(vec![]);
    for bad in sets {
        let from = fx(&bad).state;
        for command in time_edits() {
            check(&command, &from, &fresh()).unwrap_or_else(|e| panic!("{bad:?}: {e}"));
            let mut s = from.clone();
            run(&command, &mut s, &mut fresh()).unwrap();
            let after = s.project.clone();
            assert_ne!(after, from.project, "{command:?}");
            after.validate().unwrap();
            for _ in 0..2 {
                undo(&mut s).unwrap_or_else(|e| panic!("{bad:?} {command:?}: {e}"));
                assert_eq!(s.project, from.project, "{bad:?} {command:?}");
                redo(&mut s).unwrap_or_else(|e| panic!("{bad:?} {command:?}: {e}"));
                assert_eq!(s.project, after, "{bad:?} {command:?}");
            }
        }
    }
}

/// The inverse of `command` from `from`, and the state it is sent from.
fn inverse(from: &State, command: &Command) -> (Command, State) {
    let mut s = from.clone();
    let outcome = run(command, &mut s, &mut fresh()).unwrap();
    let Undo::Inverse(inverse) = outcome.undo else {
        panic!("an inverse")
    };
    (*inverse, s)
}

#[test]
fn a_restore_sent_by_hand_keeps_every_check() {
    for (bad, command, message) in [
        (Bad::Range, insert(0, BAR), "this parameter is"),
        (Bad::UnknownParam, insert(0, BAR), "param"),
        (Bad::MissingParam, insert(0, BAR), "param"),
        (Bad::AudioOverlap, insert(0, BAR), "would overlap"),
        (Bad::PastClip, insert(0, BAR), "ends inside the clip"),
    ] {
        let from = fx(&[bad]).state;
        let (back, mut s) = inverse(&from, &command);
        // The same command as an agent would send it: the JSON does not carry the exception.
        let mut sent = serde_json::to_value(&back).unwrap();
        assert!(sent.get("exact").is_none());
        let err = run(&cmd(sent.clone()), &mut s.clone(), &mut fresh()).unwrap_err();
        assert!(format!("{err}").contains(message), "{bad:?}: {err}");
        // Nor can a call ask for it.
        sent["exact"] = json!(true);
        let err = serde_json::from_value::<Command>(sent).unwrap_err();
        assert!(err.to_string().contains("unknown field `exact`"), "{err}");
        // The undo itself is not refused.
        undo(&mut s).unwrap();
        assert_eq!(s.project, from.project);
    }
    let schema = serde_json::to_string(&schemars::schema_for!(arrangement::Command)).unwrap();
    assert!(!schema.contains("\"exact\""));
}

#[test]
fn an_undo_of_a_sound_project_passes_every_check_too() {
    // No new invalid state: what the undo of a sound project writes is what a call may write.
    let from = fx(&[]).state;
    for command in time_edits() {
        let (back, mut s) = inverse(&from, &command);
        let sent = cmd(serde_json::to_value(&back).unwrap());
        run(&sent, &mut s, &mut fresh()).unwrap_or_else(|e| panic!("{command:?}: {e}"));
        assert_eq!(s.project, from.project, "{command:?}");
    }
}

#[test]
fn a_cut_after_the_end_of_the_clip_leaves_no_placement_out_of_it() {
    // The placement past its clip plays nothing after the clip's end (one second of frames from
    // its middle: half a second at 120 bpm is 960 ticks): a cut there makes no placement whose
    // offset no folder may hold, so that the redo is not refused either.
    let f = fx(&[Bad::PastClip]);
    let audio = &f.state.project.tracks[&f.audio[0]];
    let count = audio.placements.len();
    let past = audio
        .placements
        .iter()
        .find(|(_, p)| p.start == Tick(5 * BAR))
        .map(|(id, _)| id.clone())
        .unwrap();
    for command in [
        insert(5 * BAR + 1500, BAR),
        delete(5 * BAR + 1200, 5 * BAR + 1300),
    ] {
        check(&command, &f.state, &fresh()).unwrap();
        let mut s = f.state.clone();
        run(&command, &mut s, &mut fresh()).unwrap();
        s.project.validate().unwrap();
        // The part that plays stays, nothing follows it.
        assert_eq!(s.project.tracks[&f.audio[0]].placements.len(), count);
        undo(&mut s).unwrap();
        assert_eq!(s.project, f.state.project);
        redo(&mut s).unwrap();
        undo(&mut s).unwrap();
        assert_eq!(s.project, f.state.project);
    }
    let at = Tick(5 * BAR + 1500);
    let split = a(A::Split {
        placement: past.clone(),
        at,
    });
    let err = check_refusal(&split, &f.state, &fresh()).unwrap();
    assert!(err.to_string().contains("not even one frame"), "{err}");
    // So is its start dragged there; dragged to where the clip plays, it is undone exactly.
    let start = |to: i64| {
        a(A::Resize {
            placement: past.clone(),
            edge: Edge::Start,
            to: Tick(to),
            if_occupied: IfOccupied::Replace,
            clip_length: None,
            exact: false,
        })
    };
    let err = check_refusal(&start(5 * BAR + 1500), &f.state, &fresh()).unwrap();
    assert!(err.to_string().contains("not even one frame"), "{err}");
    check(&start(5 * BAR + 300), &f.state, &fresh()).unwrap();
}

#[test]
fn a_sound_project_keeps_its_plain_inverses() {
    // The exception is only there for a project that needs it.
    let from = fx(&[Bad::MidiOverlap]).state;
    for command in time_edits() {
        let (back, _) = inverse(&from, &command);
        let sent = cmd(serde_json::to_value(&back).unwrap());
        assert_eq!(sent, back, "{command:?}");
    }
}

#[test]
fn an_inverse_still_refuses_what_no_project_may_hold() {
    // The exception is of the rules a folder may break, not of the model's: the inverse applied
    // to another state than the one its edit left is refused, and changes nothing.
    let f = fx(&[Bad::AudioOverlap, Bad::Range]);
    let (back, s) = inverse(&f.state, &insert(0, BAR));
    let refused = |mut s: State, what: &str| {
        let before = s.clone();
        back.apply(&mut s, &mut fresh())
            .expect_err(&format!("refused: {what}"));
        assert_eq!(s, before, "{what}");
    };
    let mut gone = s.clone();
    gone.project.tracks.remove(&f.audio[0]);
    refused(gone, "a track that is gone");
    let mut no_clip = s.clone();
    let track = no_clip.project.tracks.get_mut(&f.audio[0]).unwrap();
    track.clips.clear();
    refused(no_clip, "a clip that is gone");
    let mut no_lane = s.clone();
    no_lane.project.master_automation.clear();
    refused(no_lane, "a lane that is gone");
    // A value that is not finite, in a lane the exception covers.
    let Command::Arrangement(A::RestoreTime { lanes, .. }) = &back else {
        panic!("{back:?}")
    };
    let mut infinite = back.clone();
    if let Command::Arrangement(A::RestoreTime { lanes, .. }) = &mut infinite {
        lanes[0].points[0].value = f64::INFINITY;
    }
    assert!(!lanes.is_empty());
    let err = infinite.apply(&mut s.clone(), &mut fresh()).unwrap_err();
    assert!(format!("{err}").contains("finite"), "{err}");
}

struct Rng(u64);

impl Rng {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        usize::try_from(self.0 % n as u64).unwrap()
    }

    fn tick(&mut self, n: i64) -> i64 {
        i64::try_from(self.below(usize::try_from(n).unwrap())).unwrap()
    }

    fn pick<T: Clone>(&mut self, of: &[T]) -> Option<T> {
        (!of.is_empty()).then(|| of[self.below(of.len())].clone())
    }
}

const COMMANDS: [&str; 11] = [
    "insert_time",
    "delete_time",
    "move",
    "move_to_track",
    "split",
    "resize",
    "delete",
    "duplicate",
    "repeat",
    "place",
    "restore",
];

/// A random command; `None` when the state holds nothing to run it on.
fn random(rng: &mut Rng, f: &Fx, s: &State, name: &str) -> Option<Command> {
    let pairs = [&f.midi, &f.audio];
    let pair = pairs[rng.below(2)];
    let side = rng.below(2);
    let track = &s.project.tracks[&pair[side]];
    let placements: Vec<PlacementId> = track.placements.keys().cloned().collect();
    let clips: Vec<::project::ClipId> = track.clips.keys().cloned().collect();
    let (x, y) = (rng.tick(6 * BAR), 1 + rng.tick(2 * BAR));
    let by = Tick(rng.tick(6000) - 3000);
    let if_occupied = IfOccupied::Replace;
    Some(match name {
        "insert_time" => insert(x, y),
        "delete_time" => delete(x, x + y),
        "move" => a(A::Move {
            placements: vec![rng.pick(&placements)?],
            by,
            if_occupied,
        }),
        "move_to_track" => a(A::MoveToTrack {
            moves: vec![TrackMove {
                placement: rng.pick(&placements)?,
                track: pair[1 - side].clone(),
            }],
            by: Some(by),
            if_occupied,
        }),
        "split" => {
            let placement = rng.pick(&placements)?;
            let at = Tick(track.placements[&placement].start.get() + 1 + rng.tick(1500));
            a(A::Split { placement, at })
        }
        // Of an audio placement: the inverse of a MIDI one is not always a restore (#1040).
        "resize" if pair[0] == f.audio[0] => {
            let placement = rng.pick(&placements)?;
            let start = track.placements[&placement].start.get();
            a(A::Resize {
                placement,
                edge: rng.pick(&[Edge::Start, Edge::End])?,
                to: Tick((start + rng.tick(4000) - 1000).max(0)),
                if_occupied,
                clip_length: None,
                exact: false,
            })
        }
        "resize" => return None,
        "delete" => a(A::Delete {
            placements: vec![rng.pick(&placements)?],
        }),
        "duplicate" => a(A::Duplicate {
            placements: vec![rng.pick(&placements)?],
            linked: rng.below(2) == 0,
            by: None,
            if_occupied,
        }),
        "repeat" => a(A::Repeat {
            placement: rng.pick(&placements)?,
            until: Tick(x + 2 * BAR),
            if_occupied,
        }),
        "place" => a(A::Place {
            clip: rng.pick(&clips)?,
            start: Tick(x),
            length: None,
            offset: None,
            if_occupied,
            copy: rng.below(2) == 0,
        }),
        // Sent by hand: a placement put somewhere else, or taken away.
        "restore" => {
            let id = rng.pick(&placements)?;
            let p = &track.placements[&id];
            let (put, remove) = if rng.below(2) == 0 {
                (json!([]), json!([id]))
            } else {
                let mut record = match p.span {
                    Span::Ticks { length, offset } => json!({"length": length, "offset": offset}),
                    Span::Frames { length, offset } => json!({
                        "length": 0, "offset": 0,
                        "frames": {"length": length.get(), "offset": offset.get()}
                    }),
                };
                record["id"] = json!(id);
                record["clip"] = json!(p.clip);
                record["start"] = json!(x);
                (json!([record]), json!([]))
            };
            cmd(json!({
                "type": "arrangement.restore",
                "edits": [{"track": pair[side], "put": put, "remove": remove, "clips": [], "remove_clips": []}]
            }))
        }
        other => panic!("{other}"),
    })
}

/// The bad values the state holds (what the checks a call meets would refuse).
fn held(f: &Fx, s: &State) -> Vec<Bad> {
    let mut out = vec![];
    let tempo = s.project.tempo();
    for (track, kind) in f
        .midi
        .iter()
        .map(|t| (t, Bad::MidiOverlap))
        .chain(f.audio.iter().map(|t| (t, Bad::AudioOverlap)))
    {
        let track = &s.project.tracks[track];
        let spans: Vec<(i64, i64)> = track
            .placements
            .values()
            .map(|p| {
                let length = match (&p.span, &track.clips[&p.clip].content) {
                    (Span::Ticks { length, .. }, _) => length.get(),
                    (Span::Frames { length, offset }, ClipContent::Audio { media, frames, .. }) => {
                        if offset.get() + length.get() > frames.get() {
                            out.push(Bad::PastClip);
                        }
                        tempo.frames_to_ticks(*length, media.sample_rate).get()
                    }
                    _ => panic!("a kind"),
                };
                (p.start.get(), p.start.get() + length)
            })
            .collect();
        let overlap = spans
            .iter()
            .enumerate()
            .any(|(i, a)| spans.iter().skip(i + 1).any(|b| a.0 < b.1 && b.0 < a.1));
        if overlap {
            out.push(kind);
        }
    }
    let lanes = s.project.master_automation.values().chain(
        s.project
            .tracks
            .values()
            .flat_map(|t| t.automation.values()),
    );
    for lane in lanes.filter(|l| !l.points.is_empty()) {
        if let AutomationTarget::Device { param, .. } = &lane.target {
            out.push(match param.as_str() {
                "cutoff" => Bad::Range,
                "resonance" => Bad::MissingParam,
                _ => Bad::UnknownParam,
            });
        }
    }
    out.sort();
    out.dedup();
    out
}

/// Random edits of the user and of an agent over projects that hold the bad values: every
/// accepted edit is undone and redone exactly, and a refusal changes nothing. The two commands that
/// place from the launch grid (`place_from_slot`, `place_scene`) and the `resize` of a MIDI
/// placement, whose inverse is not always a restore, are not drawn.
#[test]
fn every_accepted_edit_is_undone_and_redone_exactly() {
    let mut accepted = BTreeMap::<&str, u32>::new();
    let mut with_bad = BTreeMap::<(Bad, bool), u32>::new();
    for seed in 1u64..=150 {
        let mut rng = Rng(0x9E37_79B9_7F4A_7C15u64.wrapping_mul(seed));
        let bad: Vec<Bad> = ALL.into_iter().filter(|_| rng.below(3) > 0).collect();
        let f = fx(&bad);
        let mut s = f.state.clone();
        let mut states = vec![s.project.clone()];
        let mut ctx = context();
        ctx.ids = ids(1000 + seed);
        for _ in 0..20 {
            let name = COMMANDS[rng.below(COMMANDS.len())];
            let Some(command) = random(&mut rng, &f, &s, name) else {
                continue;
            };
            ctx.author = match rng.below(3) {
                0 => Author::Agent {
                    name: "assistant".into(),
                },
                _ => Author::User,
            };
            let before = s.clone();
            if run(&command, &mut s, &mut ctx).is_err() {
                assert_eq!(s, before, "a refusal changes nothing: {command:?}");
                continue;
            }
            if s.project == before.project {
                continue;
            }
            s.project
                .validate()
                .unwrap_or_else(|e| panic!("seed {seed}: {command:?}: {e:?}"));
            *accepted.entry(name).or_default() += 1;
            let time = name.ends_with("_time");
            for bad in held(&f, &before) {
                *with_bad.entry((bad, time)).or_default() += 1;
            }
            states.truncate(s.history.undo.len());
            states.push(s.project.clone());
        }
        assert_eq!(states.len(), s.history.undo.len() + 1);
        for _ in 0..2 {
            for expected in states.iter().rev().skip(1) {
                undo(&mut s).unwrap_or_else(|e| panic!("seed {seed}: {e}"));
                assert_eq!(s.project, *expected, "seed {seed}: undo");
            }
            for expected in states.iter().skip(1) {
                redo(&mut s).unwrap_or_else(|e| panic!("seed {seed}: {e}"));
                assert_eq!(s.project, *expected, "seed {seed}: redo");
            }
        }
    }
    for name in COMMANDS {
        let n = accepted.get(name).copied().unwrap_or(0);
        assert!(n >= 20, "{name} ran {n} times");
    }
    for bad in ALL {
        for time in [true, false] {
            let n = with_bad.get(&(bad, time)).copied().unwrap_or(0);
            assert!(n >= 20, "{bad:?}, time edit {time}: {n} edits");
        }
    }
}

#[test]
fn the_fixture_holds_what_it_says() {
    for bad in ALL {
        let f = fx(&[bad]);
        assert_eq!(held(&f, &f.state), [bad]);
        assert!(
            f.state.project.tracks[&f.audio[0]]
                .placements
                .contains_key(&f.placement)
        );
    }
    let f = fx(&[]);
    assert_eq!(held(&f, &f.state), []);
}
