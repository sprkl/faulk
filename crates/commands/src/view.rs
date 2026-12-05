//! `view.*`: the part of the view state that is a command.
//!
//! Decision (CT-4): zoom, scroll and the displayed view are not commands; the page keeps
//! them in the session file itself, since they change no model and an agent gains
//! nothing from them. The selected track is a command, `live`, because it decides where
//! live MIDI goes and an agent must be able to set it and read it. Folding a track (#198) is
//! one too: it is kept in the session file, and an agent can tidy the arrangement like the
//! user (`track.list` reads it back). The snapping (#194) is one for the same reason: it
//! is kept in the session file and `project.get` reads it back. The theme (#687) is a
//! command so that an agent can set it like the user: it is the user's preference, kept by
//! the browser for every project, so the page answers it and this crate only declares it.

use crate::contract::{CommandError, Context, Outcome, ProjectEvent, State, Undo};
use crate::macros::domain;
use project::{SnapSetting, TrackId};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The theme of the interface the user chose.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Theme {
    /// Follows the system's light or dark setting, also when it changes during the session.
    System,
    /// The dark theme, the default.
    Dark,
    /// The light theme.
    Light,
}

/// A view that snaps what is drawn or moved in it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SnapView {
    /// Clips, automation points, section markers and the loop.
    Arrangement,
    /// Notes and the clip's loop.
    PianoRoll,
}

domain! {
    domain = "view", schema = ("ViewCommand", "ViewOutput");

    /// Select a track, where live MIDI and the keyboard go; `null` deselects. Session
    /// state: not undoable, not saved with the project. Refused with `not_found` when the
    /// track does not exist.
    "view.select_track" (kind = "live", undo = "none", destructive = false)
    SelectTrack {
        /// Required: `null` deselects, a missing field is an error.
        #[serde(deserialize_with = "Option::deserialize")]
        #[schemars(required, transform = crate::contract::allow_null)]
        track: Option<TrackId>
    } => {
        /// The track selected before the command.
        previous: Option<TrackId>,
    };

    /// Fold a track to one line in the arrangement (name, colour, mute, solo), its automation
    /// lanes out of sight, or unfold it, which gives back its height and the lanes as they
    /// were shown; `track: null` is every track. Session state: not undoable, not in the
    /// history, not saved with the project but found again on reopening; it changes nothing
    /// to the sound nor to the track's height (`track.set_height`). The output lists the
    /// tracks whose state changed (none when they already were so); `track.list`
    /// says which are folded. Refused with `not_found` for a track that does not exist
    /// (deleting a track clears its fold).
    "view.fold_track" (kind = "live", undo = "none", destructive = false)
    FoldTrack {
        /// Required: `null` is every track, a missing field is an error.
        #[serde(deserialize_with = "Option::deserialize")]
        #[schemars(required, transform = crate::contract::allow_null)]
        track: Option<TrackId>,
        /// Folded, or unfolded.
        folded: bool,
    } => {
        /// The tracks folded or unfolded by the command, in track order.
        changed: Vec<TrackId>,
    };

    /// Set the file name the export dialog proposes for this project (without `.wav`), or
    /// clear it with `null`. Without `bars` (or with `bars: false`) it is the name of the song
    /// or the loop: the name it replaces is kept as the dialog's second choice, and `null`
    /// clears both, so the dialog proposes the project's name. With `bars: true` it is the name
    /// of a range of bars (a try-out), kept apart from the song's, with no second choice:
    /// `null` clears only that name, and the dialog then proposes the song's name followed by
    /// the bars (for example `Song-5-8`); the song's names are left as they are. The page sets
    /// them when an export has written its file; a bars export keeps its name only when the user
    /// chose it, not the one the dialog made from the song's name and the bars. It is not the
    /// name of any file: it renders nothing and writes nothing. At most 100 characters, none a
    /// control character, else refused with `invalid`.
    /// Session state: not undoable, not in the history, not saved with the project but found
    /// again on reopening. Works before audio starts, once the page has a project.
    "view.set_export_name" (kind = "live", undo = "none", destructive = false)
    SetExportName {
        /// Required: `null` clears it, a missing field is an error.
        #[serde(deserialize_with = "Option::deserialize")]
        #[schemars(required, transform = crate::contract::allow_null)]
        name: Option<String>,
        /// `true`: the name of a range of bars (a try-out), kept apart from the song's and
        /// without a second name; absent or `false`: the name of the song or the loop, which
        /// keeps the name it replaces as the dialog's second choice.
        #[serde(default)]
        bars: bool,
    } => {
        /// The remembered name before the command.
        previous: Option<String>,
    };

    /// Set the range the export dialog opens on (#1083): the whole song, the loop, or some
    /// bars (`from_bar` to `to_bar`, counted from 1, the last one included and not before the
    /// first; `bars` needs both, the other ranges take none), or clear it with `null` (the dialog
    /// then opens on the song). The page sets it when an export has written its file. It renders
    /// nothing and writes nothing. A range that is not well formed is refused with `invalid`.
    /// Session state: not undoable, not in the history, not saved with the project but found
    /// again on reopening. Works before audio starts, once the page has a project.
    "view.set_export_range" (kind = "live", undo = "none", destructive = false)
    SetExportRange {
        /// Required: `null` clears it, a missing field is an error.
        #[serde(deserialize_with = "Option::deserialize")]
        #[schemars(required, transform = crate::contract::allow_null)]
        range: Option<project::ExportRange>,
    } => {
        /// The remembered range before the command.
        previous: Option<project::ExportRange>,
    };

    /// Set how the user's gestures snap in the arrangement or in the piano roll (each has its
    /// own): `off`, `auto` (the default: the finest line of the ruler, finer as the view zooms
    /// in), or a fixed division of the time signature in force (`bar`, `half-bar`, `beat`,
    /// `half-beat`, `quarter-beat`); the piano roll also has `eighth-triplet` and
    /// `sixteenth-triplet`, refused with `invalid` in the arrangement. It moves nothing and
    /// rounds no position a command gives: it is the grid of the pointer and of the keys.
    /// Session state: not undoable, not in the history, not saved with the project but found
    /// again on reopening; `project.get` reads it. Works before audio starts,
    /// once the page has a project.
    "view.set_snap" (kind = "live", undo = "none", destructive = false)
    SetSnap {
        view: SnapView,
        snap: SnapSetting
    } => {
        /// The view's setting before the command.
        previous: SnapSetting,
    };

    /// Set the theme of the interface: `dark` (the default), `light`, or `system`, which
    /// follows the system's light or dark setting, also when it changes later. The user's
    /// preference, kept by the browser for every project: it changes nothing in the
    /// project or its session, is not undoable and works before audio starts.
    "view.set_theme" (kind = "live", undo = "none", destructive = false)
    SetTheme {
        theme: Theme
    } => {};
}

/// Applies a command of this domain.
pub fn apply(
    command: &Command,
    state: &mut State,
    _ctx: &mut Context,
) -> Result<Outcome<Command, Output>, CommandError> {
    match command {
        Command::SelectTrack { track } => {
            if let Some(id) = track
                && !state.project.tracks.contains_key(id)
            {
                return Err(CommandError::NotFound {
                    entity: "track".into(),
                    id: id.to_string(),
                });
            }
            let previous = std::mem::replace(&mut state.session.selected_track, track.clone());
            Ok(Outcome {
                output: Output::SelectTrack { previous },
                undo: Undo::None,
                events: vec![ProjectEvent::TrackSelected {
                    track: track.clone(),
                }],
                control: vec![],
            })
        }
        Command::FoldTrack { track, folded } => fold_track(state, track.as_ref(), *folded),
        Command::SetSnap { view, snap } => set_snap(state, *view, *snap),
        Command::SetExportName { name, bars } => set_export_name(state, name.as_deref(), *bars),
        Command::SetExportRange { range } => set_export_range(state, *range),
        // The page applies it (the browser keeps the choice); the project and its session stay.
        Command::SetTheme { .. } => Ok(Outcome {
            output: Output::SetTheme {},
            undo: Undo::None,
            events: vec![],
            control: vec![],
        }),
    }
}

fn set_export_name(
    state: &mut State,
    name: Option<&str>,
    bars: bool,
) -> Result<Outcome<Command, Output>, CommandError> {
    if name.is_some_and(|name| !project::is_export_name(name)) {
        return Err(CommandError::Invalid {
            field: "name".into(),
            message: format!(
                "an export name is not empty, has at most {} characters and no control character",
                project::MAX_EXPORT_NAME_CHARS
            ),
        });
    }
    let name = name.map(str::to_owned);
    if bars {
        let previous = std::mem::replace(&mut state.session.export_bars_name, name.clone());
        return Ok(Outcome {
            output: Output::SetExportName {
                previous: previous.clone(),
            },
            undo: Undo::None,
            events: if previous == name {
                vec![]
            } else {
                vec![ProjectEvent::ExportNameChanged { name }]
            },
            control: vec![],
        });
    }
    let previous = std::mem::replace(&mut state.session.export_name, name.clone());
    // The name it replaces becomes the second one offered (#1083); `null` clears both.
    match (&previous, &name) {
        (Some(old), Some(new)) if old != new => {
            state.session.export_name_before = Some(old.clone());
        }
        (_, None) => state.session.export_name_before = None,
        _ => {}
    }
    // Never the same name twice.
    if state.session.export_name_before == state.session.export_name {
        state.session.export_name_before = None;
    }
    Ok(Outcome {
        output: Output::SetExportName {
            previous: previous.clone(),
        },
        undo: Undo::None,
        events: if previous == name {
            vec![]
        } else {
            vec![ProjectEvent::ExportNameChanged { name }]
        },
        control: vec![],
    })
}

fn set_export_range(
    state: &mut State,
    range: Option<project::ExportRange>,
) -> Result<Outcome<Command, Output>, CommandError> {
    if range.is_some_and(|range| !range.is_valid()) {
        return Err(CommandError::Invalid {
            field: "range".into(),
            message: "the bars range needs from_bar and to_bar (from 1, in order); the song and the loop take none".into(),
        });
    }
    let previous = std::mem::replace(&mut state.session.export_range, range);
    Ok(Outcome {
        output: Output::SetExportRange { previous },
        undo: Undo::None,
        events: if previous == range {
            vec![]
        } else {
            vec![ProjectEvent::ExportRangeChanged { range }]
        },
        control: vec![],
    })
}

fn set_snap(
    state: &mut State,
    view: SnapView,
    snap: SnapSetting,
) -> Result<Outcome<Command, Output>, CommandError> {
    if view == SnapView::Arrangement && snap.is_triplet() {
        return Err(CommandError::Invalid {
            field: "snap".into(),
            message: "the arrangement has no triplet snap: only the piano roll has".into(),
        });
    }
    let held = match view {
        SnapView::Arrangement => &mut state.session.snap.arrangement,
        SnapView::PianoRoll => &mut state.session.snap.piano_roll,
    };
    let previous = std::mem::replace(held, snap);
    Ok(Outcome {
        output: Output::SetSnap { previous },
        undo: Undo::None,
        events: if previous == snap {
            vec![]
        } else {
            vec![ProjectEvent::SnapChanged { view, snap }]
        },
        control: vec![],
    })
}

fn fold_track(
    state: &mut State,
    track: Option<&TrackId>,
    folded: bool,
) -> Result<Outcome<Command, Output>, CommandError> {
    let session = &mut state.session.folded;
    let changed: Vec<TrackId> = match track {
        Some(id) => {
            let exists = state.project.tracks.contains_key(id);
            let was = session.contains(id);
            if !exists && (folded || !was) {
                return Err(CommandError::NotFound {
                    entity: "track".into(),
                    id: id.to_string(),
                });
            }
            if was == folded {
                vec![]
            } else {
                vec![id.clone()]
            }
        }
        None => {
            // Ids of tracks that are gone leave without a word: nobody shows them.
            session.retain(|id| state.project.tracks.contains_key(id));
            state
                .project
                .tracks_in_order()
                .into_iter()
                .filter(|(id, _)| session.contains(*id) != folded)
                .map(|(id, _)| id.clone())
                .collect()
        }
    };
    for id in &changed {
        if folded {
            session.insert(id.clone());
        } else {
            session.remove(id);
        }
    }
    let events = changed
        .iter()
        .map(|track| ProjectEvent::TrackFolded {
            track: track.clone(),
            folded,
        })
        .collect();
    Ok(Outcome {
        output: Output::FoldTrack { changed },
        undo: Undo::None,
        events,
        control: vec![],
    })
}
