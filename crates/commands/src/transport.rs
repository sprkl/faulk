//! `transport.*`: playback and the saved transport settings: play, stop, position, tempo,
//! time signature, loop region and metronome (epic 3, TR).
//!
//! Contract of the values (TR-3):
//!
//! - **`play`, `stop`, `pause` and `seek` are `live`**: they change neither the project nor the
//!   session and never enter the history. `apply` only checks the position of `seek` and `pause`; their
//!   engine messages come from `engine_msgs::compile` (PR-3): `seek` moves the cue
//!   and the marker, `pause` stops and moves the cue only, `play` starts from the cue
//!   (nothing while already playing), `stop` stops and puts the playhead on the marker
//!   (#360); a `stop` with the playhead already on the marker goes on to position 0 and
//!   moves the marker there, so the position shown is always where `play` restarts.
//! - **Tempo, time signature and the loop region are `edit`s** in the project: undoable
//!   and saved. **The loop switch and the metronome are `setting`s** (#473): saved, listed
//!   in the history's activity log, never undone. A tempo outside [`Tempo::MIN`], [`Tempo::MAX`] BPM is refused, never
//!   clamped. One tempo per project in the MVP; the time signature set here is the starting
//!   one (the first point of the map), the changes after it are
//!   `arrangement.time_signature_change.*`'s (#990).
//! - The launch quantization is one value for the whole project (`none`, `sixteenth`, `beat`,
//!   `bar`, `bars_2`, `bars_4`, `bars_8`; one bar by default): `transport.set_launch_quantize`
//!   sets it, a value outside the list is refused by the schema.
//! - The loop region needs `0 <= start < end <= MAX_TICK`. The loop cannot be enabled
//!   without a region; clearing the region turns the loop off (the project would be
//!   invalid otherwise), and the inverse of that clear turns it back on.
//! - A command that changes nothing returns no inverse and no event.

use crate::contract::{CommandError, Context, Outcome, ProjectEvent, State, Undo};
use crate::macros::domain;
use project::limits::{MAX_COUNT_IN_BARS, MAX_TICK};
use project::{
    LoopRegion, MAX_GAIN_DB, MIN_GAIN_DB, Quantize, Tempo, Tick, TickLoop, TimeSignature,
};

domain! {
    domain = "transport", schema = ("TransportCommand", "TransportOutput");

    /// Start playback from the playhead: the marker (the last `transport.seek`, the start
    /// of the project at first), or where `transport.pause` left it.
    /// Does nothing while already playing. Played live: not undoable, not saved.
    "transport.play" (kind = "live", undo = "none", destructive = false)
    Play {} => {};

    /// Stop playback and put the playhead back on the marker (the last `transport.seek`, or
    /// the start of the project at first), so the position shown is the one
    /// `transport.play` restarts from. Sent again with the playhead already on the marker,
    /// it goes back to the start of the project (tick 0) and the marker with it. To stay
    /// where the playhead is, use `transport.pause`. Played live: not undoable, not saved.
    "transport.stop" (kind = "live", undo = "none", destructive = false)
    Stop {} => {};

    /// Pause playback at `tick`, the playhead position (960 ticks per quarter note), from 0
    /// to 2^40: playback stops there and `transport.play` resumes from there, while the
    /// marker (the last `transport.seek`) stays where it was, so `transport.stop` still
    /// brings the playhead back to it. Played live: not undoable, not saved.
    "transport.pause" (kind = "live", undo = "none", destructive = false)
    Pause {
        tick: Tick,
    } => {};

    /// Move the playhead to `tick` (960 ticks per quarter note), from 0 to 2^40. Played
    /// live: not undoable, not saved.
    "transport.seek" (kind = "live", undo = "none", destructive = false)
    Seek {
        tick: Tick,
    } => {};

    /// Set the project's tempo in BPM, from 20 to 999. A value outside the range or not
    /// a number is refused, and so is a tempo at which an audio placement (whose length is
    /// in frames of its file, so its end in ticks follows the tempo) would end past 2^40.
    /// Starts stay on their tick. A faster tempo lengthens audio placements in ticks: one
    /// that would then run into the next audio placement of its track is shortened, in whole
    /// frames, to end where that one starts (the last one put down wins), never refused.
    /// Undo: set the previous tempo back, with the exact lengths of the shortened placements.
    "transport.set_tempo" (kind = "edit", undo = "inverse", destructive = false)
    SetTempo {
        #[schemars(range(min = 20.0, max = 999.0))]
        bpm: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        // Internal: the exact lengths an undo gives back, not in the schema.
        #[schemars(skip)]
        placements: Option<Vec<crate::clip::PlacementFrames>>,
    } => {
        /// The tempo before the command, in BPM.
        previous: f64,
    };

    /// Set the project's starting time signature (from bar 1 to the first
    /// `arrangement.time_signature_change`, the whole song when there is none): numerator 1
    /// to 32, denominator a power of two from 1 to 32 (4 and 4 is common time). Anything else
    /// is refused, and so is a signature that would leave a time-signature change inside a
    /// bar (the changes stay at their ticks; the message names the bar). Undo: set the
    /// previous signature back.
    "transport.set_time_signature" (kind = "edit", undo = "inverse", destructive = false)
    SetTimeSignature {
        #[schemars(range(min = 1, max = 32))]
        numerator: u8,
        #[schemars(range(min = 1, max = 32))]
        denominator: u8,
        // Internal (#999): the inverse of an edit of a meter that held a change off a bar line
        // puts the signature back without the check of the bar lines. Not in the schema, and
        // no call can send it (an unknown field): only the history holds it.
        #[serde(skip)]
        restore: bool,
    } => {
        /// The numerator before the command.
        previous_numerator: u8,
        /// The denominator before the command.
        previous_denominator: u8,
    };

    /// Set the launch quantization, global to the project: the grid a clip or scene launch
    /// snaps to. One of `none` (at once), `sixteenth`, `beat`, `bar`, `bars_2`, `bars_4`,
    /// `bars_8`; a project starts at `bar`. Any other value is refused. Undo: set the
    /// previous value back.
    "transport.set_launch_quantize" (kind = "edit", undo = "inverse", destructive = false)
    SetLaunchQuantize {
        quantize: Quantize,
    } => {
        /// The quantization before the command.
        previous: Quantize,
    };

    /// Set the loop region `{"start": <tick>, "end": <tick>}` with `0 <= start < end <=
    /// 2^40`, or `null` for none. This does not turn the loop on (see
    /// `transport.toggle_loop`), unless `enabled` says so; clearing the region while the
    /// loop is on turns the loop off too. `enabled` (optional) turns the loop on or off
    /// with the region: on without a region is refused. Undo: set the previous region
    /// back, and the loop switch when the command changed it.
    "transport.set_loop" (kind = "edit", undo = "inverse", destructive = false)
    SetLoop {
        loop_region: Option<TickLoop>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        enabled: Option<bool>,
    } => {
        /// The region before the command.
        previous: Option<TickLoop>,
    };

    /// Turn the loop over the loop region on or off. Turning it on without a region is
    /// refused. A setting of the project: saved with it, listed in the history's activity
    /// log, but not undoable (undo and redo leave the switch as it is).
    "transport.toggle_loop" (kind = "setting", undo = "none", destructive = false)
    ToggleLoop {} => {
        /// Whether the loop is on after the command.
        enabled: bool,
    };

    /// Change the metronome: `enabled` (click on or off), `gain_db` (level, -96 to +6,
    /// `null` for silence) and `count_in_bars` (bars counted in before recording, 0 to 16). Every field is
    /// optional and a missing one is left as it is; at least one is required. A value
    /// outside its range is refused. A setting of the project: saved with it, listed in
    /// the history's activity log, but not undoable.
    "transport.set_metronome" (kind = "setting", undo = "none", destructive = false)
    SetMetronome {
        #[serde(default)]
        enabled: Option<bool>,
        #[serde(
            default,
            deserialize_with = "present",
            skip_serializing_if = "Option::is_none"
        )]
        #[schemars(schema_with = "optional_gain")]
        gain_db: Option<Option<f64>>,
        #[serde(default)]
        #[schemars(range(min = 0, max = 16))]
        count_in_bars: Option<u8>,
    } => {
        /// Whether the click was on before the command.
        previous_enabled: bool,
        /// The level before the command, in dB; `null` was silence.
        #[schemars(required, schema_with = "nullable_number")]
        previous_gain_db: Option<f64>,
        /// The count-in before the command, in bars.
        previous_count_in_bars: u8,
    };

    /// Read the transport settings saved with the project: the tempo in BPM, the starting
    /// time signature (`arrangement.time_signature_change.list` reads the changes after it),
    /// the launch quantization, the loop region (`null` when none) and whether
    /// the loop is on, and the metronome (on or off, level in dB with `null` for silence,
    /// count-in bars). Playback state (playing or not, the playhead) is not part of the
    /// project: it belongs to the engine and is not answered here. A query: changes nothing
    /// and never enters the history.
    "transport.get" (kind = "query", undo = "none", destructive = false)
    Get {} => {
        /// The tempo in BPM.
        tempo_bpm: f64,
        /// The starting time signature's numerator.
        numerator: u8,
        /// The starting time signature's denominator.
        denominator: u8,
        /// The launch quantization.
        launch_quantize: Quantize,
        /// The loop region in ticks; `null` when none is set.
        loop_region: Option<TickLoop>,
        /// Whether the transport loops over the loop region.
        loop_enabled: bool,
        /// Whether the metronome is on.
        metronome_enabled: bool,
        /// The metronome's level in dB; `null` is silence.
        #[schemars(required, schema_with = "nullable_number")]
        metronome_gain_db: Option<f64>,
        /// Bars counted in before recording.
        count_in_bars: u8,
    };
}

type Out = Outcome<Command, Output>;

fn invalid(field: &str, message: String) -> CommandError {
    CommandError::Invalid {
        field: field.into(),
        message,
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

fn edited(output: Output, inverse: Command, event: ProjectEvent) -> Out {
    Outcome {
        output,
        undo: Undo::Inverse(Box::new(inverse)),
        events: vec![event],
        control: vec![],
    }
}

/// The outcome of a setting that changed: its event, no inverse (it never enters the
/// undo history).
fn set(output: Output, event: ProjectEvent) -> Out {
    Outcome {
        output,
        undo: Undo::None,
        events: vec![event],
        control: vec![],
    }
}

/// Applies a command of this domain.
pub fn apply(command: &Command, state: &mut State, ctx: &mut Context) -> Result<Out, CommandError> {
    // A stop or a pause ends the capture of a recording take (`record.*`).
    let ends_take = |out: Out, ctx: &mut Context| -> Out {
        let mut out = out;
        out.events.extend(crate::record::end_capture(ctx));
        out
    };
    match command {
        Command::Play {} => Ok(unchanged(Output::Play {})),
        Command::Stop {} => Ok(ends_take(unchanged(Output::Stop {}), ctx)),
        Command::Pause { tick } | Command::Seek { tick } => {
            if !(0..=MAX_TICK).contains(&tick.get()) {
                return Err(invalid(
                    "tick",
                    format!("a position is 0 to {MAX_TICK} ticks, not {}", tick.get()),
                ));
            }
            Ok(match command {
                Command::Pause { .. } => ends_take(unchanged(Output::Pause {}), ctx),
                _ => unchanged(Output::Seek {}),
            })
        }
        Command::Get {} => {
            let p = &state.project;
            let signature = p.time_signature();
            let t = &p.transport;
            Ok(crate::query::answer(Output::Get {
                tempo_bpm: p.tempo().bpm(),
                numerator: signature.numerator(),
                denominator: signature.denominator(),
                launch_quantize: t.launch_quantize,
                loop_region: as_tick_loop(t.loop_region),
                loop_enabled: t.loop_enabled,
                metronome_enabled: t.metronome.enabled,
                metronome_gain_db: t
                    .metronome
                    .gain_db
                    .is_finite()
                    .then_some(t.metronome.gain_db),
                count_in_bars: t.metronome.count_in_bars,
            }))
        }
        Command::SetTempo { bpm, placements } => set_tempo(state, *bpm, placements.as_deref()),
        Command::SetTimeSignature {
            numerator,
            denominator,
            restore,
        } => set_time_signature(state, *numerator, *denominator, *restore),
        Command::SetLaunchQuantize { quantize } => set_launch_quantize(state, *quantize),
        Command::SetLoop {
            loop_region,
            enabled,
        } => set_loop(state, *loop_region, *enabled),
        Command::ToggleLoop {} => toggle_loop(state),
        Command::SetMetronome {
            enabled,
            gain_db,
            count_in_bars,
        } => set_metronome(state, *enabled, *gain_db, *count_in_bars),
    }
}

/// The audio placements of a track that would run past the start of the next audio
/// placement at tempo `new`, with their length in frames now and once shortened to end at
/// that start ("the last one put down wins", AU-6). Starts never move.
fn trimmed_audio(
    project: &project::Project,
    old: project::Tempo,
    new: project::Tempo,
) -> Vec<(project::PlacementId, project::Frame, project::Frame)> {
    let mut out = Vec::new();
    for t in project.tracks.values() {
        let mut audio: Vec<_> = t
            .placements
            .iter()
            .filter(|(_, p)| matches!(p.span, project::Span::Frames { .. }))
            .collect();
        audio.sort_by_key(|(_, p)| p.start.get());
        for (i, (id, p)) in audio.iter().enumerate() {
            let project::Span::Frames { length, .. } = p.span else {
                continue;
            };
            let Some((start, end)) = crate::clip::placement_ticks(new, t, p) else {
                continue;
            };
            let Some(next) = audio[i + 1..]
                .iter()
                .map(|(_, q)| q.start.get())
                .find(|s| *s > start)
            else {
                continue;
            };
            // An overlap the project already held (an older file) is left as it is, as long
            // as the tempo does not make the placement longer.
            let held =
                crate::clip::placement_ticks(old, t, p).is_some_and(|(_, e)| e > next && end <= e);
            if end <= next || held {
                continue;
            }
            let Some(project::ClipContent::Audio { media, .. }) =
                t.clips.get(&p.clip).map(|c| &c.content)
            else {
                continue;
            };
            let kept = crate::arrangement::frames_before(
                new,
                media.sample_rate,
                next - start,
                length.get() as i64,
            )
            .max(1) as u64;
            out.push((
                (*id).clone(),
                length,
                project::Frame::new(kept.min(length.get())),
            ));
        }
    }
    out
}

fn set_tempo(
    state: &mut State,
    bpm: f64,
    explicit: Option<&[crate::clip::PlacementFrames]>,
) -> Result<Out, CommandError> {
    let new = Tempo::new(bpm).ok_or_else(|| {
        invalid(
            "bpm",
            format!("a tempo is {} to {} BPM, not {bpm}", Tempo::MIN, Tempo::MAX),
        )
    })?;
    let point = state
        .project
        .tempo
        .first_mut()
        .ok_or_else(|| invalid("bpm", "the project has no tempo point".into()))?;
    let previous = point.bpm;
    let output = Output::SetTempo {
        previous: previous.bpm(),
    };
    if previous == new {
        return Ok(unchanged(output));
    }
    // (placement, length before, length after): the shortened ones, or the exact lengths
    // an undo gives back.
    let changes: Vec<(project::PlacementId, project::Frame, project::Frame)> = match explicit {
        Some(list) => {
            let mut seen = std::collections::HashSet::new();
            let mut out = Vec::new();
            for item in list {
                let current = state
                    .project
                    .tracks
                    .values()
                    .find_map(|t| {
                        let p = t.placements.get(&item.placement)?;
                        let project::ClipContent::Audio {
                            frames, looping, ..
                        } = &t.clips.get(&p.clip)?.content
                        else {
                            return None;
                        };
                        match p.span {
                            // The exact lengths stay inside the clip, as an undo's do (a clip
                            // with a loop plays on round it: its placement may be longer, #996).
                            project::Span::Frames { length, offset }
                                if looping.is_some()
                                    || offset.get().saturating_add(item.length.get())
                                        <= frames.get() =>
                            {
                                Some(length)
                            }
                            _ => None,
                        }
                    })
                    .filter(|_| seen.insert(&item.placement))
                    .ok_or_else(|| {
                        invalid(
                            "placements",
                            "an audio placement of the project, listed once, with a length inside its clip".into(),
                        )
                    })?;
                if item.length.get() == 0 {
                    return Err(invalid(
                        "placements",
                        "a placement plays at least one frame".into(),
                    ));
                }
                out.push((item.placement.clone(), current, item.length));
            }
            out
        }
        None => trimmed_audio(&state.project, previous, new),
    };
    let past = state.project.tracks.values().find_map(|t| {
        t.placements.iter().find_map(|(id, p)| {
            let mut q = p.clone();
            if let (Some((_, _, l)), project::Span::Frames { offset, .. }) =
                (changes.iter().find(|(c, _, _)| c == id), p.span)
            {
                q.span = project::Span::Frames { length: *l, offset };
            }
            let (_, end) = crate::clip::placement_ticks(new, t, &q)?;
            (matches!(q.span, project::Span::Frames { .. }) && end > MAX_TICK).then_some(id)
        })
    });
    if let Some(id) = past {
        return Err(invalid(
            "bpm",
            format!("audio placement {id} would end past {MAX_TICK} ticks at {bpm} BPM"),
        ));
    }
    for t in state.project.tracks.values_mut() {
        for (id, _, after) in &changes {
            if let Some(project::Span::Frames { length, .. }) =
                t.placements.get_mut(id).map(|p| &mut p.span)
            {
                *length = *after;
            }
        }
    }
    let point = state
        .project
        .tempo
        .first_mut()
        .ok_or_else(|| invalid("bpm", "the project has no tempo point".into()))?;
    point.bpm = new;
    let placements = (!changes.is_empty() && explicit.is_none()).then(|| {
        changes
            .iter()
            .map(|(id, before, _)| crate::clip::PlacementFrames {
                placement: id.clone(),
                length: *before,
            })
            .collect()
    });
    Ok(edited(
        output,
        Command::SetTempo {
            bpm: previous.bpm(),
            placements,
        },
        ProjectEvent::TempoChanged { bpm: new.bpm() },
    ))
}

fn set_time_signature(
    state: &mut State,
    numerator: u8,
    denominator: u8,
    restore: bool,
) -> Result<Out, CommandError> {
    let new = TimeSignature::new(numerator, denominator).ok_or_else(|| {
        invalid(
            "time_signature",
            format!(
                "a numerator is 1 to 32 and a denominator a power of two from 1 to 32, not {numerator}/{denominator}"
            ),
        )
    })?;
    let previous = state
        .project
        .meter
        .first()
        .ok_or_else(|| invalid("time_signature", "the project has no meter point".into()))?
        .signature;
    let output = Output::SetTimeSignature {
        previous_numerator: previous.numerator(),
        previous_denominator: previous.denominator(),
    };
    if previous == new {
        return Ok(unchanged(output));
    }
    // The changes stay at their ticks (#990): each must still start a bar.
    if !restore {
        let changes = state.project.signature_changes().to_vec();
        crate::signature_change::check_meter(&state.project, "numerator", new, &changes)?;
    }
    let off_bar = crate::signature_change::holds_off_bar(&state.project);
    if let Some(point) = state.project.meter.first_mut() {
        point.signature = new;
    }
    Ok(edited(
        output,
        Command::SetTimeSignature {
            numerator: previous.numerator(),
            denominator: previous.denominator(),
            restore: off_bar,
        },
        ProjectEvent::TimeSignatureChanged {
            numerator,
            denominator,
        },
    ))
}

fn set_launch_quantize(state: &mut State, new: Quantize) -> Result<Out, CommandError> {
    let t = &mut state.project.transport;
    let previous = t.launch_quantize;
    let output = Output::SetLaunchQuantize { previous };
    if previous == new {
        return Ok(unchanged(output));
    }
    t.launch_quantize = new;
    Ok(edited(
        output,
        Command::SetLaunchQuantize { quantize: previous },
        ProjectEvent::LaunchQuantizeChanged { quantize: new },
    ))
}

fn as_tick_loop(region: Option<LoopRegion>) -> Option<TickLoop> {
    region.map(|r| TickLoop {
        start: r.start(),
        end: r.end(),
    })
}

fn loop_changed(state: &State) -> ProjectEvent {
    let t = &state.project.transport;
    ProjectEvent::LoopChanged {
        region: as_tick_loop(t.loop_region),
        enabled: t.loop_enabled,
    }
}

fn set_loop(
    state: &mut State,
    new: Option<TickLoop>,
    enabled: Option<bool>,
) -> Result<Out, CommandError> {
    let region = match new {
        None => None,
        Some(l) => {
            if l.start.get() < 0 || l.end.get() > MAX_TICK {
                return Err(invalid(
                    "loop_region",
                    format!(
                        "a loop is within 0 to {MAX_TICK} ticks, not {} to {}",
                        l.start.get(),
                        l.end.get()
                    ),
                ));
            }
            Some(LoopRegion::new(l.start, l.end).ok_or_else(|| {
                invalid(
                    "loop_region",
                    format!(
                        "a loop needs start < end, not {} to {}",
                        l.start.get(),
                        l.end.get()
                    ),
                )
            })?)
        }
    };
    if region.is_none() && enabled == Some(true) {
        return Err(invalid(
            "enabled",
            "the loop cannot be on without a region".into(),
        ));
    }
    let t = &mut state.project.transport;
    let previous = as_tick_loop(t.loop_region);
    let output = Output::SetLoop { previous };
    // Clearing the region turns the loop off: a loop on without a region is invalid.
    let switch = if region.is_none() {
        Some(false)
    } else {
        enabled
    };
    let switched = switch.is_some_and(|on| on != t.loop_enabled);
    if t.loop_region == region && !switched {
        return Ok(unchanged(output));
    }
    let was_enabled = t.loop_enabled;
    t.loop_region = region;
    if let Some(on) = switch {
        t.loop_enabled = on;
    }
    Ok(edited(
        output,
        Command::SetLoop {
            loop_region: previous,
            enabled: switched.then_some(was_enabled),
        },
        loop_changed(state),
    ))
}

fn toggle_loop(state: &mut State) -> Result<Out, CommandError> {
    let t = &mut state.project.transport;
    if !t.loop_enabled && t.loop_region.is_none() {
        return Err(invalid(
            "loop_region",
            "no loop region is set: set one (transport.set_loop) before turning the loop on".into(),
        ));
    }
    t.loop_enabled = !t.loop_enabled;
    let enabled = t.loop_enabled;
    Ok(set(Output::ToggleLoop { enabled }, loop_changed(state)))
}

fn db_in_range(db: f64) -> bool {
    db.is_finite() && (MIN_GAIN_DB..=MAX_GAIN_DB).contains(&db)
}

fn from_db(db: f64) -> Option<f64> {
    (db != f64::NEG_INFINITY).then_some(db)
}

fn set_metronome(
    state: &mut State,
    enabled: Option<bool>,
    gain_db: Option<Option<f64>>,
    count_in_bars: Option<u8>,
) -> Result<Out, CommandError> {
    if enabled.is_none() && gain_db.is_none() && count_in_bars.is_none() {
        return Err(invalid(
            "enabled",
            "give at least one of enabled, gain_db or count_in_bars".into(),
        ));
    }
    // The document's level: `null` is silence (-inf).
    let gain_db = match gain_db {
        None => None,
        Some(None) => Some(f64::NEG_INFINITY),
        Some(Some(g)) if db_in_range(g) => Some(g),
        Some(Some(g)) => {
            return Err(invalid(
                "gain_db",
                format!(
                    "a metronome level is {MIN_GAIN_DB} to {MAX_GAIN_DB} dB, or null for silence, not {g}"
                ),
            ));
        }
    };
    if let Some(n) = count_in_bars
        && n > MAX_COUNT_IN_BARS
    {
        return Err(invalid(
            "count_in_bars",
            format!("a count-in is 0 to {MAX_COUNT_IN_BARS} bars, not {n}"),
        ));
    }
    let m = &mut state.project.transport.metronome;
    // An inverse must restore the level exactly, and a command writes only a level in
    // range or silence: a finite level outside it (a document edited by hand) is not
    // changed by command.
    let restorable = m.gain_db == f64::NEG_INFINITY || db_in_range(m.gain_db);
    if gain_db.is_some_and(|g| g != m.gain_db) && !restorable {
        return Err(invalid(
            "gain_db",
            format!(
                "the current level, {} dB, is outside {MIN_GAIN_DB} to {MAX_GAIN_DB} dB: a command could not undo the edit exactly",
                m.gain_db
            ),
        ));
    }
    let output = Output::SetMetronome {
        previous_enabled: m.enabled,
        previous_gain_db: from_db(m.gain_db),
        previous_count_in_bars: m.count_in_bars,
    };
    let mut changed = false;
    if let Some(e) = enabled
        && e != m.enabled
    {
        m.enabled = e;
        changed = true;
    }
    if let Some(g) = gain_db
        && g != m.gain_db
    {
        m.gain_db = g;
        changed = true;
    }
    if let Some(n) = count_in_bars
        && n != m.count_in_bars
    {
        m.count_in_bars = n;
        changed = true;
    }
    if !changed {
        return Ok(unchanged(output));
    }
    let event = ProjectEvent::MetronomeChanged {
        enabled: m.enabled,
        gain_db: from_db(m.gain_db),
        count_in_bars: m.count_in_bars,
    };
    Ok(set(output, event))
}

/// Distinguishes a missing field (`None`: leave as it is) from an explicit `null`
/// (`Some(None)`: silence).
fn present<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<f64>>, D::Error> {
    <Option<f64> as serde::Deserialize>::deserialize(d).map(Some)
}

/// The schema of the level to set: a number from [`MIN_GAIN_DB`] to
/// [`MAX_GAIN_DB`], or `null` for silence; the field itself is optional.
fn optional_gain(_: &mut schemars::SchemaGenerator) -> schemars::Schema {
    schemars::json_schema!({
        "type": ["number", "null"],
        "format": "double",
        "minimum": MIN_GAIN_DB,
        "maximum": MAX_GAIN_DB,
        "description": "The level in dB; `null` is silence; missing leaves it as it is."
    })
}

/// The schema of a previous level: a number, or `null` when it was silence.
fn nullable_number(_: &mut schemars::SchemaGenerator) -> schemars::Schema {
    schemars::json_schema!({
        "type": ["number", "null"],
        "format": "double",
        "description": "The level before the command, in dB; `null` was silence."
    })
}
