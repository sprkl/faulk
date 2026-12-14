import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-14',
  slug: 'ressac',
  title: 'Ressac',
  commit: '785e9bc',
  genre: {
    en: 'Warm, hypnotic instrumental in E minor, then F♯ minor from bar 65, at 120 bpm: two peaks and a long valley. A fast rise (one track every two bars), a first peak on a four-chord cycle, then twenty-eight bars with no kick drum where the pad carries the pulse (its filter beats on the eighth note) while the bass holds one G under moving chords. The second peak has the same six tracks as the first: it is higher because its harmony moves twice as fast, then because everything rises a whole tone. A six-note hook comes back four times, never on the same chords',
    fr: 'Instrumental chaud et hypnotique en Mi mineur, puis Fa♯ mineur dès la mesure 65, à 120 bpm : deux sommets et une longue vallée. Une montée rapide (une piste toutes les deux mesures), un premier sommet sur un cycle de quatre accords, puis vingt-huit mesures sans grosse caisse où la nappe porte la pulsation (son filtre bat à la croche) pendant que la basse tient un seul Sol sous des accords qui bougent. Le second sommet a les mêmes six pistes que le premier : il est plus haut parce que son harmonie va deux fois plus vite, puis parce que tout monte d’un ton. Une accroche de six notes revient quatre fois, jamais sur les mêmes accords',
  },
  bpm: 120,
  key: { tonic: 'E', mode: 'minor' },
  bars: 96,
  duration: 195.1,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'drifting-cycles',
  brief: {
    en: 'Style profile “drifting-cycles”; the imposed form is F12 “Two peaks and a long valley”, 96 bars of 4/4 (#1167). The run tried what the last day had delivered: a block shift of a lane’s selected points in decibels (#1196) and a take recorded with step entry armed (#1197). Three constraints: the hook never changes notes, only the chords under it; the second peak has no more tracks than the first; no kick drum for twenty-eight bars, the bass playing one note. The brief also asked to confirm the known limits (#1162, #1191), to check each lead against the mix with “Measure without” in the Level panel, and to compare the project’s notes with the sheet bar by bar.',
    fr: 'Profil de style « drifting-cycles » ; la forme imposée est F12 « Two peaks and a long valley », 96 mesures de 4/4 (#1167). Le passage a essayé ce que la veille avait livré : le décalage en bloc, en décibels, des points sélectionnés d’un couloir (#1196) et une prise enregistrée avec la saisie pas à pas armée (#1197). Trois contraintes : l’accroche ne change jamais de notes, seuls ses accords changent ; le second sommet n’a pas plus de pistes que le premier ; pas de grosse caisse pendant vingt-huit mesures, la basse ne jouant qu’une note. Le brief demandait aussi de confirmer les limites connues (#1162, #1191), de contrôler chaque lead dans le mix avec « Mesurer sans » du panneau Niveau et de comparer les notes du projet à la fiche mesure par mesure.',
  },
  built: {
    en: 'The thirty-eighth day built through the interface only, and the whole sheet was built: 7 tracks, 28 clips, 45 placements, 410 notes, 8 lanes of 31 points, 14 effects and 1 change of key (F♯ minor at bar 65). The run took eighteen minutes from opening the page to the last read-back, trials included: the 28 clips and their placements in under three minutes, the sounds, the mix and seven lanes in three, three rounds of lead checks in three. The page was driven by batches of gestures sent to a Chromium started by the agent, the shared browser tools having failed on their first call. The saved project’s notes were compared with the sheet before the export and on the final folder: the 21 melodic clips are identical to their blocks, the 7 drum clips were read back hit by hit with their velocities, the 45 placements follow the arrangement, windows included, and the lanes were read back point by point. The sheet differs from the finished track in a few places, reported back into it after measuring: a lane was added (the bass volume, which carried the valley alone), the valley points of the pad went up 2 dB, the hook went up 2.5 dB (it read buried), and three lane segments went from linear to step (a writing error: the sheet slid the filters over twenty-eight bars). Lead check, with “Measure without” and then one export per lead muted, the two agreeing within 0.1 dB: the hook (a square behind a low-pass) adds 1.19 to 1.59 dB over the bars measured, from 1.27 dB at the end of its filter’s opening (900 Hz to 1.6 kHz, 0.83 octave) to 1.47 dB with the filter closed; the lead (sine) adds 1.65 and 1.66 dB over bars 65 to 72 and 73 to 80, the densest of the piece. The hook first read 0.6 to 0.8 dB, buried; its whole volume lane went up by 2 dB in a block, then by 0.5 dB, which is what #1196 is for. Final render: peak −0.30 dBFS, RMS −17.79 dBFS, crest factor 17.5 dB; by section the valley sits 2 to 4 dB under the first peak and the second peak 0.5 then 1.2 dB over it, with the same number of tracks. The saved folder was reopened and read back unchanged; nothing was listened to.',
    fr: 'Trente-huitième jour construit par l’interface seule, et toute la fiche a été construite : 7 pistes, 28 clips, 45 placements, 410 notes, 8 couloirs de 31 points, 14 effets et 1 changement de tonalité (Fa♯ mineur à la mesure 65). Le passage a duré dix-huit minutes, de l’ouverture de la page à la dernière relecture, essais compris : les 28 clips et leurs placements en moins de trois minutes, les sons, le mix et sept couloirs en trois, trois tours de contrôle des leads en trois. La page a été pilotée par lots de gestes envoyés à un Chromium lancé par l’agent, le navigateur partagé ayant échoué dès son premier appel. Les notes du projet enregistré ont été comparées à la fiche avant l’export puis sur le dossier final : les 21 clips mélodiques sont identiques à leur bloc, les 7 clips de batterie ont été relus coup par coup avec leurs vélocités, les 45 placements suivent l’arrangement, fenêtres comprises, et les couloirs ont été relus point par point. La fiche diffère du morceau fini en quelques points, reportés dans la fiche après les mesures : un couloir ajouté (le volume de la basse, qui portait la vallée à elle seule), les points de vallée de la nappe montés de 2 dB, l’accroche montée de 2,5 dB (elle se lisait enterrée), et trois segments de couloirs passés de « linéaire » à « palier » (une erreur d’écriture : la fiche faisait glisser les filtres sur vingt-huit mesures). Contrôle des leads, avec « Mesurer sans » puis un export par lead coupé, les deux d’accord à 0,1 dB près : l’accroche (un carré derrière un passe-bas) ajoute de 1,19 à 1,59 dB sur les mesures contrôlées, 1,27 dB à la fin de l’ouverture de son filtre (900 Hz à 1,6 kHz, 0,83 octave) et 1,47 dB filtre fermé ; le chant (sinus) ajoute 1,65 et 1,66 dB sur les mesures 65 à 72 et 73 à 80, les plus denses du morceau. L’accroche se lisait d’abord à 0,6 à 0,8 dB, enterrée ; tout son couloir de volume est monté de 2 dB en bloc, puis de 0,5 dB, ce pour quoi #1196 existe. Rendu final : crête −0,30 dBFS, RMS −17,79 dBFS, facteur de crête 17,5 dB ; par section la vallée est 2 à 4 dB sous le premier sommet et le second sommet 0,5 puis 1,2 dB au-dessus, avec le même nombre de pistes. Le dossier enregistré a été rouvert et relu inchangé ; rien n’a été écouté.',
  },
  tested: [
    {
      en: 'The block shift of a lane’s points in decibels (#1196), used for real three times. Ctrl+A on a point (“4 points selected”), Up: “4 points raised by 0.5 dB”, the gaps between points kept (−10 / −13 / −10 / −13 became −8 / −11 / −8 / −11 in four presses). Shift+Up raises by 3 dB; at the limit the message says “4 points raised by 3 dB, 2 stopped at 6.0 dB” and the shape is lost, one Undo per press brings it back. In the valley, two points of “Pad › Volume” went from −10 / −9 to −8 / −7 and the other two did not move. Each point of the selection is announced as selected and the field’s help is in the plural. #1193 is closed. What is left, in #253: the History writes the same line for each press, without the amount; after a selection with the mouse the arrows do nothing until the field has been opened',
      fr: 'Le décalage en bloc des points d’un couloir en décibels (#1196), utilisé pour de bon trois fois. Ctrl+A sur un point (« 4 points sélectionnés »), ↑ : « 4 points montés de 0,5 dB », les écarts entre points gardés (−10 / −13 / −10 / −13 sont devenus −8 / −11 / −8 / −11 en quatre appuis). Maj+↑ monte de 3 dB ; à la borne le message dit « 4 points montés de 3 dB, 2 arrêtés à 6.0 dB » et la forme est perdue, un Annuler par appui la rend. Dans la vallée, deux points de « Nappe › Volume » sont passés de −10 / −9 à −8 / −7 et les deux autres n’ont pas bougé. Chaque point de la sélection est annoncé comme sélectionné et l’aide du champ est au pluriel. #1193 est close. Restes, dans #253 : l’Historique écrit la même ligne pour chaque appui, sans la quantité ; après une sélection à la souris les flèches ne font rien tant que le champ n’a pas été ouvert',
    },
    {
      en: 'A take with step entry armed (#1197). Clip “Chant levée” open (1 note), the “Letters write” indicator on, the track armed, Record at bar 93: from the count-in the indicator says “Letters play: take in progress” and the status “Recording: letters play notes and write nothing into the clip.”. One letter during the count-in, two after, then a full stop and a comma: the open clip still has 1 note and the take holds the two notes played after the count-in (E4 0.81 beat, G4 1.21 beat). When it stops: “Recording done: step entry writes notes again.”, the button stays armed. One Undo removes the take. #1192 is closed',
      fr: 'Une prise avec la saisie pas à pas armée (#1197). Clip « Chant levée » ouvert (1 note), témoin « Les lettres écrivent » allumé, piste armée, Enregistrer à la mesure 93 : dès le décompte le témoin dit « Les lettres jouent : prise en cours » et l’état « Enregistrement : les lettres jouent des notes et n’écrivent rien dans le clip. ». Une lettre pendant le décompte, deux après, puis un point et une virgule : le clip ouvert a toujours 1 note et la prise a les deux notes jouées après le décompte (Mi4 0,81 temps, Sol4 1,21 temps). À l’arrêt : « Enregistrement terminé : la saisie pas à pas écrit de nouveau des notes. », le bouton reste armé. Un Annuler retire la prise. #1192 est close',
    },
    {
      en: '“Measure without” in the Level panel, three rounds of lead checks without exporting (#1185, #1190). First round: the hook at 0.6 to 0.8 dB, buried; second, with its lane raised by 2 dB in a block: 1.0 to 1.4 dB; third, 0.5 dB more: 1.2 to 1.6 dB, the exports’ figures within 0.1 dB. In the valley the same panel showed that the held bass carried it alone (4.9 dB without it, 1.7 dB without the pad); a volume lane on the bass and the pad raised in a block turned it round (4.6 dB without the pad)',
      fr: '« Mesurer sans » du panneau Niveau, trois tours de contrôle des leads sans exporter (#1185, #1190). Premier tour : l’accroche à 0,6 à 0,8 dB, enterrée ; deuxième, son couloir monté de 2 dB en bloc : 1,0 à 1,4 dB ; troisième, 0,5 dB de plus : 1,2 à 1,6 dB, les chiffres des exports à 0,1 dB près. Dans la vallée, le même panneau a montré que la basse tenue la portait seule (4,9 dB sans elle, 1,7 dB sans la nappe) ; un couloir de volume sur la basse et la nappe montée en bloc ont inversé les rôles (4,6 dB sans la nappe)',
    },
    {
      en: 'The mouse at a position and the copies. A placement drags (“Moved to bar 89”) and stretches by its edge, Ctrl+wheel zooms, a point of a lane is clicked, Shift+click adds one, dragging a point of the selection moves the whole selection by the same number of dB, a double-click opens the field. The copies a whole tone up (“Place a copy”, Ctrl+A, +2 in Pitch), the key change set before writing, and the linked repeats (sixteen placements in forty seconds) went without a hitch, as did the depth lane of the pad’s LFO',
      fr: 'La souris à une position et les copies. Un placement se glisse (« Déplacé à la mesure 89 ») et s’étire par son bord, Ctrl+molette zoome, un point d’un couloir se clique, Maj+clic en ajoute un, glisser un point de la sélection déplace toute la sélection du même nombre de dB, un double-clic ouvre le champ. Les copies un ton plus haut (« Placer une copie », Ctrl+A, +2 dans Hauteur), le changement de tonalité posé avant d’écrire et les reprises liées (seize placements en quarante secondes) se sont faits sans accroc, comme le couloir de profondeur du LFO de la nappe',
    },
  ],
  gaps: [
    {
      en: 'The Level panel still covers the right of the arrangement and the bottom panel during the rounds of measurement, so it is closed before each touch-up of a lane (#1191, confirmed). The Reverb at a partial mix leans with the note: 0.28 dB to the left over eight bars of a sine lead, from −1.1 to +1.7 dB by two-second slice, 0.6 to 0.7 dB for the pad, up to 4 dB on a sixteenth note, and no left-right meter shows it (#1162, confirmed, no new figure).',
      fr: 'Le panneau Niveau cache toujours la droite de l’arrangement et le panneau du bas pendant les tours de mesure : il est fermé avant chaque retouche de couloir (#1191, confirmée). La Reverb à mélange partiel penche selon la note : 0,28 dB à gauche sur huit mesures d’un lead sinus, de −1,1 à +1,7 dB par tranche de deux secondes, 0,6 à 0,7 dB pour la nappe, jusqu’à 4 dB sur une triple croche, et aucun vumètre gauche-droite ne le montre (#1162, confirmée, pas de chiffre nouveau).',
    },
    {
      en: 'No noise source for a riser and no stacked, detuned lead, two traits of the style profile that were bent before building: the opening of the arpeggio’s filter stands in for the first, a lone square widened by Bloom for the second. No sends and returns: three Reverbs set by hand for two rooms.',
      fr: 'Pas de source de bruit pour une montée ni de lead empilé et désaccordé, deux traits du profil de style pliés avant de construire : l’ouverture du filtre de l’arpège tient lieu du premier, un carré seul élargi par Bloom du second. Pas de départs et retours : trois Reverb réglées à la main pour deux pièces.',
    },
    {
      en: 'Reaching a lane’s points from the keyboard takes six or seven Tab presses from the track’s row, and the count changes from one track to the next; a folded track no longer has a Rec button, so it cannot be armed; dragging a point moves it by 0.7 dB per pixel with no value shown. Five small comforts were added to #253.',
      fr: 'Atteindre les points d’un couloir au clavier demande six ou sept Tab depuis la ligne de la piste, et leur nombre change d’une piste à l’autre ; une piste repliée n’a plus de bouton Rec, donc ne peut pas être armée ; glisser un point le déplace de 0,7 dB par pixel sans afficher la valeur. Cinq petits confort ont été ajoutés à #253.',
    },
    {
      en: 'Not tried: a hardware MIDI device, the Boost mode, anything listened to. Seen once, not reproduced: during the first take (step entry off), a key held 400 ms right after a click in the piano roll left two short notes instead of one; two takes made afterwards had the right lengths. No new issue this day.',
      fr: 'Non essayé : un périphérique MIDI, le mode Boost, tout ce qui s’écoute. Vu une fois, pas reproduit : pendant la première prise (saisie pas à pas éteinte), une touche tenue 400 ms juste après un clic dans le piano roll a laissé deux notes brèves au lieu d’une ; deux prises refaites ensuite avaient les bonnes longueurs. Aucune issue nouvelle ce jour-là.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7692098647',
  tracks: [
    { name: 'Arp', color: '#f08098' },
    { name: 'Basse', color: '#f18a76' },
    { name: 'Nappe', color: '#ea9356' },
    { name: 'Accroche', color: '#d99e3f' },
    { name: 'Chant', color: '#c1ab3c' },
    { name: 'Batterie', color: '#a0b751' },
    { name: 'Charley', color: '#79bf72' },
  ],
  sections: [
    {
      name: {
        en: 'The rise: the arpeggio in eighth notes on E minor with no chord (bars 1 to 12), hi-hat (3), bass (5), kick (7), clap (9), the hook (11), then one held E sus4, the first chord of the piece (13 to 16)',
        fr: 'La montée : l’arpège en croches sur Mi mineur sans accord (mesures 1 à 12), charley (3), basse (5), grosse caisse (7), clap (9), l’accroche (11), puis un seul Mi sus4 tenu, le premier accord du morceau (13 à 16)',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'First peak on a four-chord cycle, one bar each (E m7, C maj7, G add9, D sus4); the kick stops two beats early on bar 28',
        fr: 'Premier sommet sur un cycle de quatre accords, une mesure chacun (Mi m7, Do maj7, Sol add9, Ré sus4) ; la grosse caisse s’arrête deux temps trop tôt à la mesure 28',
      },
      bars: 12,
      parts: 6,
    },
    {
      name: {
        en: 'The valley, first half: no kick drum, the pad carries the pulse (its filter beats on the eighth note), the bass holds one G under C add9, D sus4, G maj7, E m7; the hook returns on bar 37, almost alone',
        fr: 'La vallée, première moitié : pas de grosse caisse, la nappe porte la pulsation (son filtre bat à la croche), la basse tient un seul Sol sous Do add9, Ré sus4, Sol maj7, Mi m7 ; l’accroche revient à la mesure 37, presque seule',
      },
      bars: 16,
      parts: 3,
    },
    {
      name: {
        en: 'The valley, second half: the first arpeggio and the ghost hi-hat come back together (45), its filter opening; the single clap roll in bar 56',
        fr: 'La vallée, seconde moitié : l’arpège du début et le charley fantôme reviennent ensemble (45), son filtre qui s’ouvre ; le seul roulement de clap à la mesure 56',
      },
      bars: 12,
      parts: 6,
    },
    {
      name: {
        en: 'Second peak, first part: the same six tracks as the first, two chords per bar (E m9 G maj7, C maj7 A m7, E m9 B m7, C add9 D sus4); the bass leaves its G on the first beat of 57; a light bar at 64 and the common note A4 laid two beats early',
        fr: 'Second sommet, première partie : les mêmes six pistes que le premier, deux accords par mesure (Mi m9 Sol maj7, Do maj7 La m7, Mi m9 Si m7, Do add9 Ré sus4) ; la basse quitte son Sol sur le premier temps de 57 ; une mesure allégée à la 64 et la note commune La4 posée deux temps plus tôt',
      },
      bars: 8,
      parts: 7,
    },
    {
      name: {
        en: 'Everything rises a whole tone to F♯ minor (65): the same cycle, the sine lead singing the long phrase up to A5',
        fr: 'Tout monte d’un ton en Fa♯ mineur (65) : le même cycle, le chant (un sinus) tenant la longue phrase jusqu’au La5',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'The slow descent: F♯ m9, D maj7, B m7, E sus4, the hook a tone higher, the kick alone to bar 88, then F♯ m9 and a last F♯ sus2 with no third (93)',
        fr: 'La descente lente : Fa♯ m9, Ré maj7, Si m7, Mi sus4, l’accroche un ton plus haut, la grosse caisse seule jusqu’à la mesure 88, puis Fa♯ m9 et un dernier Fa♯ sus2 sans tierce (93)',
      },
      bars: 16,
      parts: 7,
    },
  ],
} satisfies JourneyEntry
