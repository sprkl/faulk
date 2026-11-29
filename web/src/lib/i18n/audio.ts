/** Audio clips in the grid and the timeline (AU-6, #115): opening one, its gain, moving it between tracks, files dropped on a track. */

import { defineFeature } from './feature'

export const audio = defineFeature(
  {
    'audio.openInClips': 'Show in the Clips panel',
    'audio.clipAudio': 'audio clip',
    'audio.saidNotAudioTrack': '{track} is not an audio track: an audio clip only goes to an audio track',
    'audio.gain': 'Gain',
    'audio.gainHint': 'Clip gain in dB, from −96 to +6. Leave it empty for silence.',
    'audio.gainOf': 'Gain of {name}, in dB',
    'audio.gainUnit': 'dB',
    'audio.gainSilent': '−∞',
    'audio.loop': 'Loop',
    'audio.loopHint': 'Loops the whole clip, or removes its loop.',
    'audio.loopOf': 'Loop of {name}',
    'audio.loopStart': 'from',
    'audio.loopEnd': 'to',
    'audio.loopStartOf': 'Loop start of {name}, bar and beat of the clip',
    'audio.loopEndOf': 'Loop end of {name}, bar and beat of the clip',
    'audio.loopStartHint':
      'Where the loop starts in the clip: a bar (2), a bar and a beat (2.3) or down to the sixteenth (2.3.2). Leave it empty for the start of the clip.',
    'audio.loopEndHint':
      'Where the loop ends in the clip: a bar (2), a bar and a beat (2.3) or down to the sixteenth (2.3.2). Leave it empty for the end of the clip.',
    'audio.looped': 'looped',
    'audio.loopUnread': 'Loop not changed: type a bar and a beat of the clip, like 2.3.',
    'audio.loopEmpty': 'Loop not changed: it must end after it starts.',
    'audio.loopPast': 'Loop not changed: the clip ends at {end}.',
    'audio.loopKept': 'Loop kept: on {track}, the clip at bars {from} to {to} plays past the end of its audio. Shorten it in the arrangement first.',
    'audio.loopKeptUnnamed': 'Loop kept: on track {n}, the clip at bars {from} to {to} plays past the end of its audio. Shorten it in the arrangement first.',
    'audio.importingHere': 'Importing into {track}: each file is placed where the last one ends.',
    'audio.noAudioFile': 'No audio file in this drop: nothing was imported.',
    'audio.importingCell': 'Importing into {track}: each file goes into the next free slot down.',
  },
  {
    'audio.openInClips': 'Afficher dans le panneau Clips',
    'audio.clipAudio': 'clip audio',
    'audio.saidNotAudioTrack': '{track} n’est pas une piste audio : un clip audio ne va que sur une piste audio',
    'audio.gain': 'Gain',
    'audio.gainHint': 'Gain du clip en dB, de −96 à +6. Laissez vide pour le silence.',
    'audio.gainOf': 'Gain de {name}, en dB',
    'audio.gainUnit': 'dB',
    'audio.gainSilent': '−∞',
    'audio.loop': 'Boucle',
    'audio.loopHint': 'Boucle le clip entier, ou retire sa boucle.',
    'audio.loopOf': 'Boucle de {name}',
    'audio.loopStart': 'de',
    'audio.loopEnd': 'à',
    'audio.loopStartOf': 'Début de la boucle de {name}, en mesure et temps du clip',
    'audio.loopEndOf': 'Fin de la boucle de {name}, en mesure et temps du clip',
    'audio.loopStartHint':
      'Où la boucle commence dans le clip : une mesure (2), une mesure et un temps (2.3) ou jusqu’à la double-croche (2.3.2). Laissez vide pour le début du clip.',
    'audio.loopEndHint':
      'Où la boucle finit dans le clip : une mesure (2), une mesure et un temps (2.3) ou jusqu’à la double-croche (2.3.2). Laissez vide pour la fin du clip.',
    'audio.looped': 'en boucle',
    'audio.loopUnread': 'Boucle inchangée : tapez une mesure et un temps du clip, comme 2.3.',
    'audio.loopEmpty': 'Boucle inchangée : elle doit finir après son début.',
    'audio.loopPast': 'Boucle inchangée : le clip finit à {end}.',
    'audio.loopKept':
      'Boucle gardée : sur {track}, le clip des mesures {from} à {to} joue au-delà de la fin de son audio. Raccourcissez-le d’abord dans l’arrangement.',
    'audio.loopKeptUnnamed':
      'Boucle gardée : sur la piste {n}, le clip des mesures {from} à {to} joue au-delà de la fin de son audio. Raccourcissez-le d’abord dans l’arrangement.',
    'audio.importingHere': 'Import dans {track} : chaque fichier se place là où finit le précédent.',
    'audio.noAudioFile': 'Aucun fichier audio dans ce dépôt : rien n’a été importé.',
    'audio.importingCell': 'Import dans {track} : chaque fichier va dans la case libre suivante, vers le bas.',
  },
)
