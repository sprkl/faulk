import type { JourneyEntry } from '../types'

export default {
  date: '2026-11-30',
  slug: 'estran',
  title: 'Estran',
  commit: 'ba5c22f',
  genre: {
    en: 'Melodic electronic instrumental whose harmony travels, opened on its peak and stripped back twice',
    fr: 'Instrumental électronique mélodique dont l’harmonie voyage, ouvert sur son sommet et dénudé deux fois',
  },
  bpm: 108,
  key: { tonic: 'A', mode: 'minor' },
  bars: 80,
  duration: 182.3,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'drifting-cycles',
  brief: {
    en: 'The drifting-cycles style profile, and an inverted arc: an “estran” is the strip of shore the sea covers and uncovers. The track opens at high tide, with everything there from the first bar, draws back, returns by another way, rises a whole tone, then draws back for good. A minor, then B minor from bar 49, 108 bpm. Three constraints: the hook is reharmonised, never rewritten, the same twenty notes over two cycles of chords, then one tone higher; that late rise comes after a lightened bar, with one note held across the cut; and the hook has only five notes.',
    fr: 'Le profil de style drifting-cycles, et un arc inversé : l’estran est la bande que la mer couvre puis découvre. Le morceau s’ouvre à marée haute, tout est là dès la première mesure, se retire, revient par un autre chemin, monte d’un ton, puis se retire pour de bon. La mineur, puis Si mineur à partir de la mesure 49, 108 bpm. Trois contraintes : l’accroche est réharmonisée, jamais réécrite, les mêmes vingt notes sur deux cycles d’accords, puis un ton plus haut ; cette hausse tardive vient après une mesure allégée, avec une note tenue à travers la coupure ; et l’accroche n’a que cinq notes.',
  },
  built: {
    en: 'The twenty-sixth day built through the interface only, the whole sheet with nothing left out; the sheet itself gives up the stacked, detuned lead and the filtered noise rise of the profile, which Faulk cannot make. 20 minutes from the first action to the first export, 10 of them for the clips. 7 tracks, 24 clips (324 notes), 4 of them copies transposed up a tone, 60 placements, 20 devices (two of them on the master), 4 automation lanes with 17 points, a key change at bar 49 and 6 section markers. Before publishing, the 20 melodic clips of the saved project were compared with the sheet: 19 match note for note, and the last one holds the same note at the same bar, written as a sixteen-bar pattern in the sheet and as a two-bar clip in the project; the hits of the 4 drum clips match too. The lead check measured the two leads with one export where both are muted. The hook adds 1.7 dB on the peak, 2.2 dB with its filter closed and 1.8 dB at the end of the filter’s opening, bounded to an octave with no volume dip; over the pad alone, joined by the hi-hat from bar 23, it adds 6.9 dB at bars 17–24. The second lead read 1.0 dB at bars 57–64, then 5.7 dB at bars 65–72: two volume lanes brought it to 1.2 and 3.1 dB. Neither goes above the bass fader. The final export: 3:02, with a peak at −0.3 dBFS and −17.3 dBFS RMS. The project was saved and reopened, identical file by file; the .faulkpack was built afterwards from the saved project folder (88 files, none missing), not exported by the app. All of this was measured on the file, not listened to.',
    fr: 'Vingt-sixième jour construit par l’interface seule, la fiche entière sans rien laisser de côté ; la fiche elle-même renonce au lead empilé et désaccordé et à la montée de bruit filtré du profil, que Faulk ne sait pas faire. 20 minutes de la première action au premier export, dont 10 pour les clips. 7 pistes, 24 clips (324 notes), dont 4 copies transposées d’un ton, 60 placements, 20 devices (dont deux sur le master), 4 couloirs d’automation de 17 points, un changement de tonalité à la mesure 49 et 6 marqueurs de section. Avant la publication, les 20 clips mélodiques du projet enregistré ont été comparés à la fiche : 19 sont identiques note à note, et le dernier tient la même note à la même mesure, écrite en motif de seize mesures dans la fiche et en clip de deux mesures dans le projet ; les coups des 4 clips de batterie y correspondent aussi. Le lead check a mesuré les deux leads avec un seul export où ils sont coupés. L’accroche ajoute 1,7 dB au sommet, 2,2 dB filtre fermé et 1,8 dB en fin d’ouverture du filtre, bornée à une octave sans baisse de volume ; sur la nappe seule, que le charley rejoint à la mesure 23, elle ajoute 6,9 dB aux mesures 17–24. Le second lead se lisait à 1,0 dB aux mesures 57–64, puis à 5,7 dB aux mesures 65–72 : deux couloirs de volume l’ont amené à 1,2 et 3,1 dB. Aucun des deux ne dépasse le fader de la basse. L’export final : 3:02, avec une crête à −0,3 dBFS et −17,3 dBFS RMS. Le projet a été enregistré puis rouvert, identique fichier par fichier ; le .faulkpack a été construit ensuite à partir du dossier enregistré (88 fichiers, aucun manquant), non exporté par l’app. Tout cela est mesuré sur le fichier, pas écouté.',
  },
  tested: [
    {
      en: 'The note inspector of the piano roll (#192), tried for the first time: −15 typed once in Velocity takes twenty notes of the track down to 85; in a trial project, Start, Length and Pitch typed too, a value out of range limited with a message, and a wrong one kept in its field with the way to write it',
      fr: 'L’inspecteur de notes du piano roll (#192), essayé pour la première fois : −15 tapé une fois dans Vélocité fait passer vingt notes du morceau à 85 ; dans un projet d’essai, Début, Longueur et Hauteur tapés aussi, une valeur hors limites bornée avec un message, et une saisie fausse gardée dans son champ avec le mode d’emploi',
    },
    {
      en: 'Coloured section markers and their list (#194): six markers, three coloured, that follow an insertion of bars and come back with the reopened project; in a trial project, a marker dragged on the ruler',
      fr: 'Les marqueurs de section colorés et leur liste (#194) : six marqueurs, dont trois colorés, qui suivent une insertion de mesures et reviennent avec le projet rouvert ; dans un projet d’essai, un marqueur glissé sur la règle',
    },
    {
      en: 'Folding the tracks (#198): the seven tracks on one line each, then one unfolded, and the named heights',
      fr: 'Le repli des pistes (#198) : les sept pistes sur une ligne chacune, puis une dépliée, et les hauteurs nommées',
    },
    {
      en: 'The loop of an audio clip set in the interface (#1008), in a trial project: placed and lengthened to four bars, the exported audio repeats the looped half of the file and never plays the other',
      fr: 'La boucle d’un clip audio réglée dans l’interface (#1008), dans un projet d’essai : placé et allongé à quatre mesures, l’audio exporté répète la moitié bouclée du fichier et ne joue jamais l’autre',
    },
    {
      en: 'Insert bars before a key change (#962): four bars inserted at 41 move the change from 49 to 53, and one undo puts it back',
      fr: 'Insérer des mesures avant un changement de tonalité (#962) : quatre mesures insérées à 41 déplacent le changement de 49 à 53, et un seul Annuler le remet',
    },
  ],
  gaps: [
    {
      en: 'After a marker is coloured, renamed or reached from the list, the focus falls on the page: no key acts on the marker until the next click (#1051).',
      fr: 'Après la couleur, le renommage ou « Aller à un marqueur… », le focus tombe sur la page : plus aucune touche n’agit sur le marqueur jusqu’au clic suivant (#1051).',
    },
    {
      en: 'The level of a range of bars cannot be read in the interface without an export: four exports for two leads and two rounds (#201).',
      fr: 'Le niveau d’une plage de mesures ne se lit pas dans l’interface sans export : quatre exports pour deux leads et deux tours (#201).',
    },
    {
      en: 'Two automation lanes with the same label do not say which track they belong to (#253).',
      fr: 'Deux couloirs d’automation de même libellé ne disent pas à quelle piste ils appartiennent (#253).',
    },
    {
      en: 'The note inspector’s row takes 29 px of the piano roll even with no note selected, 11% of the note area at 1440 × 900 (#253).',
      fr: 'La rangée de l’inspecteur prend 29 px du piano roll même sans note sélectionnée, 11 % de la zone des notes à 1440 × 900 (#253).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7273018814',
  tracks: [
    { name: 'Accroche', color: '#d99e3f' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#c1ab3c' },
    { name: 'Basse', color: '#6bafff' },
    { name: 'Nappe', color: '#b299f3' },
    { name: 'Arp', color: '#00c5b7' },
    { name: 'Voix', color: '#3bb9ed' },
  ],
  sections: [
    { name: { en: 'The peak, from the first bar', fr: 'Le sommet, dès la première mesure' }, bars: 16, parts: 6 },
    { name: { en: 'Stripped back to the pad and the hook', fr: 'Dénudé, la nappe et l’accroche' }, bars: 8, parts: 3 },
    { name: { en: 'The bass holds one note under four chords', fr: 'La basse tient une note sous quatre accords' }, bars: 16, parts: 6 },
    { name: { en: 'The second peak, on other chords', fr: 'Le second sommet, sur d’autres accords' }, bars: 8, parts: 7 },
    { name: { en: 'The rise, a whole tone up', fr: 'La hausse d’un ton' }, bars: 8, parts: 7 },
    { name: { en: 'The long phrase, as the parts leave', fr: 'La longue phrase, pendant que les parties sortent' }, bars: 16, parts: 5 },
    { name: { en: 'The last voice, with the pad', fr: 'La dernière voix, avec la nappe' }, bars: 8, parts: 2 },
  ],
} satisfies JourneyEntry
