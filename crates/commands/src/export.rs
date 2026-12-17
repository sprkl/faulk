//! What `project.export_audio` renders (issue #297): the range of the project, the format
//! of the file, and the engine stream of the offline render.
//!
//! The render itself is `engine::offline`: the same engine that plays the project, fed with
//! the same snapshot, run faster than real time. This module turns a project and the
//! command's choices into its inputs, once, for every host (the page through
//! `crates/project-wasm`, the helper, the tests).
//!
//! - **What is rendered.** By default the song: bar 1 to the end of the last placement of
//!   the arrangement, then the tail (effects ringing out) up to [`engine::offline::MAX_TAIL_SECS`].
//!   With [`ExportRegion::Loop`], the loop region once. The loop being on or off does not
//!   matter: the region is what the user marked, and a render is never looped.
//! - **What is not played.** The metronome (a click is not the song) and the loop. The
//!   session is kept: a solo left on is heard, as it is when playing.
//! - **Audio clips** (#647): the render's engine reads their files through its disk planner,
//!   and the host serves its reads from the project's folder (the page's export Worker, in
//!   both modes): `engine::offline` renders a block only once the reads it needs are served,
//!   so the file is what playback gives. A file that cannot be read leaves its clips silent;
//!   the render reports its media (`Offline::missing`).
//! - **A range of bars starts two bars early** (#1218): with [`ExportRegion::Bars`] the
//!   transport plays from [`LEAD_IN_BARS`] bars before the range (from bar 1 at the earliest),
//!   and the engine drops those bars ([`ExportPlan::lead_in_frames`], `engine::offline` >
//!   Lead-in): what sounds into the range (a note held from before it, an echo's repeats, a
//!   compressor's state, a sidechain's) is in the file and in the measure as it is in the song.
//!   A note still sounding where the lead-in starts is started there (the engine's note chase).
//!   The song starts at bar 1 and the loop region at its start, as when it is played: no
//!   lead-in.
//! - **The start.** The setup holds no `Play`: [`ExportJob::start`] goes in after the
//!   engine's pre-roll (`engine::offline::PREROLL_SECONDS`, longer with a device that has a
//!   latency), once the fade in of the new tracks and devices is over, so the first frame is
//!   heard as when playing. The device latency the engine compensates is dropped from the
//!   start of the file (#755, `engine::offline` > Device latency): the file starts on the
//!   song's first frame.

use engine::msg::{ControlMsg, MsgError};
use engine::offline::{self, MAX_BODY_SECS, SampleFormat};

const _: () = assert!(MAX_BODY_SECS as u64 == MAX_EXPORT_SECS);
use project::{ClipContent, Project, SampleRate, SessionState, Span, Tick, TrackId};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::contract::CommandError;
use crate::engine_msgs::{EngineStream, snapshot};

/// The sample rates a file can have.
pub const SAMPLE_RATES: [u32; 3] = [44_100, 48_000, 96_000];
/// The default sample rate.
pub const DEFAULT_SAMPLE_RATE: u32 = 48_000;
/// The epoch of the render's engine: a fresh engine takes any newer than 0.
const EPOCH: u16 = 1;

/// Which part of the project is rendered.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ExportRegion {
    /// From the start to the end of the last placement of the arrangement, then the tail.
    #[default]
    Song,
    /// The loop region, once, then the tail.
    Loop,
    /// From the start of bar `from_bar` to the end of bar `to_bar` (both counted from 1, the
    /// second included), then the tail.
    Bars,
}

/// The longest export, in seconds of content (the tail comes on top).
pub const MAX_EXPORT_SECS: u64 = 1800;
/// Bars a render of a range of bars plays before the range, and drops (module doc).
pub const LEAD_IN_BARS: i64 = 2;

/// How the samples are written.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ExportBitDepth {
    /// 16-bit integers.
    Pcm16,
    /// 24-bit integers.
    #[default]
    Pcm24,
    /// 32-bit floats. The output protection (#402) holds every format, floats included, under
    /// −0.3 dBFS, so no format clips; the choice is only size and precision, not headroom.
    Float32,
}

impl ExportBitDepth {
    /// The engine's format.
    pub fn format(self) -> SampleFormat {
        match self {
            ExportBitDepth::Pcm16 => SampleFormat::Pcm16,
            ExportBitDepth::Pcm24 => SampleFormat::Pcm24,
            ExportBitDepth::Float32 => SampleFormat::Float32,
        }
    }
}

/// The choices of `project.export_audio`, with their defaults filled in.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ExportSettings {
    pub region: ExportRegion,
    pub bit_depth: ExportBitDepth,
    pub sample_rate: u32,
    /// First bar of `ExportRegion::Bars`, from 1.
    #[serde(default)]
    pub from_bar: Option<u32>,
    /// Last bar of `ExportRegion::Bars`, included.
    #[serde(default)]
    pub to_bar: Option<u32>,
}

impl Default for ExportSettings {
    fn default() -> Self {
        Self {
            region: ExportRegion::default(),
            bit_depth: ExportBitDepth::default(),
            sample_rate: DEFAULT_SAMPLE_RATE,
            from_bar: None,
            to_bar: None,
        }
    }
}

impl ExportSettings {
    /// The settings of a command's optional fields; a sample rate that a file cannot have,
    /// bars without the `bars` region (or the region without them), or bars out of order are
    /// refused.
    pub fn of(
        region: Option<ExportRegion>,
        bit_depth: Option<ExportBitDepth>,
        sample_rate: Option<u32>,
        from_bar: Option<u32>,
        to_bar: Option<u32>,
    ) -> Result<Self, CommandError> {
        let invalid = |field: &str, message: &str| CommandError::Invalid {
            field: field.into(),
            message: message.into(),
        };
        let region = region.unwrap_or_default();
        match (region, from_bar, to_bar) {
            (ExportRegion::Bars, Some(from), Some(to)) => {
                if from < 1 {
                    return Err(invalid("from_bar", "bars are counted from 1"));
                }
                if to < from {
                    return Err(invalid("to_bar", "the last bar comes after the first one"));
                }
            }
            (ExportRegion::Bars, ..) => {
                return Err(invalid(
                    "from_bar",
                    "the bars region needs from_bar and to_bar",
                ));
            }
            (_, None, None) => {}
            _ => {
                return Err(invalid(
                    "region",
                    "from_bar and to_bar go with the bars region only",
                ));
            }
        }
        let sample_rate = sample_rate.unwrap_or(DEFAULT_SAMPLE_RATE);
        if !SAMPLE_RATES.contains(&sample_rate) {
            return Err(CommandError::Invalid {
                field: "sample_rate".into(),
                message: format!("a sample rate is one of {SAMPLE_RATES:?}, not {sample_rate}"),
            });
        }
        Ok(Self {
            region,
            bit_depth: bit_depth.unwrap_or_default(),
            sample_rate,
            from_bar,
            to_bar,
        })
    }
}

/// What a render covers, before its tail.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ExportPlan {
    pub settings: ExportSettings,
    /// Where the content starts, in ticks.
    pub start_tick: Tick,
    /// Where the content ends, in ticks; the tail follows.
    pub end_tick: Tick,
    /// Where the transport starts: [`LEAD_IN_BARS`] bars before a range of bars (bar 1 at the
    /// earliest), `start_tick` otherwise (module doc).
    pub lead_in_tick: Tick,
    /// Frames from `lead_in_tick` to `start_tick` at the sample rate (the sample that holds
    /// `start_tick`, where the engine places its events): rendered, neither written nor
    /// measured.
    pub lead_in_frames: u64,
    /// Frames of the content, at the sample rate.
    pub body_frames: u64,
    /// Seconds of the content.
    pub duration_secs: f64,
}

/// The last tick any placement of the arrangement reaches (0 when it is empty).
pub fn arrangement_end(project: &Project) -> Tick {
    let tempo = project.tempo();
    let mut end = 0i64;
    for track in project.tracks.values() {
        for placement in track.placements.values() {
            let length = match placement.span {
                Span::Ticks { length, .. } => length.0,
                Span::Frames { length, .. } => {
                    // An audio placement has its length in source frames: at the project's
                    // tempo it covers this many ticks.
                    let rate = match track.clips.get(&placement.clip).map(|c| &c.content) {
                        Some(ClipContent::Audio { media, .. }) => media.sample_rate,
                        _ => SampleRate::HZ_48000,
                    };
                    let seconds = length.0 as f64 / f64::from(rate.hz());
                    tempo.seconds_to_tick(seconds).0
                }
            };
            end = end.max(placement.start.0.saturating_add(length));
        }
    }
    Tick(end)
}

/// What `settings` renders of the project, or why nothing can be.
pub fn plan(project: &Project, settings: ExportSettings) -> Result<ExportPlan, CommandError> {
    plan_to("export", project, settings)
}

/// [`plan`], its refusals saying what the range was to be used for (`export`, `measure`).
fn plan_to(
    verb: &str,
    project: &Project,
    settings: ExportSettings,
) -> Result<ExportPlan, CommandError> {
    let mut lead_in = None;
    let (start, end) = match settings.region {
        ExportRegion::Song => (Tick(0), arrangement_end(project)),
        ExportRegion::Bars => {
            // Bars of the signatures in force (#990).
            let meter = project.meter_map();
            let (from, to) = (
                i64::from(settings.from_bar.unwrap_or(1)),
                i64::from(settings.to_bar.unwrap_or(1)),
            );
            let (Some(start), Some(end)) = (
                meter.bar_start(from - 1).map(|t| t.0),
                meter.bar_start(to).map(|t| t.0),
            ) else {
                return Err(CommandError::Invalid {
                    field: "to_bar".into(),
                    message: "that bar is beyond the end of time".into(),
                });
            };
            let ends = arrangement_end(project).0;
            if start >= ends {
                // The bar the arrangement's last tick is in.
                let bars = meter.bar_position(Tick(ends - 1)).bar + 1;
                return Err(CommandError::Invalid {
                    field: "from_bar".into(),
                    message: if ends == 0 {
                        format!("the arrangement is empty: there is nothing to {verb}")
                    } else {
                        format!(
                            "the arrangement ends in bar {bars}: there is nothing to {verb} from bar {from}"
                        )
                    },
                });
            }
            lead_in = meter.bar_start((from - 1 - LEAD_IN_BARS).max(0));
            (Tick(start), Tick(end))
        }
        ExportRegion::Loop => {
            let Some(region) = project.transport.loop_region else {
                return Err(CommandError::Invalid {
                    field: "region".into(),
                    message: "there is no loop region to export: set one, or export the song"
                        .into(),
                });
            };
            (region.start(), region.end())
        }
    };
    if end.0 <= start.0 {
        return Err(CommandError::Invalid {
            field: "region".into(),
            message: format!("the arrangement is empty: there is nothing to {verb}"),
        });
    }
    let tempo = project.tempo();
    let rate = SampleRate::new(settings.sample_rate).unwrap_or(SampleRate::HZ_48000);
    let frames = (tempo.tick_to_sample(end, rate) - tempo.tick_to_sample(start, rate)).ceil();
    let lead_in_tick = lead_in.unwrap_or(start).min(start);
    let lead_in_frames =
        (tempo.tick_to_sample(start, rate) - tempo.tick_to_sample(lead_in_tick, rate)).floor();
    let duration_secs = frames / f64::from(rate.hz());
    if duration_secs > MAX_BODY_SECS {
        // The project is as it was: only this request is too long.
        return Err(CommandError::Limit {
            entity: "export seconds".into(),
            max: MAX_EXPORT_SECS,
        });
    }
    Ok(ExportPlan {
        settings,
        start_tick: start,
        end_tick: end,
        lead_in_tick,
        lead_in_frames: lead_in_frames.max(0.0) as u64,
        body_frames: frames as u64,
        duration_secs,
    })
}

/// The tracks of the project by the engine slot a render gives them ([`ExportJob::tracks`]).
pub fn track_slots(project: &Project, session: &SessionState) -> Vec<TrackId> {
    let (_, slots) = snapshot(project, session);
    slots.tracks.iter().map(|(_, id)| id.clone()).collect()
}

/// What `project.analyze_render` measures: the song, or bars `from_bar` to `to_bar` (both
/// or neither), at the default sample rate. Refused like an export, and when the range lasts
/// more than [`crate::levels::MAX_ANALYZE_SECS`].
pub fn analysis_settings(
    from_bar: Option<u32>,
    to_bar: Option<u32>,
) -> Result<ExportSettings, CommandError> {
    let region = (from_bar.is_some() || to_bar.is_some()).then_some(ExportRegion::Bars);
    ExportSettings::of(region, None, None, from_bar, to_bar)
}

/// The plan of an analysis ([`analysis_settings`]), or why nothing can be measured.
pub fn analysis_plan(
    project: &Project,
    from_bar: Option<u32>,
    to_bar: Option<u32>,
) -> Result<ExportPlan, CommandError> {
    let plan = plan(project, analysis_settings(from_bar, to_bar)?)?;
    if plan.duration_secs > crate::levels::MAX_ANALYZE_SECS as f64 {
        return Err(CommandError::Limit {
            entity: "analyze seconds".into(),
            max: crate::levels::MAX_ANALYZE_SECS,
        });
    }
    Ok(plan)
}

/// What `project.measure_audio` (#1005) renders: bars `from_bar` to `to_bar` at the default
/// sample rate, and the tracks of `without` to mute in its second render, each once and in
/// display order. Refused like an export of those bars (a range out of order, starting at or
/// after the end of the arrangement, an empty arrangement), when a track of `without` does not
/// exist, and when the content the call renders, both renders together, lasts more than
/// [`crate::levels::MAX_ANALYZE_SECS`] (so the range is bounded by half of it with `without`).
pub fn measure_plan(
    project: &Project,
    from_bar: u32,
    to_bar: u32,
    without: &[TrackId],
) -> Result<(ExportPlan, Vec<TrackId>), CommandError> {
    let settings = ExportSettings::of(
        Some(ExportRegion::Bars),
        None,
        None,
        Some(from_bar),
        Some(to_bar),
    )?;
    for track in without {
        if !project.tracks.contains_key(track) {
            return Err(CommandError::NotFound {
                entity: "track".into(),
                id: track.to_string(),
            });
        }
    }
    let muted = muted_tracks(project, without);
    let renders = if muted.is_empty() { 1 } else { 2 };
    let max = crate::levels::MAX_ANALYZE_SECS / renders;
    let limit = || CommandError::Limit {
        entity: "analyze seconds".into(),
        max,
    };
    let plan = plan_to("measure", project, settings).map_err(|error| match error {
        // Past the export's own bound, the measure's is past too: one refusal, the measure's.
        CommandError::Limit { .. } => limit(),
        other => other,
    })?;
    if plan.duration_secs > max as f64 {
        return Err(limit());
    }
    Ok((plan, muted))
}

/// The tracks of the project that `without` names, each once, in display order: what
/// `project.measure_audio` mutes (a name the project does not hold is left out).
pub fn muted_tracks(project: &Project, without: &[TrackId]) -> Vec<TrackId> {
    project
        .tracks_in_order()
        .into_iter()
        .map(|(id, _)| id)
        .filter(|id| without.contains(id))
        .cloned()
        .collect()
}

/// A render ready to run: its plan and the three streams `engine::offline::Offline` takes,
/// encoded one after the other in the same stream: `setup`, `start`, `stop`.
#[derive(Clone, Debug, PartialEq)]
pub struct ExportJob {
    pub plan: ExportPlan,
    /// The tracks by the engine slot the render gives them (display order): what the levels
    /// the render measures are of ([`track_slots`]).
    pub tracks: Vec<TrackId>,
    /// A `Reset` and the snapshot of the project (no metronome, no loop).
    pub setup: Vec<u8>,
    /// The `Play` from the start of the lead-in (the range's start when it has none), sent
    /// after the pre-roll (`Offline::set_start`).
    pub start: Vec<u8>,
    /// The `Stop` sent when the content has been rendered (`Offline::set_stop`).
    pub stop: Vec<u8>,
}

/// The project's render: see the module doc.
pub fn job(
    project: &Project,
    session: &SessionState,
    settings: ExportSettings,
) -> Result<ExportJob, ExportError> {
    job_muting(project, session, settings, &[])
}

/// [`job`] with the tracks of `muted` muted in the render (the second render of
/// `project.measure_audio`, #1005): the mute is set on the render's own copy of the project,
/// so neither the project nor the session changes. A track of `muted` the project does not
/// hold is ignored ([`measure_plan`] refuses it first).
pub fn job_muting(
    project: &Project,
    session: &SessionState,
    settings: ExportSettings,
    muted: &[TrackId],
) -> Result<ExportJob, ExportError> {
    let plan = plan(project, settings).map_err(ExportError::Refused)?;
    let mut project = project.clone();
    project.transport.metronome.enabled = false;
    project.transport.loop_enabled = false;
    for id in muted {
        if let Some(track) = project.tracks.get_mut(id) {
            track.mixer.mute = true;
        }
    }
    let (snapshot, slots) = snapshot(&project, session);
    let tracks = slots.tracks.iter().map(|(_, id)| id.clone()).collect();
    let mut msgs = Vec::with_capacity(snapshot.len() + 1);
    msgs.push(ControlMsg::Reset { epoch: EPOCH });
    msgs.extend(snapshot);
    let mut stream = EngineStream::new(EPOCH);
    let setup = stream.encode(&msgs).map_err(ExportError::Stream)?;
    let start = stream
        .encode(&[ControlMsg::Play {
            from: plan.lead_in_tick,
        }])
        .map_err(ExportError::Stream)?;
    let stop = stream
        .encode(&[ControlMsg::Stop])
        .map_err(ExportError::Stream)?;
    Ok(ExportJob {
        plan,
        tracks,
        setup,
        start,
        stop,
    })
}

/// Why no render could be prepared.
#[derive(Clone, Debug, PartialEq)]
pub enum ExportError {
    Refused(CommandError),
    /// The project's messages did not encode.
    Stream(MsgError),
}

/// The engine's offline plan of a project's job.
pub fn offline_plan(plan: &ExportPlan) -> offline::Plan {
    offline::Plan {
        body_frames: plan.body_frames,
        lead_in_frames: plan.lead_in_frames,
        format: plan.settings.bit_depth.format(),
    }
}
