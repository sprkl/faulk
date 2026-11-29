/**
 * What the page tells the user when the core refuses a command, keyed `refusal.<code>` after the
 * refusal code of `CommandError` (`crates/commands`), and the names of what a limit counts, keyed
 * `refusal.entity.<name>`.
 */

import { defineFeature } from './feature'

export const refusal = defineFeature(
  {
    'refusal.not_found': 'Not done: what this targets no longer exists.',
    'refusal.invalid': 'Not done: a value was refused.',
    'refusal.occupied': 'Not done: the place is taken by another clip, which was left as it was.',
    'refusal.limit': 'Not done: the limit of {max} {what} is reached.',
    'refusal.unsupported': 'Not done: this is not available yet.',
    'refusal.folder': 'Not done: this project folder was refused.',
    'refusal.count': '{text} (×{n})',
    'refusal.entity.other': 'items',
    'refusal.entity.tracks': 'tracks',
    'refusal.entity.scenes': 'scenes',
    'refusal.entity.markers': 'section markers',
    'refusal.entity.keyChanges': 'key changes',
    'refusal.entity.signatureChanges': 'time signature changes',
    'refusal.entity.clips': 'clips',
    'refusal.entity.notes': 'notes',
    'refusal.entity.notesPerClip': 'notes per clip',
    'refusal.entity.devices': 'devices',
    'refusal.entity.midiEffects': 'MIDI effects',
    'refusal.entity.automationPoints': 'automation points',
    'refusal.entity.placements': 'placements',
    'refusal.entity.placementsPerTrack': 'placements per track',
    'refusal.entity.clipsPerTrack': 'clips per track',
    'refusal.entity.lanes': 'automation lanes',
    'refusal.entity.exportSeconds': 'seconds of export',
    'refusal.entity.analyzeSeconds': 'seconds of analysis',
    'refusal.entity.sidechainSources': 'tracks listened to by a detection',
    'refusal.sidechainCycle': 'Not done: “{track}” already listens to this track, directly or through other tracks, so it cannot be its detection source.',
    'refusal.sidechainCycleUnnamed':
      'Not done: track {n} already listens to this track, directly or through other tracks, so it cannot be its detection source.',
  },
  {
    'refusal.not_found': 'Pas fait : la cible n’existe plus.',
    'refusal.invalid': 'Pas fait : une valeur a été refusée.',
    'refusal.occupied': 'Pas fait : la place est prise par un autre clip, laissé tel quel.',
    'refusal.limit': 'Pas fait : la limite de {max} {what} est atteinte.',
    'refusal.unsupported': 'Pas fait : ce n’est pas encore disponible.',
    'refusal.folder': 'Pas fait : ce dossier de projet a été refusé.',
    'refusal.count': '{text} (×{n})',
    'refusal.entity.other': 'éléments',
    'refusal.entity.tracks': 'pistes',
    'refusal.entity.scenes': 'scènes',
    'refusal.entity.markers': 'marqueurs de section',
    'refusal.entity.keyChanges': 'changements de tonalité',
    'refusal.entity.signatureChanges': 'changements de signature rythmique',
    'refusal.entity.clips': 'clips',
    'refusal.entity.notes': 'notes',
    'refusal.entity.notesPerClip': 'notes par clip',
    'refusal.entity.devices': 'effets et instruments',
    'refusal.entity.midiEffects': 'effets MIDI',
    'refusal.entity.automationPoints': 'points d’automation',
    'refusal.entity.placements': 'placements',
    'refusal.entity.placementsPerTrack': 'placements par piste',
    'refusal.entity.clipsPerTrack': 'clips par piste',
    'refusal.entity.lanes': 'courbes d’automation',
    'refusal.entity.exportSeconds': 'secondes d’export',
    'refusal.entity.analyzeSeconds': 'secondes d’analyse',
    'refusal.entity.sidechainSources': 'pistes écoutées par une détection',
    'refusal.sidechainCycle':
      'Pas fait : « {track} » écoute déjà cette piste, directement ou par d’autres pistes, elle ne peut donc pas être sa source de détection.',
    'refusal.sidechainCycleUnnamed':
      'Pas fait : la piste {n} écoute déjà cette piste, directement ou par d’autres pistes, elle ne peut donc pas être sa source de détection.',
  },
)
