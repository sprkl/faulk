import type { JourneyEntry } from '../types'

export default {
  date: '2026-11-29',
  slug: 'crue',
  title: 'Crue',
  commit: 'f3c8d65',
  genre: {
    en: 'Dark, warm electronic instrumental carried by the low end, one long crescendo that ends on a held chord',
    fr: 'Instrumental électronique sombre et chaud, porté par le grave, un seul long crescendo qui finit sur un accord tenu',
  },
  bpm: 112,
  key: { tonic: 'B', mode: 'minor' },
  bars: 96,
  duration: 208.3,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'morzak',
  brief: {
    en: 'The morzak style profile, and a single long crescendo: a “crue” is a flood, water that rises without going back down. One ostinato, very low at first, grows through its subdivision, its filter and its harmony: quarter notes on two chords in B minor, eighths when the E minor chord becomes major, then sixteenths. Bar 64 lasts two beats, so that the plateau arrives two beats early. There the two chords become four, the bass stepping down one degree a bar, and a single chord switches its third to B major, at bar 85. At bar 89 everything stops on a held B minor chord. 112 bpm. Three constraints: the richer chords for the peak only; the arpeggio changes section by section; and nothing enters after bar 33.',
    fr: 'Le profil de style morzak, et un seul long crescendo : une crue, l’eau qui monte sans redescendre. Un ostinato, très bas au début, grossit par sa subdivision, son filtre et son harmonie : des noires sur deux accords en Si mineur, des croches quand l’accord de Mi mineur devient majeur, puis des doubles croches. La mesure 64 ne dure que deux temps, pour que le plateau arrive deux temps trop tôt. Là, les deux accords deviennent quatre, la basse descendant d’un degré par mesure, et un seul accord change de tierce, en Si majeur, à la mesure 85. À la mesure 89, tout s’arrête sur un accord tenu de Si mineur. 112 bpm. Trois contraintes : les accords plus riches pour le sommet seulement ; l’arpège change de section en section ; et plus rien n’entre après la mesure 33.',
  },
  built: {
    en: 'The twenty-fifth day built through the interface only, the whole sheet with no exception, including the bar of 2/4 at 64, made with two time signature changes (#990). 19 minutes from the first action to the first export, 10 of them for the notes and the placements. 6 tracks, 21 clips (451 notes), 25 placements, 19 devices (two of them on the master), 8 automation lanes with 30 points. Before publishing, the 17 melodic clips of the saved project were compared with the sheet: 17 out of 17 right, and the hits of the 4 drum clips match it too. The first render had no crescendo: from bar 17 to bar 88 it read between −15.8 and −15.3 dBFS RMS. Three volume lanes, on the drums, the bass and the lead, made the level rise: −31.9, −24.4, −19.4, −17.6, −16.2, −15.6, then −15.3 dBFS RMS on the plateau. The lead check measured the single lead with an export where it is muted: it adds 2.2 dB with its filter closed, 1.1 dB at the end of the filter’s opening, bounded to an octave with no volume dip, and 1.2 dB on the plateau. The first two rounds had 0.6 and 0.98 dB at the end of that opening. It stays below the bass fader, by 2 dB on the plateau and 1.5 dB at bar 64. The final export: 3:28, with a peak at −0.3 dBFS and −17.6 dBFS RMS. The project was saved and reopened, identical file by file; the .faulkpack was built afterwards from the saved project folder (83 files, none missing), not exported by the app. The MIDI file comes from the sheet, whose notation only knows 4/4: its bar 64 keeps two empty beats. All of this was measured on the file, not listened to.',
    fr: 'Vingt-cinquième jour construit par l’interface seule, la fiche entière sans exception, y compris la mesure de 2/4 à 64, faite avec deux changements de signature (#990). 19 minutes de la première action au premier export, dont 10 pour les notes et les placements. 6 pistes, 21 clips (451 notes), 25 placements, 19 devices (dont deux sur le master), 8 couloirs d’automation de 30 points. Avant la publication, les 17 clips mélodiques du projet enregistré ont été comparés à la fiche : 17 sur 17 justes, et les coups des 4 clips de batterie y correspondent aussi. Le premier rendu n’avait pas de crescendo : de la mesure 17 à la mesure 88, il se lisait entre −15,8 et −15,3 dBFS RMS. Trois couloirs de volume, sur la batterie, la basse et le lead, ont fait monter le niveau : −31,9, −24,4, −19,4, −17,6, −16,2, −15,6, puis −15,3 dBFS RMS au plateau. Le lead check a mesuré le seul lead avec un export où il est coupé : il ajoute 2,2 dB filtre fermé, 1,1 dB en fin d’ouverture du filtre, bornée à une octave sans baisse de volume, et 1,2 dB au plateau. Les deux premiers tours donnaient 0,6 et 0,98 dB en fin d’ouverture. Il reste sous le fader de la basse, de 2 dB au plateau et de 1,5 dB à la mesure 64. L’export final : 3:28, avec une crête à −0,3 dBFS et −17,6 dBFS RMS. Le projet a été enregistré puis rouvert, identique fichier par fichier ; le .faulkpack a été construit ensuite à partir du dossier enregistré (83 fichiers, aucun manquant), non exporté par l’app. Le fichier MIDI vient de la fiche, dont la notation ne connaît que le 4/4 : sa mesure 64 garde deux temps vides. Tout cela est mesuré sur le fichier, pas écouté.',
  },
  tested: [
    {
      en: 'A time signature change at a bar (#990), tried for the first time: a bar of 2/4 in the song, after which “Lengthen to…”, “Go to…”, the counter and the export of a few bars count right; then, in a trial project, a change moved, removed and undone, and a refusal that names the bar in the way',
      fr: 'Un changement de signature à une mesure (#990), essayé pour la première fois : une mesure de 2/4 dans le morceau, après laquelle « Allonger jusqu’à… », « Aller à… », le compteur et l’export de quelques mesures comptent juste ; puis, dans un projet d’essai, un changement déplacé, retiré et annulé, et un refus qui nomme la mesure gênante',
    },
    {
      en: 'Editing inside a 6/8 section of a 4/4 project, in a trial project: the piano roll counts six beats (#981), Alt+→ moves a placement by one bar of 6/8 (#1000), and the free cursor steps bar by bar across the change (#1003)',
      fr: 'Éditer dans une section en 6/8 d’un projet en 4/4, dans un projet d’essai : le piano roll compte six temps (#981), Alt+→ déplace un placement d’une mesure de 6/8 (#1000), et le curseur libre avance de mesure en mesure à travers le changement (#1003)',
    },
    {
      en: 'A scene sent to the arrangement as a whole section (#987), in a trial project: two placements of one length, left selected, then both lengthened by a single “Lengthen to…” and put back by one Undo',
      fr: 'Une scène envoyée dans l’arrangement comme une section entière (#987), dans un projet d’essai : deux placements de même longueur, laissés sélectionnés, puis allongés ensemble par un seul « Allonger jusqu’à… » et remis par un seul Annuler',
    },
  ],
  gaps: [
    {
      en: '“Insert bars…” does not move the time signature changes: four bars inserted at 41 leave the bar of 2/4 at 64 while the music moves to 68, with no message (#962).',
      fr: '« Insérer des mesures… » ne déplace pas les changements de signature : quatre mesures insérées à 41 laissent la mesure de 2/4 à 64 alors que la musique passe à 68, sans message (#962).',
    },
    {
      en: 'The loop of an audio clip cannot be set anywhere in the interface, so what a looped clip does in a section (#996) could not be tried (#1008).',
      fr: 'La boucle d’un clip audio ne se règle nulle part dans l’interface : ce que fait un clip bouclé dans une section (#996) n’a pas pu être essayé (#1008).',
    },
    {
      en: 'The mark of a time signature change loses focus after Alt+→: the second press does nothing (#964).',
      fr: 'Le repère d’un changement de signature perd le focus après Alt+→ : le second appui ne fait rien (#964).',
    },
    {
      en: 'The level of a section can only be read after an export: six exports for one lead and three rounds (#1005).',
      fr: 'Le niveau d’une section ne se lit qu’après un export : six exports pour un lead et trois tours (#1005).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7255735651',
  tracks: [
    { name: 'Ost', color: '#f08098' },
    { name: 'Basse', color: '#f18a76' },
    { name: 'Nappe', color: '#ea9356' },
    { name: 'Chant', color: '#d99e3f' },
    { name: 'Batterie', color: '#c1ab3c' },
    { name: 'Charley', color: '#a0b751' },
  ],
  sections: [
    { name: { en: 'The ostinato in quarter notes', fr: 'L’ostinato en noires' }, bars: 8, parts: 2 },
    { name: { en: 'The bass comes in', fr: 'La basse entre' }, bars: 8, parts: 3 },
    { name: { en: 'The kick drum and the song', fr: 'La grosse caisse et le chant' }, bars: 16, parts: 5 },
    { name: { en: 'In eighth notes, the pad behind', fr: 'En croches, la nappe derrière' }, bars: 16, parts: 6 },
    { name: { en: 'In sixteenths, up to the bar of 2/4', fr: 'En doubles croches, jusqu’à la mesure de 2/4' }, bars: 16, beats: 62, parts: 6 },
    { name: { en: 'The plateau, on four chords', fr: 'Le plateau, sur quatre accords' }, bars: 20, parts: 6 },
    { name: { en: 'The chord that turns major', fr: 'L’accord qui passe en majeur' }, bars: 4, parts: 6 },
    { name: { en: 'The stop, on a held chord', fr: 'L’arrêt, sur un accord tenu' }, bars: 8, parts: 4 },
  ],
} satisfies JourneyEntry
