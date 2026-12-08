/**
 * What explains a track that is silent or that pumps (#1104): the chips of the mixer strip and of the track header ("plays from the
 * grid", "listens to <track>"), the level of Sluice's detection on its card, and the device's name added to a parameter's accessible
 * name. A device's name is the one English name of its descriptor, never translated.
 */

import { defineFeature } from './feature'

export const why = defineFeature(
  {
    'why.chips': 'Why {name} sounds as it does',
    'why.grid': 'Plays from the grid',
    'why.gridHint': 'The launch grid holds {name}: its timeline stays silent until it is given back.',
    'why.listens': 'Listens to {source}',
    'why.listensHint': '{device} on {name} listens to {source}, not to {name}. Open {device}.',
    'why.listensUnnamed': 'A device on {name} listens to {source}. Open it.',
    'why.level': 'Detection level',
    'why.levelHint':
      'The level the gate compares with its two thresholds now, after the source and the listening filters. The short mark inside the bar is the recent peak.',
    'why.peak': 'Recent peak {value} dB',
    'why.levelNone': 'No level',
    'why.thresholdOpen': 'Opens at {value} dB',
    'why.thresholdClose': 'Closes under {value} dB',
    'why.thresholdDown': 'Turns the sound down at {value} dB',
    'why.thresholdBack': 'Lets it back under {value} dB',
    'why.scoped': '{label} ({device})',
    'why.help': 'On a mixer strip or a track header, click a “Listens to” chip to open the device that listens to another track.',
  },
  {
    'why.chips': 'Pourquoi {name} sonne ainsi',
    'why.grid': 'Joue depuis la grille',
    'why.gridHint': 'La grille de lancement tient {name} : sa timeline reste muette tant qu’on ne la lui rend pas.',
    'why.listens': 'Écoute {source}',
    'why.listensHint': '{device} sur {name} écoute {source}, pas {name}. Ouvrir {device}.',
    'why.listensUnnamed': 'Un device sur {name} écoute {source}. L’ouvrir.',
    'why.level': 'Niveau de détection',
    'why.levelHint':
      'Le niveau que la porte compare maintenant à ses deux seuils, après la source et les filtres d’écoute. Le petit repère dans la barre est la crête récente.',
    'why.peak': 'Crête récente {value} dB',
    'why.levelNone': 'Pas de niveau',
    'why.thresholdOpen': 'S’ouvre à {value} dB',
    'why.thresholdClose': 'Se ferme sous {value} dB',
    'why.thresholdDown': 'Baisse le son à {value} dB',
    'why.thresholdBack': 'Le laisse revenir sous {value} dB',
    'why.scoped': '{label} ({device})',
    'why.help': 'Sur une tranche du mixeur ou un en-tête de piste, un clic sur une pastille « Écoute » ouvre le device qui écoute une autre piste.',
  },
)
