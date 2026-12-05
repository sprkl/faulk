//! The session state: what belongs to the screen or the machine, not to the music
//! (founder's decision 10 of 2026-10-14).

use crate::ids::TrackId;
use crate::model::Project;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// The session state. Written apart from the project, to `.faulk/session.json` (SV-1),
/// ignored by git, restored on reopening and never versioned: no field of [`Project`]
/// holds it, so changing it never changes the project's text. Commands change it like
/// the project; `live` commands change only it.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SessionState {
    /// The selected track: where live MIDI goes. `None` when no track is selected.
    pub selected_track: Option<TrackId>,
    /// The soloed tracks. Solo is session state; mute is in the project.
    pub solo: BTreeSet<TrackId>,
    /// The name of the chosen MIDI input port; `None` when none is chosen.
    pub midi_input: Option<String>,
    /// The armed tracks (RE-1): live input reaches them besides the selected track, and
    /// recording (RE-2) captures them. A session saved before arming existed has none.
    #[serde(default)]
    pub armed: BTreeSet<TrackId>,
    /// The tracks that monitor the live input through their chain (RE-1). Kept for the
    /// audio input; a MIDI track's instrument always sounds what is played.
    #[serde(default)]
    pub monitor: BTreeSet<TrackId>,
    /// The tracks folded to one line in the arrangement (#198): what a producer is not
    /// working on. The screen's, so never in the project nor the history. Not written when
    /// no track is folded, so that a build from before it reads the file; with one, that build
    /// takes the file for unreadable and uses the default session, as for every field added.
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub folded: BTreeSet<TrackId>,
    /// The owners whose automation lanes are open in the arrangement (#1114): what a producer
    /// is working on. The screen's, so never in the project nor the history. Not written when
    /// none is open, so that a build from before it reads the file; with one, that build takes
    /// the file for unreadable and uses the default session, as for every field added. Read
    /// leniently: a value that is not an owner (a later build's, a hand edit) is dropped, and the
    /// rest of the session stays. A folded track keeps its entry for its unfolding.
    #[serde(
        default,
        skip_serializing_if = "BTreeSet::is_empty",
        deserialize_with = "lenient_owners"
    )]
    pub lanes_open: BTreeSet<LaneOwner>,
    /// The owners whose lanes "fold all" closed the last time (#1114), which "reopen" opens
    /// again. Written and read like [`lanes_open`](Self::lanes_open), and never an owner that
    /// is open.
    #[serde(
        default,
        skip_serializing_if = "BTreeSet::is_empty",
        deserialize_with = "lenient_owners"
    )]
    pub lanes_closed: BTreeSet<LaneOwner>,
    /// The snapping of each view that draws in time (#194): the screen's, so never in the
    /// project nor the history. Not written at its default, so that a build from before it
    /// reads the file; with another value that build uses the default session, as for every
    /// field added. Read leniently: an unknown value (a later build's, a hand edit) is the
    /// default of its view, and the rest of the session stays.
    #[serde(
        default,
        skip_serializing_if = "SnapSettings::is_default",
        deserialize_with = "lenient_snap"
    )]
    pub snap: SnapSettings,
    /// The file name the export dialog last used for this project (#1078), without `.wav`:
    /// the dialog proposes it again. The screen's, so never in the project nor the history.
    /// Not written when there is none, so that a build from before it reads the file; with a
    /// name, that build uses the default session, as for every field added. Read leniently:
    /// a value that is not a valid name (a later build's, a hand edit) is no name, and the
    /// rest of the session stays.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "lenient_export_name"
    )]
    pub export_name: Option<String>,
    /// The name the export dialog used before [`export_name`](Self::export_name) (#1083): the
    /// dialog offers both, so that alternating two exports (the whole song, then without the
    /// lead) does not mean typing a name each time. Always another name than `export_name`,
    /// and none when `export_name` is none. Written and read like `export_name`.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "lenient_export_name"
    )]
    pub export_name_before: Option<String>,
    /// The name the export dialog last used for a range of bars (#1083), kept apart from the song's
    /// so that a try-out is never proposed as the song's name, and is not typed again. Written and
    /// read like `export_name`.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "lenient_export_name"
    )]
    pub export_bars_name: Option<String>,
    /// The range the export dialog last used (#1083): it opens on it again. The screen's, so
    /// never in the project nor the history. Not written when there is none; read leniently:
    /// a value that is not a valid range is none, and the rest of the session stays.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "lenient_export_range"
    )]
    pub export_range: Option<ExportRange>,
    /// The settings of MIDI recording (RE-2): they belong to the machine (its latency), not
    /// to the music. A session saved before recording existed has the defaults.
    #[serde(default)]
    pub record: RecordSettings,
}

/// Whose automation lanes the arrangement shows: a track's, or the master's.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LaneOwner {
    /// The master bus.
    Master,
    /// A track.
    Track(TrackId),
}

/// The lane owners read from a session file: each value that is not an owner is dropped.
fn lenient_owners<'de, D: serde::Deserializer<'de>>(d: D) -> Result<BTreeSet<LaneOwner>, D::Error> {
    let value = serde_json::Value::deserialize(d)?;
    let Some(list) = value.as_array() else {
        return Ok(BTreeSet::new());
    };
    Ok(list
        .iter()
        .filter_map(|v| LaneOwner::deserialize(v).ok())
        .collect())
}

/// How a gesture on a timeline snaps, in the arrangement or the piano roll.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum SnapSetting {
    /// No snapping.
    Off,
    /// The finest line the ruler shows at this zoom: finer as the view zooms in.
    #[default]
    Auto,
    /// A bar of the time signature in force, like the settings below.
    Bar,
    HalfBar,
    Beat,
    HalfBeat,
    QuarterBeat,
    /// A quarter note in three (the piano roll only).
    EighthTriplet,
    /// A quarter note in six (the piano roll only).
    SixteenthTriplet,
}

impl SnapSetting {
    /// Whether the setting is one of the piano roll's triplets, which the arrangement has not.
    pub fn is_triplet(self) -> bool {
        matches!(
            self,
            SnapSetting::EighthTriplet | SnapSetting::SixteenthTriplet
        )
    }
}

/// The snapping of the two views that draw in time, each its own.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SnapSettings {
    /// The arrangement's: clips, automation points, markers, the loop. Never a triplet.
    #[serde(default)]
    pub arrangement: SnapSetting,
    /// The piano roll's: notes and the clip's loop.
    #[serde(default)]
    pub piano_roll: SnapSetting,
}

impl SnapSettings {
    /// Nothing to write: both views are at their default.
    pub fn is_default(&self) -> bool {
        *self == SnapSettings::default()
    }
}

/// The snapping read from a session file: each value that does not read is its default.
fn lenient_snap<'de, D: serde::Deserializer<'de>>(d: D) -> Result<SnapSettings, D::Error> {
    let value = serde_json::Value::deserialize(d)?;
    let one = |key: &str| {
        value
            .get(key)
            .and_then(|v| SnapSetting::deserialize(v).ok())
            .unwrap_or_default()
    };
    let arrangement = one("arrangement");
    Ok(SnapSettings {
        arrangement: if arrangement.is_triplet() {
            SnapSetting::default()
        } else {
            arrangement
        },
        piano_roll: one("piano_roll"),
    })
}

/// The longest remembered export file name, in characters.
pub const MAX_EXPORT_NAME_CHARS: usize = 100;

/// Whether `name` can be the remembered export file name: not empty, no longer than
/// [`MAX_EXPORT_NAME_CHARS`], no control character (the page cleans what else a file system
/// refuses before it asks).
pub fn is_export_name(name: &str) -> bool {
    !name.is_empty()
        && name.chars().count() <= MAX_EXPORT_NAME_CHARS
        && !name.chars().any(char::is_control)
}

/// The export name read from a session file: one that does not read, or is not a name, is none.
fn lenient_export_name<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    let value = serde_json::Value::deserialize(d)?;
    Ok(value
        .as_str()
        .filter(|name| is_export_name(name))
        .map(str::to_owned))
}

/// Which part of the song an export covers (the session's copy of `project.export_audio`'s region).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ExportRangeKind {
    /// The whole arrangement.
    Song,
    /// The loop region.
    Loop,
    /// Some bars, `from_bar` to `to_bar`.
    Bars,
}

/// The range the export dialog last used (#1083).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ExportRange {
    pub region: ExportRangeKind,
    /// First bar of the `bars` range, from 1; absent for the other ranges.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_bar: Option<u32>,
    /// Last bar of the `bars` range, included, not before `from_bar`; absent for the other ranges.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to_bar: Option<u32>,
}

impl ExportRange {
    /// Whether the range is well formed: `bars` has both bars (from 1, in order), the others none.
    pub fn is_valid(&self) -> bool {
        match (self.region, self.from_bar, self.to_bar) {
            (ExportRangeKind::Bars, Some(from), Some(to)) => from >= 1 && to >= from,
            (ExportRangeKind::Bars, ..) => false,
            (_, from, to) => from.is_none() && to.is_none(),
        }
    }
}

/// The export range read from a session file: one that does not read, or is not valid, is none.
fn lenient_export_range<'de, D: serde::Deserializer<'de>>(
    d: D,
) -> Result<Option<ExportRange>, D::Error> {
    let value = serde_json::Value::deserialize(d)?;
    Ok(serde_json::from_value::<ExportRange>(value)
        .ok()
        .filter(ExportRange::is_valid))
}

/// The settings of MIDI recording, in the session.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RecordSettings {
    /// A manual latency offset, in milliseconds, -500 to 500: every recorded note is moved
    /// this much earlier, on top of the output latency the host estimates (a negative
    /// value moves them later). For an audio interface whose driver reports its latency
    /// wrong.
    #[serde(default)]
    pub offset_ms: i32,
    /// Replace mode (#500): a take removes the notes the clip already holds in the range
    /// it recorded, instead of adding to them (overdub, the default).
    #[serde(default)]
    pub replace: bool,
    /// The grid the notes of a take are quantized to when the take is written (#500);
    /// [`InputGrid::None`] (the default) keeps them as played.
    #[serde(default)]
    pub quantize_on_input: InputGrid,
    /// How far the quantization moves a note toward the grid, 0 to 100 percent.
    #[serde(default = "full_strength")]
    pub quantize_strength: u8,
}

fn full_strength() -> u8 {
    100
}

impl Default for RecordSettings {
    fn default() -> Self {
        RecordSettings {
            offset_ms: 0,
            replace: false,
            quantize_on_input: InputGrid::None,
            quantize_strength: full_strength(),
        }
    }
}

/// The grids a take can be quantized to on input: the ones of the piano roll's quantize
/// field (`clip.notes.quantize`), plus none.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum InputGrid {
    /// The notes stay as played.
    #[default]
    None,
    Quarter,
    Eighth,
    Sixteenth,
    ThirtySecond,
    EighthTriplet,
    SixteenthTriplet,
}

impl InputGrid {
    /// The grid step in ticks; `None` for [`InputGrid::None`].
    pub fn ticks(self) -> Option<i64> {
        let ppq = crate::PPQ;
        match self {
            InputGrid::None => None,
            InputGrid::Quarter => Some(ppq),
            InputGrid::Eighth => Some(ppq / 2),
            InputGrid::Sixteenth => Some(ppq / 4),
            InputGrid::ThirtySecond => Some(ppq / 8),
            InputGrid::EighthTriplet => Some(ppq / 3),
            InputGrid::SixteenthTriplet => Some(ppq / 6),
        }
    }
}

impl SessionState {
    /// Drops the references to tracks the project no longer has (a session restored
    /// against a project edited elsewhere, or a track deleted). Returns whether anything
    /// was dropped.
    pub fn forget_missing_tracks(&mut self, project: &Project) -> bool {
        let held = |s: &Self| {
            s.solo.len()
                + s.armed.len()
                + s.monitor.len()
                + s.folded.len()
                + s.lanes_open.len()
                + s.lanes_closed.len()
        };
        let before = held(self);
        self.solo.retain(|t| project.tracks.contains_key(t));
        self.armed.retain(|t| project.tracks.contains_key(t));
        self.monitor.retain(|t| project.tracks.contains_key(t));
        self.folded.retain(|t| project.tracks.contains_key(t));
        let known = |o: &LaneOwner| match o {
            LaneOwner::Master => true,
            LaneOwner::Track(t) => project.tracks.contains_key(t),
        };
        self.lanes_open.retain(known);
        self.lanes_closed.retain(known);
        let mut changed = held(self) != before;
        if self
            .selected_track
            .as_ref()
            .is_some_and(|t| !project.tracks.contains_key(t))
        {
            self.selected_track = None;
            changed = true;
        }
        changed
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_session_saved_before_the_replace_and_quantize_settings_loads_with_their_defaults() {
        let old: RecordSettings = serde_json::from_str(r#"{"offset_ms": -12}"#).unwrap();
        assert_eq!(
            old,
            RecordSettings {
                offset_ms: -12,
                ..RecordSettings::default()
            }
        );
        assert!(!old.replace);
        assert_eq!(old.quantize_on_input, InputGrid::None);
        assert_eq!(old.quantize_strength, 100);
        let none: RecordSettings = serde_json::from_str("{}").unwrap();
        assert_eq!(none, RecordSettings::default());
    }
}
