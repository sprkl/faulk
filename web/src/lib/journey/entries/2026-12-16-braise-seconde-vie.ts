import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-16',
  slug: 'braise-seconde-vie',
  title: 'Braise, seconde vie',
  commit: 'aae6f9a',
  genre: {
    en: 'Warm, nocturnal instrumental in F minor at 116 bpm that seems to go out, then starts again louder a fourth higher in B♭ minor. A plucked arpeggio behind a filter that opens, a round bass, a soft pad and a five-note square lead build a first peak; everything withdraws down to one held F, which fades to −34 dBFS (the false ending); a half-time restart on that pedal brings the drums, the hi-hat, the bass and the arpeggio back, and the second peak swaps roles: the bass plays the lead’s five-note theme, a fourth higher, and the third turns major once, on bar 80. It shares its working title, “Braise”, with the days of 13 November and 13 December',
    fr: 'Instrumental chaud et nocturne en Fa mineur à 116 bpm qui semble s’éteindre, puis reprend plus fort une quarte plus haut, en Si♭ mineur. Un arpège pincé derrière un filtre qui s’ouvre, une basse ronde, une nappe douce et un chant carré de cinq notes montent un premier pic ; tout se retire jusqu’à un seul Fa tenu, qui s’éteint à −34 dBFS (la fausse fin) ; une reprise en demi-temps sur cette pédale ramène la batterie, le charley, la basse et l’arpège, et le second pic échange les rôles : la basse joue le thème de cinq notes du chant, une quarte plus haut, et la tierce devient majeure une seule fois, à la mesure 80. Il partage son titre de travail, « Braise », avec les jours du 13 novembre et du 13 décembre',
  },
  bpm: 116,
  key: { tonic: 'F', mode: 'minor' },
  bars: 88,
  duration: 181.5,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'morzak',
  brief: {
    en: 'Style profile morzak; the imposed form is F9, a false ending then a second life, 88 bars of 4/4 (#1167). Three constraints: the richer and faster chord grid is kept for the last peak only (B♭m, A♭, G♭, Fm, one chord per bar); the third turns major once; the first lead has five notes and the bass takes it up at the second peak. The piece stays in 4/4 (#1167). The brief asked to try #1208 (the Level panel’s width), #1209 (the passes of a looping audio clip at any tempo, the message of Enter on an audio placement) and #1210 (searching for a preset in the device browser, then Enter: factory, project and library presets), to confirm the known limits (#1162, #1167), to check each lead against the mix with “Measure without” in the Level panel, and to compare the project’s notes with the sheet.',
    fr: 'Profil de style morzak ; la forme imposée est F9, une fausse fin puis une seconde vie, 88 mesures de 4/4 (#1167). Trois contraintes : la grille d’accords plus riche et plus rapide est gardée pour le dernier pic seulement (Si♭m, La♭, Sol♭, Fa m, un accord par mesure) ; la tierce bascule une seule fois ; le premier chant a cinq notes et la basse le reprend au second pic. Le morceau reste en 4/4 (#1167). Le brief demandait d’essayer #1208 (la largeur du panneau Niveau), #1209 (les passes d’un clip audio bouclé à un tempo quelconque, le message d’Entrée sur un placement audio) et #1210 (chercher un preset dans le Navigateur puis Entrée : presets d’usine, du projet et de la bibliothèque), de confirmer les limites connues (#1162, #1167), de contrôler chaque lead dans le mix avec « Mesurer sans » du panneau Niveau et de comparer les notes du projet à la fiche.',
  },
  built: {
    en: 'The fortieth day built through the interface only, and the whole sheet was built: 6 tracks, 24 clips, 29 placements, 413 notes, 5 lanes of 23 points, 8 effects, 9 markers, 1 key change and 1 project preset shared by the pad and the lead. The run took nine minutes of clock from opening the page to the final export: the 24 clips and their placements in two minutes, the sounds, the mix, the lanes and the markers in three, two rounds of lead checks in one. The page was driven by batches of gestures sent to a Chromium started by the agent, the shared browser tools having failed on their first call. The saved project’s notes were compared with the sheet before the export and again on the final folder: the 17 melodic clips are identical to their blocks, the 7 drum clips were read back hit by hit with their velocities, the 29 placements follow the arrangement, windows included, and the lanes were read back point by point. The folder was reopened after “New project”: tracks, placements, markers, key change and tempo came back as left. The mix was corrected once after a first render: the second peak was only 0.7 dB above the first and the lead read buried in three places, so two volume lanes were added (drums, lead) and the lead went to L20. The pack is the project folder as the app saved it.',
    fr: 'Quarantième jour construit par l’interface seule, et toute la fiche a été construite : 6 pistes, 24 clips, 29 placements, 413 notes, 5 couloirs de 23 points, 8 effets, 9 marqueurs, 1 changement de tonalité et 1 preset de projet partagé entre la nappe et le chant. Le passage a duré neuf minutes d’horloge, de l’ouverture de la page à l’export final : les 24 clips et leurs placements en deux minutes, les sons, le mix, les couloirs et les marqueurs en trois, deux tours de contrôle du lead en une. La page a été pilotée par lots de gestes envoyés à un Chromium lancé par l’agent, le navigateur partagé ayant échoué dès son premier appel. Les notes du projet enregistré ont été comparées à la fiche avant l’export puis sur le dossier final : les 17 clips mélodiques sont identiques à leur bloc, les 7 clips de batterie ont été relus coup par coup avec leurs vélocités, les 29 placements suivent l’arrangement, fenêtres comprises, et les couloirs ont été relus point par point. Le dossier a été rouvert après « Nouveau projet » : pistes, placements, marqueurs, changement de tonalité et tempo sont revenus comme laissés. Le mix a été corrigé une fois après un premier rendu : le second pic ne dépassait le premier que de 0,7 dB et le lead se lisait enterré à trois endroits, donc deux couloirs de volume ont été ajoutés (batterie, chant) et le chant est passé à L20. Le pack est le dossier du projet tel que l’app l’a enregistré.',
  },
  tested: [
    {
      en: '#1210 verified for the three kinds of preset: searching a name then Enter inserts the preset, not the bare device. Factory: “Round Bass” loads on the bass track, “large h” inserts the Large Hall reverb. Project: “Pièce” inserts the Reverb with its mix. Library: after “Copy to my library” in another project, “pièce” brings the Reverb in with its 35 % mix. Searching “rev” or “filter” still selects the bare device. All the tracks’ sounds were set this way: ten searches, ten Enter',
      fr: '#1210 vérifiée pour les trois sortes de preset : chercher un nom puis Entrée insère le preset, plus le device nu. D’usine : « Round Bass » se charge sur la basse, « large h » insère la Reverb Large Hall. Du projet : « Pièce » insère la Reverb avec son mélange. De la bibliothèque : après « Copier dans ma bibliothèque » dans un autre projet, « pièce » amène la Reverb avec son mélange à 35 %. Chercher « rev » ou « filter » garde la sélection sur le device nu. Tout le son des pistes a été posé ainsi : dix recherches, dix Entrée',
    },
    {
      en: '#1209 verified: a four-bar excerpt re-imported, looped and stretched to 4, 8, 12, 16 and 28 bars says “plays its loop 2, 3, 4 and 7 times” at 108, 116, 127 and 131.5 bpm, and “2 times, then one more part” for 9 bars. At 93 and 77.3 bpm the file is shorter than four bars: the loop end is refused with its reason and the passes counted match the loop that stayed. Enter on the placement says where it is shown and the focus goes to its row',
      fr: '#1209 vérifiée : un extrait de quatre mesures réimporté, bouclé puis allongé à 4, 8, 12, 16 et 28 mesures dit « joue sa boucle 2, 3, 4 et 7 fois » à 108, 116, 127 et 131,5 bpm, et « 2 fois, puis une partie de plus » pour 9 mesures. À 93 et 77,3 bpm le fichier est plus court que quatre mesures : la fin de boucle est refusée avec sa raison et les passes comptées correspondent à la boucle restée. Entrée sur le placement dit où il est montré et le focus va sur sa ligne',
    },
    {
      en: '#1208 verified from 1440 to 700 px. Without the device browser the Level panel keeps its 360 px down to 1150 px (main area 502 px) and floats over the view at 1113 px; with the browser it keeps it at 1440 px (area 496 px, timeline 220 px) and floats from 1300 px. Floating, it is a card at the bottom right and the top of the arrangement stays visible and clickable. No width leaves the main area at zero',
      fr: '#1208 vérifiée de 1440 à 700 px. Sans le Navigateur, le panneau Niveau garde ses 360 px jusqu’à 1150 px (zone principale 502 px) et passe par-dessus à 1113 px ; avec le Navigateur, il les garde à 1440 px (zone 496 px, timeline 220 px) et flotte dès 1300 px. Par-dessus, c’est une carte en bas à droite et le haut de l’arrangement reste visible et cliquable. Plus aucune largeur ne laisse la zone principale à zéro',
    },
    {
      en: '“Measure without” in the Level panel, two rounds of lead checks without exporting (#1185, #1190), then the export without the lead. The lead at −9 dB everywhere read 1.3, 1.2, 0.8, 3.0, 0.9, 1.2 and 0.9 dB over seven stretches: buried at the end of both filter openings and at the start of the second peak. With a volume lane on the lead (−8, −10, −7.5 dB) and the drums 2 dB lower in the first half, the panel read 1.9, 1.8, 1.4, 2.5, 1.3, 1.5 and 1.2 dB, the exports of that state within 0.1 dB (1.88, 1.77, 1.40, 2.40, 1.27, 1.51 and 1.19 dB), and 1.80, 1.69, 1.34, 2.29, 1.20, 1.44 and 1.13 dB on the final render, the lead then moved to L20. The filter opens by one octave, 900 Hz to 1.8 kHz, with no drop in volume. The false ending reads 19 dB below the first peak (−34.0 against −15.0 dBFS RMS) and the second peak 1.1 dB above it; peak −0.30 dBFS, crest factor 16.4 dB',
      fr: '« Mesurer sans » du panneau Niveau, deux tours de contrôle du lead sans exporter (#1185, #1190), puis l’export sans le chant. Le chant à −9 dB partout lisait 1,3, 1,2, 0,8, 3,0, 0,9, 1,2 et 0,9 dB sur sept plages : enterré aux fins des deux ouvertures du filtre et au début du second pic. Avec un couloir de volume sur le chant (−8, −10, −7,5 dB) et la batterie 2 dB plus bas dans la première moitié, le panneau donnait 1,9, 1,8, 1,4, 2,5, 1,3, 1,5 et 1,2 dB, les exports de cet état à 0,1 dB près (1,88, 1,77, 1,40, 2,40, 1,27, 1,51 et 1,19 dB), et 1,80, 1,69, 1,34, 2,29, 1,20, 1,44 et 1,13 dB sur le rendu final, le chant passé alors à L20. Le filtre s’ouvre d’une octave, 900 Hz à 1,8 kHz, sans baisse de volume. La fausse fin se lit 19 dB sous le premier pic (−34,0 contre −15,0 dBFS RMS) et le second pic 1,1 dB au-dessus ; crête −0,30 dBFS, facteur de crête 16,4 dB',
    },
    {
      en: '#1162 confirmed with a new case: the pad set to L20 comes out 0.8 dB louder on the right, and the lead in solo at the centre 1.85 dB louder on the right over bars 81 to 84. With the lead at L20 it stays 1.4 dB on those bars and 0.3 dB over the whole piece',
      fr: '#1162 confirmée avec un cas nouveau : la nappe réglée à L20 sort 0,8 dB plus fort à droite, et le chant en solo au centre 1,85 dB plus fort à droite sur les mesures 81 à 84. Avec le chant à L20 il reste 1,4 dB sur ces mesures et 0,3 dB sur le morceau entier',
    },
  ],
  gaps: [
    {
      en: 'The Reverb at a partial mix leans with the note, enough to reverse a light pan, and no left-right meter shows it: only an export does (#1162, confirmed, waiting for the founder).',
      fr: 'La Reverb à mélange partiel penche selon la note, assez pour inverser un panoramique léger, et aucun vumètre gauche-droite ne le montre : seul un export le fait voir (#1162, confirmée, attend le fondateur).',
    },
    {
      en: 'The starting level of the lead (3 dB under the bass) read buried in three places out of seven; the Level panel made the correction round short, about a minute. A looping or cut placement’s label counts one pass too many with an offset and does not say the offset (#1212, filed by the lead from the run’s notes). Two more small comforts went to #253: F2 does nothing on a key-change marker, which slots in between two markers, and the follow-playhead button is squashed when the main area is 632 px.',
      fr: 'Le niveau de départ du chant (3 dB sous la basse) se lisait enterré à trois endroits sur sept ; le panneau Niveau a rendu le tour de correction court, environ une minute. Le libellé d’un placement coupé à décalage compte une passe de trop et ne dit pas son décalage (#1212, ouverte par le lead d’après les notes du passage). Deux petits conforts de plus sont allés dans #253 : F2 ne fait rien sur un repère de changement de tonalité, qui s’intercale entre deux marqueurs, et le bouton de suivi de la lecture est écrasé quand la zone principale fait 632 px.',
    },
    {
      en: 'Hard to build: a kick that skips the first beat of bar 61 took eight gestures for one beat of silence (place the clip, find it from the piano roll, Escape, Ctrl+G 61.2, Enter, Ctrl+E, Delete). The key change was placed after two clips of the second half were written, so the counter called them “6 out of key” while they were right in their key.',
      fr: 'Pénible à construire : une grosse caisse qui saute le premier temps de la mesure 61 a pris huit gestes pour un temps de silence (poser le clip, le retrouver depuis le piano roll, Échap, Ctrl+G 61.2, Entrée, Ctrl+E, Suppr). Le changement de tonalité a été posé après deux clips de la seconde moitié, et le compteur les disait « 6 hors gamme » alors qu’ils étaient justes dans leur tonalité.',
    },
    {
      en: 'Not tried: a hardware MIDI device, the Boost mode, anything listened to: the weight of the bass at the second peak (it sings higher), the length of the near silence on bar 44 and the stereo sum in mono were left to the ear.',
      fr: 'Non essayé : un périphérique MIDI, le mode Boost, tout ce qui s’écoute : le poids de la basse au second pic (elle chante plus haut), la durée du quasi-silence de la mesure 44 et la somme stéréo en mono sont restés à l’oreille.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7763806296',
  tracks: [
    { name: 'Arp', color: '#f08098' },
    { name: 'Charley', color: '#f18a76' },
    { name: 'Batterie', color: '#ea9356' },
    { name: 'Basse', color: '#d99e3f' },
    { name: 'Nappe', color: '#c1ab3c' },
    { name: 'Chant', color: '#a0b751' },
  ],
  sections: [
    {
      name: {
        en: 'The plucked arpeggio alone on F m, F m, D♭, E♭ behind a closed filter, the hi-hat entering on bar 5',
        fr: 'L’arpège pincé seul sur Fa m, Fa m, Ré♭, Mi♭ derrière un filtre fermé, le charley qui entre à la mesure 5',
      },
      bars: 8,
      parts: 2,
    },
    {
      name: {
        en: 'The kick and the round bass enter (9)',
        fr: 'La grosse caisse et la basse ronde entrent (9)',
      },
      bars: 8,
      parts: 4,
    },
    {
      name: {
        en: 'The clap, the pad and the five-note lead enter (17): the theme',
        fr: 'Le clap, la nappe et le chant de cinq notes entrent (17) : le thème',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The first peak: the arpeggio in sixteenths, B♭ major as the fourth chord of the cycle, the lead’s one F5 on bar 28 and its filter opening an octave; the drums stop two beats early on 32.3 and the lead holds its E♭',
        fr: 'Le premier pic : l’arpège en doubles croches, Si♭ majeur au quatrième accord du cycle, le seul Fa5 du chant à la mesure 28 et son filtre qui s’ouvre d’une octave ; la batterie s’arrête deux temps avant la barre, à 32.3, et le chant tient son Mi♭',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The false ending begins: the bass and the hi-hat leave (35), the arpeggio (36.3), then the pad and the lead (37); the pad’s held F stays alone',
        fr: 'La fausse fin commence : la basse et le charley sortent (35), l’arpège (36.3), puis la nappe et le chant (37) ; le Fa tenu de la nappe reste seul',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The held F alone, fading out to −34 dBFS: almost nothing',
        fr: 'Le Fa tenu seul, qui s’éteint jusqu’à −34 dBFS : presque rien',
      },
      bars: 4,
      parts: 1,
    },
    {
      name: {
        en: 'The second life, in half time on that pedal: the kick (45), the hi-hat (49), the bass and a sparse arpeggio that hints at B♭ minor (53), a clap roll on bar 60',
        fr: 'La seconde vie, en demi-temps sur cette pédale : la grosse caisse (45), le charley (49), la basse et un arpège clairsemé qui laisse entendre Si♭ mineur (53), un roulement de clap à la mesure 60',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'The second peak in B♭ minor, a fourth higher (B♭m, A♭, G♭, Fm, one chord per bar): the bass plays the lead’s theme alone on the first beat (the kick skips 61.1), the hi-hat in sixteenths',
        fr: 'Le second pic en Si♭ mineur, une quarte plus haut (Si♭m, La♭, Sol♭, Fa m, un accord par mesure) : la basse joue seule le thème du chant sur le premier temps (la grosse caisse saute 61.1), le charley en doubles croches',
      },
      bars: 8,
      parts: 5,
    },
    {
      name: {
        en: 'The lead answers in the bass’s gaps (69), its filter closed',
        fr: 'Le chant répond dans les trous de la basse (69), son filtre fermé',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The densest bars: the lead takes the theme two octaves up and its filter opens (77); the third turns major once on bar 80 (an A natural in the lead), the bass drops its last beat, the lead’s one B♭5 on 81',
        fr: 'Les mesures les plus denses : le chant reprend le thème deux octaves plus haut et son filtre s’ouvre (77) ; la tierce devient majeure une seule fois à la mesure 80 (un La naturel au chant), la basse lâche son dernier temps, le seul Si♭5 du chant à la 81',
      },
      bars: 8,
      parts: 7,
    },
    {
      name: {
        en: 'The cut: the bass theme, the drums and the hi-hat alone, stopped dead on the third beat of bar 88',
        fr: 'La coupe : le thème à la basse, la batterie et le charley seuls, arrêtés net au troisième temps de la mesure 88',
      },
      bars: 4,
      beats: 14,
      parts: 3,
    },
  ],
} satisfies JourneyEntry
