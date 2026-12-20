import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-20',
  slug: 'seuil',
  title: 'Seuil',
  commit: '80afa62',
  genre: {
    en: 'Two tracks in one, at 120 bpm, in A minor then in A major from bar 37, joined by a door. The first is dark and heard in half notes: a five-note cell (E D C A B) over a sub pedal, then two eight-bar cycles of chords (A m7, E m, F maj7, G, then F maj7, D m, E m, A sus2) under the same melody, which goes out on its B. Bars 33 to 36 are the door: the pad holds A sus2 alone, neither minor nor major, the plucked arpeggio of the second track comes in behind it and a clap roll opens it. The second is bright, with a kick on every beat: a sixteen-bar climb over an A pedal (A sus2, D add9, B m7, E) where the arpeggio, a figure of six sixteenth notes, turns against the bar. At the summit (53) the chord finally resolves, the bass leaves its pedal, and the cell of the first track comes back sung by a sine voice, in major and twice as slow, before an exit on D maj7 and A add9',
    fr: 'Deux morceaux en un, à 120 bpm, en La mineur puis en La majeur dès la mesure 37, reliés par une porte. Le premier est sombre et s’entend à la blanche : une cellule de cinq notes (Mi Ré Do La Si) sur une pédale de sub, puis deux cycles d’accords de huit mesures (La m7, Mi m, Fa maj7, Sol, puis Fa maj7, Ré m, Mi m, La sus2) sous la même mélodie, qui s’éteint sur son Si. Les mesures 33 à 36 sont la porte : la nappe tient La sus2 seule, ni mineur ni majeur, l’arpège pincé du second morceau arrive derrière elle et un roulement de clap l’ouvre. Le second est clair, avec une grosse caisse sur chaque temps : une montée de seize mesures sur une pédale de La (La sus2, Ré add9, Si m7, Mi) où l’arpège, une figure de six doubles croches, tourne contre la mesure. Au sommet (53) l’accord se résout enfin, la basse quitte sa pédale, et la cellule du premier morceau revient chantée par une voix sinus, en majeur et deux fois plus lente, avant une sortie sur Ré maj7 et La add9',
  },
  bpm: 120,
  key: { tonic: 'A', mode: 'minor' },
  bars: 80,
  duration: 163.6,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'drifting-cycles',
  brief: {
    en: 'Style profile drifting-cycles; the imposed form is F5, two tracks in one, 80 bars of 4/4 (32 + 4 + 44). Three constraints: the suspended chord resolves only at the summit (no third of A from bar 29 to 52, the first C♯ falls on 53.1); a pedal under chords that move during the climb, the bass moving only on 53.1; two palettes that share a single sound, the pad. The two tempo families of the form are a kick on the half note, then on every beat, with no change of tempo in the project. The brief asked to try #1231 (on a ruler mark, Space plays, Enter brings the playhead, the arrows only move the focus) and the change of key of the second half, to confirm the known limits (#1162, the comfort lines of #253, no noise source and no detune in the Oscillator) and to check each lead against the mix with “Measure without” in the Level panel.',
    fr: 'Profil de style drifting-cycles ; la forme imposée est F5, deux morceaux en un, 80 mesures de 4/4 (32 + 4 + 44). Trois contraintes : l’accord suspendu ne se résout qu’au sommet (aucune tierce de La de la mesure 29 à 52, le premier Do♯ tombe à 53.1) ; une pédale sous des accords qui bougent dans la montée, la basse ne bougeant qu’à 53.1 ; deux palettes qui ne partagent qu’un son, la nappe. Les deux familles de tempo de la forme sont une grosse caisse à la blanche, puis sur chaque temps, sans changer le tempo du projet. Le brief demandait d’essayer #1231 (sur un repère de la règle, Espace joue, Entrée amène la tête de lecture, les flèches ne déplacent que le focus) et le changement de tonalité de la seconde moitié, de confirmer les limites connues (#1162, les lignes de confort de #253, ni source de bruit ni désaccord dans l’Oscillator) et de contrôler chaque lead dans le mix avec « Mesurer sans » du panneau Niveau.',
  },
  built: {
    en: 'The forty-fourth day built through the interface only, and the whole sheet was built: 9 tracks, 24 clips, 26 placements, 454 notes, 6 lanes of 24 points in all, 15 effects plus a Compressor and a Ceiling on the master, 8 markers and one change of key. The tracks, tempo and keys took two minutes, the 24 clips and their placements two, the markers, sounds and lanes five, the mix (three rounds in the Level panel) and the exports ten. The page was driven by batches of gestures sent to a Chromium started by the agent, the shared browser tools being blocked. The saved project’s notes were compared with the sheet before the first export and again on the final folder: the 20 melodic clips are identical to the sheet, the 4 drum clips were compared step by step and velocity by velocity, the 26 placements follow the windows of the sheet and the six lanes carry its positions and curves. The folder was reopened after “New project”: tracks, volumes, pans, placements, markers, key change, tempo and lanes came back, and the export of the reopened project is identical byte for byte to the first. The pack is the project as the app exported it.',
    fr: 'Quarante-quatrième jour construit par l’interface seule, et toute la fiche a été construite : 9 pistes, 24 clips, 26 placements, 454 notes, 6 couloirs de 24 points au total, 15 effets plus un Compressor et un Ceiling au master, 8 marqueurs et un changement de tonalité. Les pistes, le tempo et les tonalités ont pris deux minutes, les 24 clips et leurs placements deux, les marqueurs, les sons et les couloirs cinq, le mix (trois tours au panneau Niveau) et les exports dix. La page a été pilotée par lots de gestes envoyés à un Chromium lancé par l’agent, le navigateur partagé étant bloqué. Les notes du projet enregistré ont été comparées à la fiche avant le premier export puis sur le dossier final : les 20 clips mélodiques sont identiques à la fiche, les 4 clips de batterie ont été comparés pas par pas et vélocité par vélocité, les 26 placements suivent les fenêtres de la fiche et les six couloirs portent ses positions et ses courbes. Le dossier a été rouvert après « Nouveau projet » : pistes, volumes, pans, placements, marqueurs, changement de tonalité, tempo et couloirs sont revenus, et l’export du projet rouvert est identique octet par octet au premier. Le pack est le projet tel que l’app l’a exporté.',
  },
  tested: [
    {
      en: '#1231 verified, all right. Click a marker, Home, right arrow twice (the focus lands on “Seuil”, bar 25): the playhead does not move; Space plays from where it was (1.1 to 1.3), Space pauses; Enter brings the playhead to 25.1; Space plays from 25 (25.4 after a second and a half), Space pauses. On the key change mark (right arrow up to “A maj”, bar 37): Enter gives 37.1, Space plays (37.4), Space pauses. The same in English. The trap of the day before (#1229: the arrow, then Space that did nothing) is gone, and sections can be listened to one by one without leaving the ruler. The key change itself, set at bar 37 before the clips were written (Ctrl+G 37, Scale panel, “A major”), kept the piano roll’s counter from flagging any note as out of the scale in the second half (104 notes in Arp C), shows as “A maj” on the ruler and came back on reopening',
      fr: '#1231 vérifiée, juste partout. Clic sur un marqueur, Début, flèche droite deux fois (le focus tombe sur « Seuil », mesure 25) : la tête de lecture ne bouge pas ; Espace lance la lecture là où elle était (1.1 à 1.3), Espace met en pause ; Entrée amène la tête à 25.1 ; Espace lance la lecture depuis 25 (25.4 après une seconde et demie), Espace met en pause. Sur le repère de changement de tonalité (flèche droite jusqu’à « La maj », mesure 37) : Entrée donne 37.1, Espace lance la lecture (37.4), Espace met en pause. Pareil en anglais. Le piège de la veille (#1229 : la flèche, puis Espace qui ne faisait rien) a disparu, et l’on écoute les sections une à une sans quitter la règle. Le changement de tonalité lui-même, posé à la mesure 37 avant d’écrire les clips (Ctrl+G 37, panneau Gamme, « La majeur »), a évité que le compteur du piano roll signale une note hors gamme dans la seconde moitié (104 notes pour Arp C), s’affiche « La maj » dans la règle et est revenu à la réouverture',
    },
    {
      en: 'Lead check with “Measure without”, first in the Level panel then on one export per lead (the mixer’s mute button, restored afterwards): the lead stays between 1.09 and 2.44 dB over every stretch but three, deliberate exceptions. The cell 2.39 dB alone on the pedal (bars 1 to 4), 1.63 with the pulse, 1.47, 1.46 and 1.54 dB on the later stretches; the arpeggio 1.95, 1.87, 2.01 and 2.01 dB over the climb (37 to 52), 1.56 dB on 69 to 76 and 2.44 dB alone with the pad (77 to 80); the voice 1.30 and 1.32 dB at the summit, 1.09 dB on 69 to 70 and 2.04 dB on 73 to 74 without kick and bass. Outside 1 to 3 dB, on purpose: the arpeggio at the summit (53 to 68) is 0.73 dB, an accompaniment under the voice, and on bar 36 alone 4.27 dB (1.62 dB on 35), where it passes in front of the pad as the door opens. The voice over 69 to 76 with its silences (0.70 dB) means nothing. The cell at −9 dB read 3.3 dB alone on the intro pedal: a stepped volume lane (−11 dB until bar 9) brought it to 2.4. The arpeggio read 8 dB on entering behind the pad (bars 35 and 36): a volume ramp from −22 to −7.5 dB. The voice, a sine, took three rounds to leave 0.9 dB and ends 0.5 dB under the bass. Global peak −0.30 dBFS, −16.85 dBFS RMS, crest factor 16.5 dB; the left and right sides differ by 0.01 dB and mono loses 0.06 dB',
      fr: 'Contrôle des leads avec « Mesurer sans », d’abord au panneau Niveau puis sur un export par lead (le bouton Couper du mixeur, rétabli ensuite) : le lead reste entre 1,09 et 2,44 dB sur chaque tranche sauf trois, des exceptions voulues. La cellule 2,39 dB seule sur la pédale (mesures 1 à 4), 1,63 avec le pouls, 1,47, 1,46 et 1,54 dB sur les tranches suivantes ; l’arpège 1,95, 1,87, 2,01 et 2,01 dB sur la montée (37 à 52), 1,56 dB sur 69 à 76 et 2,44 dB seul avec la nappe (77 à 80) ; la voix 1,30 et 1,32 dB au sommet, 1,09 dB sur 69 à 70 et 2,04 dB sur 73 à 74 sans grosse caisse ni basse. Hors de 1 à 3 dB, volontairement : l’arpège au sommet (53 à 68) vaut 0,73 dB, un accompagnement sous la voix, et la mesure 36 seule 4,27 dB (1,62 dB à 35), où il passe devant la nappe pendant que la porte s’ouvre. La voix sur 69 à 76 silences compris (0,70 dB) n’a pas de sens. La cellule à −9 dB se lisait 3,3 dB seule sur la pédale de l’intro : un couloir de volume en palier (−11 dB jusqu’à la mesure 9) l’a ramenée à 2,4. L’arpège se lisait 8 dB à son entrée derrière la nappe (mesures 35 et 36) : une rampe de volume de −22 à −7,5 dB. La voix, un sinus, a demandé trois tours pour sortir de 0,9 dB et finit 0,5 dB sous la basse. Crête globale −0,30 dBFS, −16,85 dBFS RMS, facteur de crête 16,5 dB ; la gauche et la droite diffèrent de 0,01 dB et le mono perd 0,06 dB',
    },
    {
      en: '#1162 confirmed again: in solo and centred, the voice (Reverb at 20 %) comes out 0.48 dB louder on the left over bars 53 to 60 (up to 1.9 dB on one note), the pad (Reverb at 40 %) 0.68 dB louder on the right on the door’s chord, where it is alone (0.4 dB in the mix), the cell up to 0.7 dB; the leanings cancel out in the mix, so no compensating pan was set. The swing was read on the hi-hat in solo: with the Swing at 58 % on a 1/16 grid the even sixteenth notes arrive at 145 ms instead of 125. The bass’s Compressor, listening to the Beat track, takes 6 to 9 dB off each kick (13 to 18 dB with the first setting, threshold −28 dB, ratio 4). Still true: the Oscillator has no noise source and no detune between two oscillators; a dragged clip says “Moved to bar 86” for 86 beat 2; stretching a clip by its edge announces nothing; Alt+K at bar 37 puts “Section 1” over the marker “Morceau 2” and announces the placing, not the duplicate; F2 does nothing on a key change mark; the Level panel shows the difference to 0.1 dB (1.1 for 1.09)',
      fr: '#1162 confirmée de nouveau : en solo et centrée, la voix (Reverb à 20 %) sort 0,48 dB plus fort à gauche sur les mesures 53 à 60 (jusqu’à 1,9 dB sur une note), la nappe (Reverb à 40 %) 0,68 dB plus fort à droite sur l’accord de la porte, où elle est seule (0,4 dB dans le mix), la cellule jusqu’à 0,7 dB ; les penchants se compensent dans le mix, aucun panoramique de compensation n’a donc été posé. Le balancement a été lu sur le charley en solo : avec le Swing à 58 % sur une grille 1/16, les doubles croches paires arrivent à 145 ms au lieu de 125. Le Compressor de la basse, qui écoute la piste Beat, retire 6 à 9 dB sur chaque grosse caisse (13 à 18 dB au premier réglage, seuil −28 dB, ratio 4). Toujours vrai : l’Oscillator n’a ni source de bruit ni désaccord entre deux oscillateurs ; un clip glissé dit « Déplacé à la mesure 86 » pour 86 temps 2 ; étirer un clip par son bord n’annonce rien ; Alt+K à la mesure 37 pose « Section 1 » par-dessus « Morceau 2 » en annonçant la pose, pas le doublon ; F2 ne fait rien sur un repère de tonalité ; le panneau Niveau affiche l’écart à 0,1 dB (1,1 pour 1,09)',
    },
  ],
  gaps: [
    {
      en: 'A lead that comes in with a fade (the arpeggio behind the pad on bars 35 and 36) has no fade on the clip: it takes a volume lane, and the ramp needs the known detour (the arrival point is born “linear”: redraw the next segment as a step). Two families of tempo (form F5) were made by the foot, half note then quarter note; a second track at another tempo cannot be built, as tempo changes over time are out of the MVP (a known decision, no ticket).',
      fr: 'Un lead qui entre en fondu (l’arpège derrière la nappe aux mesures 35 et 36) n’a pas de fondu sur le clip : il faut un couloir de volume, et la rampe demande le détour connu (le point d’arrivée naît « linéaire » : retracer le segment suivant en palier). Les deux familles de tempo (forme F5) ont été faites par le pied, blanche puis noire ; un second morceau à un autre tempo ne se construit pas, les changements de tempo dans le temps étant hors MVP (décision connue, pas de ticket).',
    },
    {
      en: 'A reverb that leans (#1162) still shows nothing on screen: no meter separates left from right, and the leaning is read on an excerpt exported in solo. A sine voice takes three rounds to get out of 0.9 dB; the Level panel makes each round short (twenty seconds), but it shows the difference to a tenth of a dB.',
      fr: 'Une Reverb qui penche (#1162) ne montre toujours rien à l’écran : aucun vumètre ne sépare la gauche de la droite, et le penchant se lit sur un extrait exporté en solo. Une voix sinus demande trois tours pour sortir de 0,9 dB ; le panneau Niveau rend chaque tour court (vingt secondes), mais il affiche l’écart au dixième de dB.',
    },
    {
      en: 'Not buildable as the profile asks: its noise rise and its detuned lead became a clap roll with an opening filter on the arpeggio, then a filtered square and a sine, for lack of a noise source and of a detune in the Oscillator. Two lines went to #253: Enter on a ruler mark has no announcement and no line in the “?” list, and when the piano roll opens the bottom rows slip under the panel. No part of the sheet was given up.',
      fr: 'Non constructible comme le profil le demande : sa montée de bruit et son lead désaccordé sont devenus un roulement de clap avec un filtre qui s’ouvre sur l’arpège, puis un carré filtré et un sinus, faute de source de bruit et de désaccord dans l’Oscillator. Deux lignes sont allées dans #253 : Entrée sur un repère de la règle n’a ni annonce ni ligne dans la liste « ? », et à l’ouverture du piano roll les lignes du bas passent sous le panneau. Aucune partie de la fiche n’a été abandonnée.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7883338560',
  tracks: [
    { name: 'Sub', color: '#f08098' },
    { name: 'Pouls', color: '#f18a76' },
    { name: 'Cellule', color: '#ea9356' },
    { name: 'Nappe', color: '#d99e3f' },
    { name: 'Beat', color: '#c1ab3c' },
    { name: 'Charley', color: '#a0b751' },
    { name: 'Basse', color: '#79bf72' },
    { name: 'Arp', color: '#4ac495' },
    { name: 'Voix', color: '#00c5b7' },
  ],
  sections: [
    {
      name: {
        en: 'The intro (1): a held A on the sub and the five-note cell alone, the half-note pulse coming in on 5',
        fr: 'L’intro (1) : un La tenu au sub et la cellule de cinq notes seules, le pouls à la blanche entrant à la 5',
      },
      bars: 8,
      parts: 3,
    },
    {
      name: {
        en: 'The first track (9): two cycles of chords, A m7, E m, F maj7, G then F maj7, D m, E m, A sus2, under the same melody; the cell rests on 9 to 12',
        fr: 'Le premier morceau (9) : deux cycles d’accords, La m7, Mi m, Fa maj7, Sol puis Fa maj7, Ré m, Mi m, La sus2, sous la même mélodie ; la cellule se tait de 9 à 12',
      },
      bars: 16,
      parts: 4,
    },
    {
      name: {
        en: 'It goes out (25): D m, E m, then A sus2 for four bars; on 29 the pulse and the cell stop, the bass holds its A and the pad its suspended chord, the cell keeps only its head and rests on its B',
        fr: 'Il s’éteint (25) : Ré m, Mi m, puis La sus2 quatre mesures ; à 29 le pouls et la cellule s’arrêtent, la basse tient son La et la nappe son accord suspendu, la cellule ne dit que sa tête et reste sur son Si',
      },
      bars: 8,
      parts: 4,
    },
    {
      name: {
        en: 'The door (33): the pad holds A sus2 alone, the arpeggio of the second track comes in behind it on 35 with its filter closed, and a clap roll on the second half of 36',
        fr: 'La porte (33) : la nappe tient La sus2 seule, l’arpège du second morceau arrive derrière elle à la 35 filtre fermé, et un roulement de clap sur la seconde moitié de la 36',
      },
      bars: 4,
      parts: 3,
    },
    {
      name: {
        en: 'The climb (37): A major and a kick on every beat; the arpeggio on A sus2, D add9, B m7, E, two bars each, over a bass pedal on A, its filter opening by an octave; the kick and clap rest on 52',
        fr: 'La montée (37) : La majeur et une grosse caisse sur chaque temps ; l’arpège sur La sus2, Ré add9, Si m7, Mi, deux mesures chacun, sur une pédale de basse en La, son filtre s’ouvrant d’une octave ; grosse caisse et clap se taisent à la 52',
      },
      bars: 16,
      parts: 5,
    },
    {
      name: {
        en: 'The summit (53): the chord resolves (A add9, F♯ m7, D maj7, E, one bar each), the first C♯ and the bass leaves its pedal; the arpeggio fills out under the voice, which sings the cell in major, twice as slow, in two eight-bar phrases',
        fr: 'Le sommet (53) : l’accord se résout (La add9, Fa♯ m7, Ré maj7, Mi, une mesure chacun), le premier Do♯ et la basse quitte sa pédale ; l’arpège se remplit sous la voix, qui chante la cellule en majeur, deux fois plus lente, en deux phrases de huit mesures',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'The exit (69): D maj7 and A add9, two bars each; the voice says only the head of its phrase, and on 73 the kick and bass leave',
        fr: 'La sortie (69) : Ré maj7 et La add9, deux mesures chacun ; la voix ne dit que la tête de sa phrase, et à 73 la grosse caisse et la basse sortent',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The end (77): the hi-hat leaves, the arpeggio slows to eighth notes with the pad, and a high A held on the last chord from 79',
        fr: 'La fin (77) : le charley sort, l’arpège ralentit en croches avec la nappe, et un La aigu tenu sur le dernier accord dès la 79',
      },
      bars: 4,
      parts: 2,
    },
  ],
} satisfies JourneyEntry
