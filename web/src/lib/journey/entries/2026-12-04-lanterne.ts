import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-04',
  slug: 'lanterne',
  title: 'Lanterne',
  commit: '70b0da4',
  genre: {
    en: 'Dark, warm night-time electronic instrumental: one loop that climbs through its sounds, breaks once and comes back in another colour',
    fr: 'Instrumental électronique sombre et chaud, nocturne : une boucle qui monte par ses sons, se coupe une fois et revient d’une autre couleur',
  },
  bpm: 118,
  key: { tonic: 'F', mode: 'minor' },
  bars: 64,
  duration: 134.3,
  model: 'Claude Fable',
  style: 'morzak',
  skills: ['music-producer'],
  brief: {
    en: 'A lantern carried through the dark: the same flame all along, which goes out once and lights up again in another colour. F minor, dorian in the first loop (F minor 7 and B♭ major), then a loop that turns its tonic from major to minor (F, F minor, D♭, E♭), 118 bpm. Three constraints: two chord cycles that take turns by section over a groove that never changes; in the first 28 bars no note changes except the voice, only the automation lanes make the loop climb; and a single interruption, the loop cut in the middle of bar 28, nothing else stops.',
    fr: 'Une lanterne qu’on porte dans le noir : la même flamme tout le long, qui s’éteint une fois et se rallume d’une autre couleur. Fa mineur, dorien dans la première boucle (Fa m7 et Si♭ majeur), puis une boucle dont la tonique passe de majeur à mineur (Fa, Fa m, Ré♭, Mi♭), 118 bpm. Trois contraintes : deux cycles d’accords qui alternent par section sur un groove qui ne change jamais ; dans les 28 premières mesures, aucune note ne change sauf le chant, seuls les couloirs d’automation font monter la boucle ; et une seule interruption, la boucle coupée au milieu de la mesure 28, rien d’autre ne s’arrête.',
  },
  built: {
    en: 'The twenty-eighth day built through the interface only, the whole sheet with nothing left out, in 13 minutes from the first action to the end of the build. 6 tracks, 14 clips (332 notes, 268 of them typed in step entry and 64 by a transposed copy), 16 placements, 16 devices, 7 automation lanes with 26 points and 8 section markers. Before publishing, the 12 melodic clips of the saved project were compared with the sheet: 12 match note for note, and the hits of the 2 drum clips match too. The lead check compared the song with and without the voice, over three rounds: the voice adds 1.1 to 1.7 dB on the dense sections, filter closed and at the end of its openings, bounded to an octave with no volume dip, 3.0 dB in the break where it plays alone with the pad, and it stays 3 dB under the bass fader. The new Level panel gave the same figures as the exports for the whole song (1.2 dB against 1.23 dB). Left and right differ by 0.2 dB over the whole song. The final export: 2:14 with its tail, a peak at −0.3 dBFS and −15.9 dBFS RMS. The project was saved and reopened, identical file by file; the .faulkpack was built afterwards from the saved project folder (65 files, none missing), not exported by the app. All of this was measured on the file, not listened to.',
    fr: 'Vingt-huitième jour construit par l’interface seule, la fiche entière sans rien laisser de côté, en 13 minutes de la première action à la fin de la construction. 6 pistes, 14 clips (332 notes, dont 268 tapées en saisie pas à pas et 64 par une copie transposée), 16 placements, 16 devices, 7 couloirs d’automation de 26 points et 8 marqueurs de section. Avant la publication, les 12 clips mélodiques du projet enregistré ont été comparés à la fiche : 12 sont identiques note à note, et les coups des 2 clips de batterie y correspondent aussi. Le lead check a comparé le morceau avec et sans le chant, en trois tours : le chant ajoute 1,1 à 1,7 dB sur les sections denses, filtre fermé et en fin d’ouverture, bornée à une octave sans baisse de volume, 3,0 dB dans la rupture où il joue seul avec la nappe, et il reste 3 dB sous le fader de la basse. Le nouveau panneau Niveau a donné les mêmes chiffres que les exports pour le morceau entier (1,2 dB contre 1,23 dB). La gauche et la droite diffèrent de 0,2 dB sur tout le morceau. L’export final : 2:14 avec la queue, une crête à −0,3 dBFS et −15,9 dBFS RMS. Le projet a été enregistré puis rouvert, identique fichier par fichier ; le .faulkpack a été construit ensuite à partir du dossier enregistré (65 fichiers, aucun manquant), non exporté par l’app. Tout cela est mesuré sur le fichier, pas écouté.',
  },
  tested: [
    {
      en: 'The Level panel (#201): Alt+Shift+M reads the peak and RMS of the whole song in about 5 seconds, then “Measure again” with the voice muted gives the difference, within 0.05 dB of two exports',
      fr: 'Le panneau Niveau (#201) : Alt+Maj+M lit la crête et le RMS du morceau entier en 5 secondes environ, puis « Mesurer à nouveau » avec le chant coupé donne l’écart, à 0,05 dB près de celui de deux exports',
    },
    {
      en: 'Correcting an automation point in one gesture (#1075): Enter on the point, +1 shifts it, −13 dB sets it, and one Undo puts it back with the focus kept',
      fr: 'Corriger un point d’automation en un geste (#1075) : Entrée sur le point, +1 le décale, −13 dB le fixe, et un seul Annuler le remet en gardant le focus',
    },
    {
      en: 'Automation lanes named after their track (#1072) and the ruler walked with the arrow keys, Home and End as one Tab stop (#1060)',
      fr: 'Les couloirs d’automation nommés d’après leur piste (#1072) et la règle parcourue aux flèches, Début et Fin, en un seul arrêt de tabulation (#1060)',
    },
    {
      en: 'Five ordinary gestures undone, among them changing a track’s instrument: the saved folder is the same before and after, except the selected track and the folded state. The out-of-rule cases the day’s undo fixes aim at cannot be reached from the interface and were not tested',
      fr: 'Cinq gestes ordinaires défaits, dont le changement d’instrument d’une piste : le dossier enregistré est le même avant et après, sauf la piste sélectionnée et l’état replié. Les cas hors des règles que visent les correctifs d’annulation du jour ne s’atteignent pas par l’interface et n’ont pas été testés',
    },
  ],
  gaps: [
    {
      en: 'The Level panel measures a range of bars only when it is drawn with the mouse on the ruler, and Alt+Shift+M does nothing from the mixer: the lead check section by section still went through exports (#1087).',
      fr: 'Le panneau Niveau ne mesure une plage de mesures que si elle est tracée à la souris sur la règle, et Alt+Maj+M ne fait rien depuis le mixeur : le lead check section par section est encore passé par des exports (#1087).',
    },
    {
      en: 'The Reverb leans to one side on a held chord from a centred mono track: the right channel 3.7 dB louder during the hold, more in the tail; the pad was panned left to compensate (#1089).',
      fr: 'La Reverb penche d’un côté sur un accord tenu venu d’une piste mono centrée : le canal droit 3,7 dB plus fort pendant la tenue, plus encore dans la queue ; la nappe a été décalée à gauche pour compenser (#1089).',
    },
    {
      en: 'On a volume lane, −9 typed on a point at −10 dB lowers it to −19 dB, while the same text sets the value when the point is created (#1088).',
      fr: 'Sur un couloir de volume, −9 tapé sur un point à −10 dB le baisse à −19 dB, alors que le même texte fixe la valeur à la création du point (#1088).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7423998566',
  tracks: [
    { name: 'Basse', color: '#6bafff' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#c1ab3c' },
    { name: 'Arp', color: '#00c5b7' },
    { name: 'Nappe', color: '#b299f3' },
    { name: 'Chant', color: '#d99e3f' },
  ],
  sections: [
    { name: { en: 'The loop, everything there from the first bar', fr: 'La boucle, tout est là dès la première mesure' }, bars: 8, parts: 5 },
    { name: { en: 'The voice comes in', fr: 'Le chant entre' }, bars: 8, parts: 6 },
    { name: { en: 'The filters open, cut mid-bar', fr: 'Les filtres s’ouvrent, coupé en pleine mesure' }, bars: 12, parts: 6 },
    { name: { en: 'The break, one chord held', fr: 'La rupture, un accord tenu' }, bars: 4, parts: 2 },
    { name: { en: 'The loop back, reharmonised, without the voice', fr: 'La boucle revient réharmonisée, sans le chant' }, bars: 4, parts: 5 },
    { name: { en: 'The voice says the turn', fr: 'Le chant dit la bascule' }, bars: 8, parts: 6 },
    { name: { en: 'The arpeggio an octave higher, then the drums leave', fr: 'L’arpège une octave plus haut, puis la batterie sort' }, bars: 16, parts: 6 },
    { name: { en: 'Stopped mid-phrase', fr: 'Arrêt en pleine phrase' }, bars: 4, parts: 4 },
  ],
} satisfies JourneyEntry
