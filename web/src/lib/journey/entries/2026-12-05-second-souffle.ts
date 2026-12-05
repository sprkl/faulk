import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-05',
  slug: 'second-souffle',
  title: 'Second souffle',
  commit: '8665c8e',
  genre: {
    en: 'Melodic, bright electronic instrumental: a short climb that dissolves into one note, four empty bars, then a restart in half-time and a true peak a tone higher',
    fr: 'Instrumental électronique mélodique et clair : une courte montée qui se dissout en une note, quatre mesures vides, puis une relance en demi-temps et un vrai sommet un ton plus haut',
  },
  bpm: 122,
  key: { tonic: 'D', mode: 'major' },
  bars: 87,
  duration: 172.3,
  model: 'Claude Fable',
  style: 'drifting-cycles',
  skills: ['music-producer'],
  brief: {
    en: 'A song that goes out on a single note, and that note starts it again: slower first, then a tone higher. D major up to bar 60, E major from bar 61 (the key change is in the project), 122 bpm, 88 bars on the sheet. Three constraints: a pedal under moving chords, the bass leaving its A only on the first beat of the peak; a late rise of a tone with a note held through it (the voice’s B, bars 59 to 62); and a hook that never changes notes, eight notes on five pitches, only the chords under it, its pitch and its place (in the bass from bar 61) change.',
    fr: 'Un morceau qui s’éteint sur une seule note, et que cette note fait repartir : plus lentement d’abord, puis un ton plus haut. Ré majeur jusqu’à la mesure 60, Mi majeur à partir de la mesure 61 (le changement de tonalité est dans le projet), 122 bpm, 88 mesures sur la fiche. Trois contraintes : une pédale sous des accords qui bougent, la basse ne quittant son La qu’au premier temps du sommet ; une levée tardive d’un ton avec une note tenue à travers (le Si de la voix, mesures 59 à 62) ; et une accroche qui ne change jamais de notes, huit notes sur cinq hauteurs, seuls changent les accords dessous, sa hauteur et sa place (à la basse dès la mesure 61).',
  },
  built: {
    en: 'The twenty-ninth day built through the interface only: the whole sheet, in 20 minutes from the first action (10:48) to the end of the automation lanes (11:08), then 5 minutes of lead check in the Level panel and 2 for the two exports. 7 tracks, 27 clips, 28 placements, 266 notes (193 melodic, 73 drums), 22 devices (20 on tracks, 2 on the master), 6 automation lanes with 27 points and one key change; no section markers this time. The sheet plans 88 bars and 2:53; the file lasts 2:52 (87.6 bars at 122 bpm), the cut is at bar 86, so the entry gives 87. Before publishing, the saved project’s melodic clips were compared with the sheet by script: the 17 distinct clips match (the second copy of Bass A is the same file), 16 of them note for note; the voice’s B is one note of four bars (59 to 62) where the sheet’s notation writes two of two bars. The 4 drum clips were compared with the sheet’s patterns hit by hit, with 960 ticks to the beat: Beat A (6 hits), Beat roll (10), Beat H (3) and Hat A (12) match. The lead check was done in the Level panel in three rounds with no export, the exports only writing the figures down. The hook, at −9 dB (−8 dB on bars 77 to 84), 3 dB under the bass fader at first, adds 1.4 dB with its filter closed (bars 17 to 24), 1.6 at the start of its opening and 1.4 at the end, 2.1 on the pedal, 1.2 and 1.1 under the voice; its openings stay within an octave (900 Hz to 1.8 kHz) with no volume dip. The voice, 0.5 dB under the bass fader from bar 59, adds 1.5 dB alone in its long phrase, 1.1 under the hook, 2.2 on the held note. In the first round it was buried (0.6 dB in its long phrase, 0.4 under the hook): the fall now starts at bar 39, the level is −6.5 dB from bar 59 and the oscillator’s sustain went from 70 to 100 %. On the same bars the panel and the exports differ by 0.2 dB at most. Left −16.62 and right −16.57 dBFS RMS over the whole song. The final export: peak −0.3 dBFS, −16.6 dBFS RMS, 24 bits at 48 kHz; the four empty bars of the false ending read −63.8 dBFS RMS, almost silence, the echo tail does not last them. The project was saved and reopened (seven tracks, 122 bpm, the key change at bar 61, the lanes with their points); the .faulkpack was built afterwards from the saved project folder (98 files, no missing blob), not exported by the app. All of this was measured on the files, not listened to.',
    fr: 'Vingt-neuvième jour construit par l’interface seule : la fiche entière, en 20 minutes de la première action (10 h 48) à la fin des couloirs d’automation (11 h 08), puis 5 minutes de lead check au panneau Niveau et 2 pour les deux exports. 7 pistes, 27 clips, 28 placements, 266 notes (193 mélodiques, 73 de batterie), 22 devices (20 sur les pistes, 2 sur le master), 6 couloirs d’automation de 27 points et un changement de tonalité ; pas de marqueurs de section cette fois. La fiche prévoit 88 mesures et 2:53 ; le fichier dure 2:52 (87,6 mesures à 122 bpm), la coupure est à la mesure 86, l’entrée en annonce donc 87. Avant la publication, les clips mélodiques du projet enregistré ont été comparés à la fiche par script : les 17 clips distincts correspondent (la seconde copie de Bass A est le même fichier), 16 note à note ; le Si de la voix est une seule note de quatre mesures (59 à 62) là où la notation de la fiche en écrit deux de deux mesures. Les 4 clips de batterie ont été comparés aux motifs de la fiche coup par coup, à 960 ticks par temps : Beat A (6 coups), Beat roll (10), Beat H (3) et Hat A (12) correspondent. Le lead check s’est fait au panneau Niveau, en trois tours sans export, les exports ne servant qu’à écrire les chiffres. L’accroche, à −9 dB (−8 dB sur les mesures 77 à 84), 3 dB sous le fader de la basse au départ, ajoute 1,4 dB filtre fermé (mesures 17 à 24), 1,6 au début de son ouverture et 1,4 à la fin, 2,1 sur la pédale, 1,2 et 1,1 sous la voix ; ses ouvertures restent bornées à une octave (900 Hz à 1,8 kHz) sans baisse de volume. La voix, 0,5 dB sous le fader de la basse dès la mesure 59, ajoute 1,5 dB seule dans sa longue phrase, 1,1 sous l’accroche, 2,2 sur la note tenue. Au premier tour elle était enterrée (0,6 dB dans sa longue phrase, 0,4 sous l’accroche) : la chute part maintenant de la mesure 39, le niveau est de −6,5 dB dès la mesure 59 et le maintien de l’oscillateur est passé de 70 à 100 %. Sur les mêmes mesures, le panneau et les exports diffèrent de 0,2 dB au plus. Gauche −16,62 et droite −16,57 dBFS RMS sur tout le morceau. L’export final : crête −0,3 dBFS, −16,6 dBFS RMS, 24 bits à 48 kHz ; les quatre mesures vides de la fausse fin lisent −63,8 dBFS RMS, presque le silence, la queue d’écho ne les tient pas. Le projet a été enregistré puis rouvert (sept pistes, 122 bpm, le changement de tonalité à la mesure 61, les couloirs avec leurs points) ; le .faulkpack a été construit ensuite à partir du dossier enregistré (98 fichiers, aucun blob manquant), non exporté par l’app. Tout cela est mesuré sur les fichiers, pas écouté.',
  },
  tested: [
    {
      en: 'The Level panel (#1087): the “from bar / to bar” fields work, Enter in the second one starts the measure, Alt+Shift+M opens it from the mixer; the whole lead check ran there, in three rounds with no export',
      fr: 'Le panneau Niveau (#1087) : les champs « De la mesure / à la mesure » marchent, Entrée dans le second lance la mesure, Alt+Maj+M l’ouvre depuis le mixeur ; tout le lead check s’y est fait, en trois tours sans export',
    },
    {
      en: 'A volume lane point set from the keyboard (#1088): −9 typed on a point at −8 dB sets the point to −9.0 dB, as the app announces, the up arrow raises it by 0.4 dB. Shifting a whole selection could not be tried (#1138)',
      fr: 'Un point de couloir de volume corrigé au clavier (#1088) : −9 tapé sur un point à −8 dB fixe le point à −9,0 dB, comme l’annonce l’app, ↑ le monte de 0,4 dB. Décaler toute une sélection n’a pas pu être essayé (#1138)',
    },
    {
      en: 'A lane for a choice parameter (#984): Arp › Cascade › Rate took 1/8 and 1/16 typed as they are, four points all in steps, nothing to set',
      fr: 'Un couloir pour un paramètre à choix (#984) : Arp › Cascade › Division a pris 1/8 et 1/16 tapés tels quels, quatre points tous en palier, sans rien régler',
    },
    {
      en: 'The export box (#1083): “2 tracks are muted: Accroche, Voix. The export takes them into account.”, expected duration and size, the 69–76 range kept on reopening, a name ending in -69-76 for a trial, the list of names already exported. The offer to lower the master and export again never showed (peak at −0.3 dBFS, nothing to lower) and was not tried',
      fr: 'La boîte d’export (#1083) : « 2 pistes coupées : Accroche, Voix. L’export en tient compte. », durée et taille prévues, plage 69–76 retenue à la réouverture, nom en « -69-76 » pour un essai, liste des noms déjà exportés. La proposition de baisser le master et de réexporter ne s’est pas montrée (crête à −0,3 dBFS, rien à baisser) : non essayé',
    },
    {
      en: 'Copy and paste of placements (#1094): Ctrl+C, Ctrl+G, Ctrl+V (“Pasted: 1 clip at bar 25”) and Ctrl+Shift+V (linked), eight pastes in the song. “Lengthen to” (#1105): 85.1 cut the drums to one beat, and that dialog alone set 26 placements of 28; the Home and End keys were not tried',
      fr: 'Le copier-coller de placements (#1094) : Ctrl+C, Ctrl+G, Ctrl+V (« Collé : 1 clip à la mesure 25 ») et Ctrl+Maj+V (lié), huit collages dans le morceau. « Allonger jusqu’à » (#1105) : 85.1 a coupé la batterie à un temps, et ce seul dialogue a réglé 26 placements sur 28 ; les touches Début et Fin n’ont pas été essayées',
    },
    {
      en: 'Folding the lanes from the “…” menu (#1095, #1114: “Automation lanes folded: 2”), the piano roll following playback (#1093), Alt+C for the chord and Alt+R for the bar (#1098), transposing by degree with out-of-scale notes hatched (#1096), and in step entry velocity, accent and step length from the keyboard (#1097)',
      fr: 'Replier les couloirs depuis le menu « … » (#1095, #1114 : « Couloirs d’automation repliés : 2 »), le piano roll qui suit la lecture (#1093), Alt+C pour l’accord et Alt+R pour la mesure (#1098), la transposition par degré avec les notes hors gamme hachurées (#1096), et en saisie pas à pas la vélocité, l’accent et la longueur du pas au clavier (#1097)',
    },
    {
      en: 'A time signature edited from its mark (#1084): right click › “Edit the time signature…” (F2), 6/8, Enter. The mode on the ruler was not found and not tried. Also the preset list (#1099), default names (#1100), the tab title (#1101), the history (#1082) and the shortcuts that follow the printed letter (#1090)',
      fr: 'Une signature modifiée depuis son repère (#1084) : clic droit › « Modifier la signature… » (F2), 6/8, Entrée. Le mode sur la règle : pas trouvé, non essayé. Aussi la liste des presets (#1099), les noms par défaut (#1100), le titre d’onglet (#1101), l’historique (#1082) et les raccourcis qui suivent la lettre imprimée (#1090)',
    },
  ],
  gaps: [
    {
      en: 'Ctrl+V does nothing and says nothing when the focus is on a track header; the next gesture (Ctrl+Shift+L, then a rename) went to another placement, two Undo to put it right (#1137).',
      fr: 'Ctrl+V ne fait rien et ne dit rien quand le focus est sur l’en-tête de la piste ; le geste d’après (Ctrl+Maj+L, puis un renommage) est parti sur un autre placement, deux Annuler pour réparer (#1137).',
    },
    {
      en: 'The Level panel keeps eight readings, shows a gap that does not say its reference, and measuring “without a track” takes a round trip through the mixer (#1139).',
      fr: 'Le panneau Niveau garde huit lectures, affiche un écart qui ne dit pas sa référence, et mesurer « sans une piste » passe par un aller-retour dans le mixeur (#1139).',
    },
    {
      en: 'No way to select several points of a lane from the keyboard: Ctrl+A on a point selects only that one and Shift+← does nothing, so shifting a selection (#1088) is reachable only with the mouse, which this run did not use (#1138).',
      fr: 'Pas de sélection de plusieurs points d’un couloir au clavier : Ctrl+A sur un point n’en sélectionne qu’un et Maj+← ne fait rien, si bien que le décalage d’une sélection (#1088) n’est atteignable qu’à la souris, que ce passage n’a pas utilisée (#1138).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7436416445',
  tracks: [
    { name: 'Basse', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Arp', color: '#d99e3f' },
    { name: 'Nappe', color: '#c1ab3c' },
    { name: 'Accroche', color: '#a0b751' },
    { name: 'Voix', color: '#3bb9ed' },
  ],
  sections: [
    {
      name: { en: 'Intro, no chords: the arpeggio, then the bass at bar 5', fr: 'Intro sans accords : l’arpège, puis la basse à la mesure 5' },
      bars: 8,
      parts: 2,
    },
    { name: { en: 'First climb: drums and pad', fr: 'Première montée : batterie et nappe' }, bars: 8, parts: 4 },
    {
      name: { en: 'Second climb: the hook comes in, clap roll at bar 24', fr: 'Seconde montée : l’accroche entre, roulement du clap à la mesure 24' },
      bars: 8,
      parts: 7,
    },
    { name: { en: 'First peak: the same hook over other chords', fr: 'Premier sommet : la même accroche sur d’autres accords' }, bars: 12, parts: 6 },
    {
      name: { en: 'Dissolution to one note, then four bars with no part', fr: 'Dissolution en une note, puis quatre mesures sans aucune partie' },
      bars: 8,
      parts: 4,
    },
    { name: { en: 'Restart in half-time on a held A', fr: 'Relance en demi-temps sur un La tenu' }, bars: 8, parts: 3 },
    { name: { en: 'The bass joins the pedal, the hook returns', fr: 'La basse rejoint la pédale, l’accroche revient' }, bars: 8, parts: 7 },
    { name: { en: 'The rise of a tone: the hook moves to the bass', fr: 'La levée d’un ton : l’accroche passe à la basse' }, bars: 8, parts: 6 },
    { name: { en: 'The voice’s long phrase', fr: 'La longue phrase de la voix' }, bars: 8, parts: 6 },
    { name: { en: 'The hook over the voice', fr: 'L’accroche par-dessus la voix' }, bars: 8, parts: 7 },
    { name: { en: 'One chord, then the cut at bar 86', fr: 'Un accord, puis la coupure à la mesure 86' }, bars: 3, parts: 4 },
  ],
} satisfies JourneyEntry
