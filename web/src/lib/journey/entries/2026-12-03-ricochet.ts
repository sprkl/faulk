import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-03',
  slug: 'ricochet',
  title: 'Ricochet',
  commit: '87147be',
  genre: {
    en: 'Playful, syncopated two-step electronic instrumental, in which two groups ask and answer before they speak together',
    fr: 'Instrumental électronique en deux-temps syncopé et joueur, où deux groupes questionnent et répondent avant de parler ensemble',
  },
  bpm: 140,
  key: { tonic: 'F', mode: 'major' },
  bars: 72,
  duration: 128.6,
  model: 'Claude Fable',
  skills: ['music-producer'],
  brief: {
    en: 'No style profile, and a genre, tempo and key far from the two days before: a “ricochet” is the stone that skips from one bank to the other. The chords and the lead ask a question, the drums and the bass answer, and in the end they speak together. F major, with the chords of B♭ major at bars 17–24, 140 bpm. Three constraints: the lead and the bass never play together before bar 49; the lead has only five notes; and no snare, no crash, no noise rise, so the seams are made of silences.',
    fr: 'Aucun profil de style, et un genre, un tempo et une tonalité loin des deux jours précédents : un ricochet, le caillou qui rebondit d’une rive à l’autre. Les accords et le lead posent une question, la batterie et la basse répondent, et à la fin ils parlent ensemble. Fa majeur, avec les accords de Si♭ majeur aux mesures 17–24, 140 bpm. Trois contraintes : jamais le lead et la basse ensemble avant la mesure 49 ; un lead de cinq notes seulement ; ni caisse claire, ni crash, ni montée de bruit, si bien que les coutures se font par des silences.',
  },
  built: {
    en: 'The twenty-seventh day built through the interface only, the whole sheet with nothing left out. 27 minutes from the first action to the first export, 4 of them lost when another agent took over the shared browser tab; the draft brought everything back. 9 tracks, 20 clips (381 notes), 3 of them on a track copied with Duplicate, 73 placements, 22 devices (two of them on the master), 4 automation lanes with 18 points and 6 section markers. Before publishing, the 13 melodic clips of the saved project were compared with the sheet: 13 match note for note, and the hits of the 4 drum clips match too. The lead check measured the lead with an export where it is muted, over three rounds and six exports. At the first round the lead added 9.5 to 11.1 dB over the chords alone; with the chords raised and a stepped volume lane on the lead, it adds 3.4 to 3.8 dB on the call sections and 1.25 to 2.1 dB on the dense ones, filter closed and at the end of its opening, bounded to an octave with no volume dip, and it stays 2.5 dB under the bass fader. The final export: 2:08 with its tail, with a peak at −0.3 dBFS and −18.3 dBFS RMS. The project was saved and reopened, identical file by file; the .faulkpack was built afterwards from the saved project folder (86 files, none missing), not exported by the app. All of this was measured on the file, not listened to.',
    fr: 'Vingt-septième jour construit par l’interface seule, la fiche entière sans rien laisser de côté. 27 minutes de la première action au premier export, dont 4 perdues quand un autre agent a pris l’onglet du navigateur partagé ; le brouillon a tout rendu. 9 pistes, 20 clips (381 notes), dont 3 sur une piste copiée par Dupliquer, 73 placements, 22 devices (dont deux sur le master), 4 couloirs d’automation de 18 points et 6 marqueurs de section. Avant la publication, les 13 clips mélodiques du projet enregistré ont été comparés à la fiche : 13 sont identiques note à note, et les coups des 4 clips de batterie y correspondent aussi. Le lead check a mesuré le lead avec un export où il est coupé, en trois tours et six exports. Au premier tour, le lead ajoutait 9,5 à 11,1 dB aux seuls accords ; avec les accords remontés et un couloir de volume en paliers sur le lead, il ajoute 3,4 à 3,8 dB sur les sections d’appel et 1,25 à 2,1 dB sur les sections denses, filtre fermé et en fin d’ouverture, bornée à une octave sans baisse de volume, et il reste 2,5 dB sous le fader de la basse. L’export final : 2:08 avec la queue, une crête à −0,3 dBFS et −18,3 dBFS RMS. Le projet a été enregistré puis rouvert, identique fichier par fichier ; le .faulkpack a été construit ensuite à partir du dossier enregistré (86 fichiers, aucun manquant), non exporté par l’app. Tout cela est mesuré sur le fichier, pas écouté.',
  },
  tested: [
    {
      en: 'Section markers driven by the keyboard alone (#1051): after renaming, colouring or “Go to marker…” the marker keeps the focus, so six markers are named in one stretch with F2, the name, Enter and Tab; after Delete the focus moves to the neighbour',
      fr: 'Les marqueurs de section menés au clavier seul (#1051) : après le renommage, la couleur ou « Aller à un marqueur… », le marqueur garde le focus, si bien que six marqueurs se nomment d’un trait avec F2, le nom, Entrée et Tab ; après Suppr, le focus passe au voisin',
    },
    {
      en: 'Delete on a marker of the ruler with all 73 placements selected (#1055): only the marker goes, the placements and the automation points stay',
      fr: 'Suppr sur un marqueur de la règle avec les 73 placements sélectionnés (#1055) : seul le marqueur part, les placements et les points d’automation restent',
    },
    {
      en: 'The note inspector at work in the song (#192): +5 typed once in Pitch transposes a copy of the lead (16 notes) and of the chords (36 notes) up a fourth, and a phrase ending is rewritten by typing the note names',
      fr: 'L’inspecteur de notes au travail dans le morceau (#192) : +5 tapé une fois dans Hauteur monte d’une quarte une copie du lead (16 notes) et des accords (36 notes), et une fin de phrase se réécrit en tapant le nom des notes',
    },
    {
      en: 'Folding the tracks to isolate one automation lane among nine tracks (#198), and the folded state back with the reopened project',
      fr: 'Le repli des pistes pour isoler un couloir d’automation parmi neuf pistes (#198), et l’état replié rendu avec le projet rouvert',
    },
    {
      en: 'Snapping per view (#194): the arrangement switched from beat to bar and back while the piano roll stayed on Auto, both kept with the reopened project',
      fr: 'L’aimantation par vue (#194) : l’arrangement passé du temps à la mesure et retour pendant que le piano roll restait sur Auto, les deux gardés avec le projet rouvert',
    },
  ],
  gaps: [
    {
      en: 'The level of a range of bars cannot be read in the interface without an export: six exports for one lead and three rounds, and the first round’s lead, 10 dB over its chords, showed nowhere on screen (#201).',
      fr: 'Le niveau d’une plage de mesures ne se lit pas dans l’interface sans export : six exports pour un seul lead et trois tours, et le lead du premier tour, 10 dB au-dessus de ses accords, ne se voyait nulle part à l’écran (#201).',
    },
    {
      en: 'Each marker of the ruler is its own Tab stop: with seven markers, eight presses of Tab from the timeline to reach a placement, and the arrow keys do not move from one marker to the next (#1060).',
      fr: 'Chaque marqueur de la règle est un arrêt de tabulation : avec sept marqueurs, huit Tab depuis la timeline pour atteindre un placement, et les flèches ne passent pas d’un marqueur au suivant (#1060).',
    },
    {
      en: 'Correcting a point of a volume lane takes four gestures, sixteen for the lead’s four steps (#253).',
      fr: 'Corriger un point d’un couloir de volume prend quatre gestes, seize pour les quatre paliers du lead (#253).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7369322125',
  tracks: [
    { name: 'Appel', color: '#d99e3f' },
    { name: 'Accords G', color: '#6bafff' },
    { name: 'Accords D', color: '#3bb9ed' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#c1ab3c' },
    { name: 'Perc', color: '#a0b751' },
    { name: 'Basse', color: '#b299f3' },
    { name: 'Cloche', color: '#4ac495' },
    { name: 'Nappe', color: '#00c5b7' },
  ],
  sections: [
    { name: { en: 'The first call, chords and lead', fr: 'Le premier appel, accords et lead' }, bars: 8, parts: 3 },
    { name: { en: 'The answer, drums and bass alone', fr: 'La réponse, batterie et basse seules' }, bars: 8, parts: 4 },
    { name: { en: 'The call again, a fourth higher', fr: 'L’appel encore, une quarte plus haut' }, bars: 8, parts: 4 },
    { name: { en: 'The longer answer, with the bell', fr: 'La réponse plus longue, avec la cloche' }, bars: 12, parts: 6 },
    { name: { en: 'Call and answer every two bars, then the hocket', fr: 'Appel et réponse toutes les deux mesures, puis le hoquet' }, bars: 16, parts: 10 },
    { name: { en: 'Together at last, then thinning out', fr: 'Enfin ensemble, puis l’éclaircie' }, bars: 20, parts: 8 },
  ],
} satisfies JourneyEntry
