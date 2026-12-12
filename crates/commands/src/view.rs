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
use project::{DeviceId, LaneOwner, SnapSetting, TrackId};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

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

    /// Show a device to the user: selects its track (as `view.select_track` does, so live MIDI
    /// follows), opens the Devices panel on that track's chain and gives the focus to the
    /// device's card, which scrolls into view. `device` must be in the chain of `track`, else
    /// refused with `not_found` (as for a track that does not exist); a device of the master's chain is
    /// refused too, since the command names a track. Session state: not
    /// undoable, not in the history, not saved with the project; it changes nothing to the
    /// sound. Needs no engine: it opens a panel. The "Listens to"
    /// chips of the mixer and of the track headers run it.
    "view.show_device" (kind = "live", undo = "none", destructive = false)
    ShowDevice {
        track: TrackId,
        device: DeviceId,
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

    /// Open the automation lanes of a track, or of the master, in the arrangement, or close
    /// them: the lanes of one owner are shown together, as the chevron of its header does.
    /// `owner` is `"master"` or `{ "track": <track id> }`. Opening by hand takes the owner out
    /// of what `view.fold_all_lanes` closed (`view.reopen_lanes` no longer brings it back).
    /// Session state: not undoable, not in the history, not saved with the project but found
    /// again on reopening. It creates no lane and deletes none (`automation.lane.create`,
    /// `automation.lane.delete`): an owner with no lane shows none. A folded track shows no
    /// lane whatever its state here; unfolding it shows the lanes as they were left. The
    /// output says whether the state changed. Refused with `not_found` for a track that does
    /// not exist (deleting a track clears its state), but closing an owner that is held and
    /// gone is allowed.
    "view.set_lanes_open" (kind = "live", undo = "none", destructive = false)
    SetLanesOpen {
        owner: LaneOwner,
        /// Open, or close.
        open: bool,
    } => {
        /// Whether the owner's state changed (it was not already so).
        changed: bool,
    };

    /// Fold every open automation lane in the arrangement: closes the lanes of each owner
    /// (a track, or the master) that has at least one lane, which keeps the tracks in reach
    /// when many lanes are open; `view.reopen_lanes` opens them again. A folded track keeps its
    /// lanes open for its unfolding, and is not listed. It remembers the owners it closed (those
    /// of an earlier fold-all that were not reopened are forgotten); when none was open, nothing
    /// changes. Session state: not undoable, not in the history, not saved with the project but
    /// found again on reopening. The output lists the owners closed.
    "view.fold_all_lanes" (kind = "live", undo = "none", destructive = false)
    FoldAllLanes {} => {
        /// The owners whose lanes were closed, tracks in track order, the master last.
        closed: Vec<LaneOwner>,
    };

    /// Open again the automation lanes that `view.fold_all_lanes` closed, then forget them:
    /// the owners that are gone (a deleted track) are let go, and one that was opened by hand
    /// since is not in the list. Session state: not undoable, not in the history, not saved with
    /// the project but found again on reopening. The output lists the owners opened again
    /// (a folded track among them keeps its lanes hidden until it is unfolded).
    "view.reopen_lanes" (kind = "live", undo = "none", destructive = false)
    ReopenLanes {} => {
        /// The owners whose lanes were opened again, tracks in track order, the master last.
        opened: Vec<LaneOwner>,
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
        Command::ShowDevice { track, device } => {
            let Some(found) = state.project.tracks.get(track) else {
                return Err(CommandError::NotFound {
                    entity: "track".into(),
                    id: track.to_string(),
                });
            };
            if !found.devices.contains_key(device) {
                return Err(CommandError::NotFound {
                    entity: "device".into(),
                    id: device.to_string(),
                });
            }
            let previous = state.session.selected_track.replace(track.clone());
            Ok(Outcome {
                output: Output::ShowDevice { previous },
                undo: Undo::None,
                events: vec![ProjectEvent::TrackSelected {
                    track: Some(track.clone()),
                }],
                control: vec![],
            })
        }
        Command::FoldTrack { track, folded } => fold_track(state, track.as_ref(), *folded),
        Command::SetLanesOpen { owner, open } => set_lanes_open(state, owner, *open),
        Command::FoldAllLanes {} => fold_all_lanes(state),
        Command::ReopenLanes {} => reopen_lanes(state),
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

/// Whether the owner exists in the project: the master always, a track when it is there.
fn owner_exists(state: &State, owner: &LaneOwner) -> bool {
    match owner {
        LaneOwner::Master => true,
        LaneOwner::Track(id) => state.project.tracks.contains_key(id),
    }
}

/// The owners in the order the page lists them: the tracks in track order, the master last.
pub(crate) fn owners_in_order(state: &State, owners: &BTreeSet<LaneOwner>) -> Vec<LaneOwner> {
    let mut out: Vec<LaneOwner> = state
        .project
        .tracks_in_order()
        .into_iter()
        .map(|(id, _)| LaneOwner::Track(id.clone()))
        .filter(|o| owners.contains(o))
        .collect();
    if owners.contains(&LaneOwner::Master) {
        out.push(LaneOwner::Master);
    }
    out
}

/// The event that carries the whole lanes state, for the page (and an agent) to follow.
pub(crate) fn lanes_event(state: &State) -> ProjectEvent {
    ProjectEvent::LanesChanged {
        open: owners_in_order(state, &state.session.lanes_open),
        closed: owners_in_order(state, &state.session.lanes_closed),
    }
}

fn set_lanes_open(
    state: &mut State,
    owner: &LaneOwner,
    open: bool,
) -> Result<Outcome<Command, Output>, CommandError> {
    let was = state.session.lanes_open.contains(owner);
    if let LaneOwner::Track(id) = owner
        && !owner_exists(state, owner)
        && (open || !was)
    {
        return Err(CommandError::NotFound {
            entity: "track".into(),
            id: id.to_string(),
        });
    }
    let mut changed = was != open;
    if open {
        state.session.lanes_open.insert(owner.clone());
        // Opened by hand: "reopen" no longer owns it.
        changed |= state.session.lanes_closed.remove(owner);
    } else {
        state.session.lanes_open.remove(owner);
    }
    let events = if changed {
        vec![lanes_event(state)]
    } else {
        vec![]
    };
    Ok(Outcome {
        output: Output::SetLanesOpen { changed },
        undo: Undo::None,
        events,
        control: vec![],
    })
}

fn fold_all_lanes(state: &mut State) -> Result<Outcome<Command, Output>, CommandError> {
    // Owners that are gone leave without a word: nobody shows them.
    let held = state.session.lanes_open.len() + state.session.lanes_closed.len();
    let project = &state.project;
    let exists = |o: &LaneOwner| match o {
        LaneOwner::Master => true,
        LaneOwner::Track(t) => project.tracks.contains_key(t),
    };
    state.session.lanes_open.retain(exists);
    state.session.lanes_closed.retain(exists);
    let pruned = held != state.session.lanes_open.len() + state.session.lanes_closed.len();
    // Shown: open, not a folded track, with a lane to show.
    let shown: BTreeSet<LaneOwner> = state
        .session
        .lanes_open
        .iter()
        .filter(|o| match o {
            LaneOwner::Master => !state.project.master_automation.is_empty(),
            LaneOwner::Track(t) => {
                !state.session.folded.contains(t)
                    && state
                        .project
                        .tracks
                        .get(t)
                        .is_some_and(|track| !track.automation.is_empty())
            }
        })
        .cloned()
        .collect();
    let closed = owners_in_order(state, &shown);
    if !shown.is_empty() {
        state.session.lanes_open.retain(|o| !shown.contains(o));
        state.session.lanes_closed = shown;
    }
    let events = if closed.is_empty() && !pruned {
        vec![]
    } else {
        vec![lanes_event(state)]
    };
    Ok(Outcome {
        output: Output::FoldAllLanes { closed },
        undo: Undo::None,
        events,
        control: vec![],
    })
}

fn reopen_lanes(state: &mut State) -> Result<Outcome<Command, Output>, CommandError> {
    let back: BTreeSet<LaneOwner> = state
        .session
        .lanes_closed
        .iter()
        .filter(|o| owner_exists(state, o))
        .cloned()
        .collect();
    let changed = !state.session.lanes_closed.is_empty();
    let opened = owners_in_order(state, &back);
    state.session.lanes_open.extend(back);
    state.session.lanes_closed.clear();
    let events = if changed {
        vec![lanes_event(state)]
    } else {
        vec![]
    };
    Ok(Outcome {
        output: Output::ReopenLanes { opened },
        undo: Undo::None,
        events,
        control: vec![],
    })
}
