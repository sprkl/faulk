//! `view.*`: the part of the view state that is a command.
//!
//! Decision (CT-4): zoom, scroll and the displayed view are not commands; the page keeps
//! them in the session file itself, since they change no model and an agent gains
//! nothing from them. The selected track is a command, `live`, because it decides where
//! live MIDI goes and an agent must be able to set it and read it. Folding a track (#198) is
//! one too: it is kept in the session file, and an agent can tidy the arrangement like the
//! user (`track.list` reads it back). The theme (#687) is a
//! command so that an agent can set it like the user: it is the user's preference, kept by
//! the browser for every project, so the page answers it and this crate only declares it.

use crate::contract::{CommandError, Context, Outcome, ProjectEvent, State, Undo};
use crate::macros::domain;
use project::TrackId;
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
    /// says which are folded. Refused with `not_found` for a track that does not exist,
    /// except to unfold a track deleted since.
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
        // The page applies it (the browser keeps the choice); the project and its session stay.
        Command::SetTheme { .. } => Ok(Outcome {
            output: Output::SetTheme {},
            undo: Undo::None,
            events: vec![],
            control: vec![],
        }),
    }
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
