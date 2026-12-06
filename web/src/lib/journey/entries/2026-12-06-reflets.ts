import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-06',
  slug: 'reflets',
  title: 'Reflets',
  commit: '4585508',
  genre: {
    en: 'Melancholy, slow-burning electronic instrumental: one eight-bar theme seen six times, each time with a single thing changed, with a visit to E♭ minor in the middle',
    fr: 'Instrumental électronique mélancolique, à feu doux : un thème de huit mesures regardé six fois, un seul paramètre changé à chaque fois, avec une visite de Mi♭ mineur au milieu',
  },
  bpm: 96,
  key: { tonic: 'C', mode: 'minor' },
  bars: 96,
  duration: 244.4,
  model: 'Claude Fable',
  skills: ['music-producer'],
  brief: {
    en: 'A theme and variations: C minor, 96 bpm, 96 bars on the sheet, E♭ minor from bar 49 to 64. One eight-bar theme of 24 notes on six pitches (no D), two bars per chord, played six times: the theme (1 to 16), then a variation of the rhythm (17), of the register (33, the theme moves to the bass, two octaves down), of the key (49, everything a minor third up, and the theme in canon with itself on a bell two bars later), of the texture (65, the theme cut to one note per bar) and the theme again from 81. Three constraints: the theme never changes notes, only six pitches, no roll and no cymbal (each seam is made by taking something away). No style profile. The brief also asked to try first the new why-chips (#1140), the piano roll zoom (#1142), the folded lanes (#1134) and the note inspector (#1132), to confirm the known limits (#1137, #1138, #1139, #1141), and to check each lead in the Level panel and against an export.',
    fr: 'Un thème et ses variations : Do mineur, 96 bpm, 96 mesures sur la fiche, Mi♭ mineur de la mesure 49 à 64. Un seul thème de huit mesures sur six hauteurs (pas de Ré), deux mesures par accord, joué six fois : le thème (1 à 16), puis une variation du rythme (17), du registre (33, le thème passe à la basse, deux octaves plus bas), de la tonalité (49, tout une tierce mineure plus haut, et le thème en canon avec lui-même à la cloche, deux mesures plus tard), de la texture (65, le thème réduit à une note par mesure) et le thème de nouveau dès 81. Trois contraintes : le thème ne change jamais de notes, six hauteurs seulement, ni roulement ni cymbale (chaque couture se fait en retirant quelque chose). Pas de profil de style. Le brief demandait aussi d’essayer d’abord les pastilles « pourquoi » (#1140), le zoom du piano roll (#1142), les couloirs repliés (#1134) et l’inspecteur de notes (#1132), de confirmer les limites connues (#1137, #1138, #1139, #1141), et de vérifier chaque lead au panneau Niveau puis sur un export.',
  },
  built: {
    en: 'The thirty-seventh day built through the interface only, and nothing of the sheet was dropped: 8 tracks, 25 clips, 36 placements, 403 notes, 2 key changes, 7 automation lanes, 25 devices. The whole arrangement took 14 minutes, the sounds 4, the lanes 3, the lead check 10. Before exporting, the saved project’s notes were compared with the sheet bar by bar: 19 of the 20 melodic clips are identical to their block. The twentieth, “Canon”, holds exactly the notes of “Theme mib” (24 notes, same positions, lengths and velocities, compared from the exported note list), placed at bar 51; the sheet’s “Canon” block is the same theme written rotated by two bars, because the notation cannot shift a pattern inside its section (checked: the block equals “Theme mib” bar for bar after a rotation of two bars), so the sounding result is the same and the script reports it as a difference only by position. The five drum clips were read back too (Beat A 4 notes, Beat demi 6, Beat B 5, Charley 8 8, Charley 16 12). The lead check was done in the Level panel (13 ranges, all tracks then the lead muted) and then with two exports, and the two methods agree to 0.05 dB. The voice (“Chant”) adds 1.4 dB over the groove with its filter closed (bars 9 to 16 and 17 to 24), 1.9 dB alone with the chords (bars 1 to 8), 1.6 dB under the bass that carries the theme (41 to 47) and 1.1 dB at the end of its filter opening (61 to 64, 900 Hz to 1.8 kHz, an octave, no volume dip); the bell adds 1.3 dB in the canon and 2.5 dB then 2.3 dB alone on the skeleton (65 to 72, 73 to 79); both together add 2.6 dB on the last chord. The bass carrying the theme (33 to 40) adds 3.8 dB, the edge of the range, kept because it is also the foundation. At the first round the voice was buried (1.0 dB on bars 41 to 47 and 49 to 56, 0.9 dB at the end of the opening, 6.3 dB on bars 1 to 8 on the whole mix): two lanes were added after the check, in steps, for its volume (−12, −9, −8 dB) and for the chords (−8 dB when they carry the theme alone), and the last two notes of the leads were set to velocities 75 and 50 (the last bar read 5.1 dB, now 2.6). The export: 4:04 (244.4 s, 96 bars and a tail), peak −0.3 dBFS, −16.9 dBFS RMS, crest factor 16.6 dB, 24 bits at 48 kHz. Left −16.86 and right −16.93 dBFS RMS (0.07 dB), sections 0.0 to 0.2 dB, the last bar 0.8 dB to the right and the tail 2.3 dB to the right (the pad’s reverb on the held chord). The project was saved and reopened with its 8 tracks, 36 placements, keys, tempo and lanes as left. The .faulkpack (37 KB) was made after that last save. The MP3 was encoded afterwards from the WAV, with no other processing (the machine had no encoder). All of this was measured on the files, not listened to; what was left to the ear (the voice’s colour, the canon’s tension at bars 55 and 56, the arpeggio’s level, the bass carrying the theme) is still to be listened to.',
    fr: 'Trente-septième jour construit par l’interface seule, et rien de la fiche n’a été abandonné : 8 pistes, 25 clips, 36 placements, 403 notes, 2 changements de tonalité, 7 couloirs d’automation, 25 devices. L’arrangement entier a pris 14 minutes, les sons 4, les couloirs 3, le contrôle des leads 10. Avant l’export, les notes du projet enregistré ont été comparées à la fiche mesure par mesure : 19 clips mélodiques sur 20 sont identiques à leur bloc. Le vingtième, « Canon », contient exactement les notes de « Theme mib » (24 notes, mêmes positions, longueurs et vélocités, comparées dans la liste de notes exportée), posées à la mesure 51 ; le bloc « Canon » de la fiche est le même thème écrit tourné de deux mesures, parce que la notation ne sait pas décaler un motif dans sa section (vérifié : le bloc égale « Theme mib » mesure par mesure après une rotation de deux mesures), donc ce qui sonne est identique et le script ne le signale comme écart que par la position. Les cinq clips de batterie ont aussi été relus (Beat A 4 notes, Beat demi 6, Beat B 5, Charley 8 8, Charley 16 12). Le contrôle des leads s’est fait au panneau Niveau (13 plages, toutes les pistes puis le lead coupé), puis avec deux exports, et les deux méthodes concordent à 0,05 dB près. Le chant ajoute 1,4 dB sur le groove filtre fermé (mesures 9 à 16 et 17 à 24), 1,9 dB seul avec les accords (mesures 1 à 8), 1,6 dB sous la basse qui porte le thème (41 à 47) et 1,1 dB à la fin de l’ouverture de son filtre (61 à 64, 900 Hz à 1,8 kHz, une octave, sans baisse de volume) ; la cloche ajoute 1,3 dB dans le canon et 2,5 puis 2,3 dB seule sur le squelette (65 à 72, 73 à 79) ; les deux ensemble ajoutent 2,6 dB sur le dernier accord. La basse qui porte le thème (33 à 40) ajoute 3,8 dB, le bord de la fourchette, gardé parce que c’est aussi la fondation. Au premier tour le chant était enterré (1,0 dB sur les mesures 41 à 47 et 49 à 56, 0,9 dB en fin d’ouverture, 6,3 dB sur 1 à 8 sur le mix entier) : deux couloirs ont été ajoutés après le contrôle, en paliers, pour son volume (−12, −9, −8 dB) et pour les accords (−8 dB quand ils portent seuls le thème), et les deux dernières notes des leads ont été réglées à des vélocités de 75 et 50 (la dernière mesure se lisait 5,1 dB, elle en lit 2,6). L’export : 4 min 04 (244,4 s, 96 mesures et une queue), crête −0,3 dBFS, −16,9 dBFS RMS, facteur de crête 16,6 dB, 24 bits à 48 kHz. Gauche −16,86 et droite −16,93 dBFS RMS (0,07 dB), sections de 0,0 à 0,2 dB, dernière mesure 0,8 dB à droite et queue 2,3 dB à droite (la réverbération de la nappe sur l’accord tenu). Le projet a été enregistré puis rouvert avec ses 8 pistes, ses 36 placements, ses tonalités, son tempo et ses couloirs tels que laissés. Le .faulkpack (37 Ko) a été fait après ce dernier enregistrement. Le MP3 a été encodé ensuite à partir du WAV, sans autre traitement (le poste n’avait pas d’encodeur). Tout cela est mesuré sur les fichiers, pas écouté ; ce qui a été laissé à l’oreille (la couleur du chant, la tension du canon aux mesures 55 et 56, le niveau de l’arpège, la basse quand elle porte le thème) reste à écouter.',
  },
  tested: [
    {
      en: 'The “why” chips (#1140): the Nappe strip says “Listens to Batterie” as soon as its Compressor listens to the drums, a click opens the Devices panel on the Compressor and the reduction meter moves in playback. Two settings that exist twice in a chain now carry the device in their name (Echo’s and Reverb’s Mix, for instance). The chip that says a track plays from the grid and Sluice’s detection level were not tried (no Sluice and no launch in this song)',
      fr: 'Les pastilles « pourquoi » (#1140) : la tranche de Nappe dit « Écoute Batterie » dès que son Compressor écoute la batterie, un clic ouvre le panneau Devices sur le Compressor et la jauge de réduction bouge en lecture. Deux réglages présents deux fois dans une chaîne portent maintenant le device dans leur nom (« Mélange (Echo) », « Mélange (Reverb) »). La pastille qui dit qu’une piste joue depuis la grille et le niveau de détection de Sluice n’ont pas été essayés (ni Sluice ni lancement dans ce morceau)',
    },
    {
      en: 'The piano roll’s zoom (#1142): a whole-clip view shows the eight bars at once, a fit-to-notes view frames the pitch range, − and + change the width and the row height, and velocities read as bars under the notes. The whole theme stayed on screen while it was written',
      fr: 'Le zoom du piano roll (#1142) : « Tout le clip » montre les huit mesures d’un coup, « Ajuster aux notes » recadre la hauteur, − et + changent la largeur et la hauteur des rangées, et les vélocités se lisent en barres sous les notes. Le thème entier est resté à l’écran pendant qu’on l’écrivait',
    },
    {
      en: 'Folded lanes (#1134): folding or opening them (Alt+Shift+A) adds no line to the History and does not dirty the undo; on reopening the folder they came back folded as left. The note inspector (#1132): the selection row is folded with no selection, in step entry the written note is selected, and the velocity of the last notes was set in two gestures (Ctrl+A, 50)',
      fr: 'Les couloirs repliés (#1134) : les replier ou les rouvrir (Alt+Maj+A) n’ajoute aucune ligne à l’Historique et ne salit pas l’annulation ; à la réouverture du dossier ils sont revenus repliés comme laissés. L’inspecteur de notes (#1132) : la rangée « Sélection » est repliée sans sélection, en saisie pas à pas la note écrite est sélectionnée, et la vélocité des dernières notes s’est réglée en deux gestes (Ctrl+A, 50)',
    },
    {
      en: 'The mode at the playhead (#1084): the transport says “E♭ m” from bar 49 to 64 and the ruler “E♭ min” then “C min”; the piano roll names the black keys in the key of the place (G♭, D♭ in E♭ minor). The Level panel now names the state of each reading (all tracks, or the muted ones by name); measuring again redoes only the last range',
      fr: 'Le mode à la tête de lecture (#1084) : le transport dit « Mi♭ m » de 49 à 64 et la règle « Mi♭ min » puis « Do min » ; le piano roll nomme les touches noires dans la tonalité du lieu (Sol♭, Ré♭ en Mi♭ mineur). Le panneau Niveau nomme maintenant l’état de chaque lecture (« Toutes les pistes », « Muet : Chant, Cloche ») ; « Mesurer à nouveau » ne refait que la dernière plage',
    },
    {
      en: 'The known limits: #1137 confirmed (Ctrl+V from a track header does nothing and says nothing), #1139 seen again (eight readings kept, no “without a track”). #1138 and #1141 were not tried again. Also pasting a placement onto another track from the free cursor, which made the canon in three gestures (paste the theme on the bell track at bar 51), and the export box that names the muted tracks',
      fr: 'Les limites connues : #1137 confirmée (Ctrl+V depuis l’en-tête de piste ne fait rien et ne dit rien), #1139 revue (huit lectures gardées, pas de « sans une piste »). #1138 et #1141 n’ont pas été réessayées. Aussi coller un placement sur une autre piste depuis le curseur libre, ce qui a fait le canon en trois gestes (coller le thème sur la piste Cloche à la mesure 51), et la boîte d’export qui nomme les pistes coupées',
    },
  ],
  gaps: [
    {
      en: 'In the arrangement, a track header loses its name behind the “Listens to …” chip (width 0), and on hover behind the volume value; the name has only 61 to 70 px at 1440 px (#1149, new, arrived with #1140).',
      fr: 'Dans l’arrangement, l’en-tête de piste perd son nom derrière la pastille « Écoute … » (largeur 0), et au survol derrière la valeur du volume ; le nom n’a que 61 à 70 px à 1440 px (#1149, nouveau, arrivé avec #1140).',
    },
    {
      en: 'The lead check costs about 80 gestures per round (13 ranges, two states each); measuring again redoes only one range and the panel floats above the piano roll and the History (#1139, commented).',
      fr: 'Le contrôle des leads coûte environ 80 gestes par tour (13 plages, deux états chacune) ; « Mesurer à nouveau » ne refait qu’une plage et le panneau flotte au-dessus du piano roll et de l’Historique (#1139, commenté).',
    },
    {
      en: 'Pasting a long placement just before a neighbour places nothing: “Accords A”, 31 and a half bars, to paste at bar 33 to 48, took a detour through the shelf and “Lengthen to”. Step entry drowns the History, one line per letter and per comma: 65 lines for one theme.',
      fr: 'Coller un placement long juste avant un voisin ne pose rien : « Accords A », 31 mesures et demie, à coller de 33 à 48, a demandé un détour par la réserve puis « Allonger jusqu’à ». La saisie pas à pas noie l’Historique, une ligne par lettre et par virgule : 65 lignes pour un thème.',
    },
    {
      en: 'The ramp dialog went back to “Linear” on the first curve drawn in another lane, so the hi-hat lane was drawn linear first and three points redone; the chosen curve stays only within one lane. Nothing says that a track is silent because another one is soloed.',
      fr: 'Le dialogue de rampe est revenu à « Linéaire » au premier tracé dans un autre couloir : le couloir du charley a d’abord été tracé en linéaire et trois points refaits ; la courbe choisie ne reste que dans un même couloir. Rien ne dit qu’une piste se tait parce qu’une autre est en solo.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7454515600',
  tracks: [
    { name: 'Chant', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Basse', color: '#d99e3f' },
    { name: 'Accords', color: '#c1ab3c' },
    { name: 'Nappe', color: '#a0b751' },
    { name: 'Cloche', color: '#79bf72' },
    { name: 'Arp', color: '#4ac495' },
  ],
  sections: [
    { name: { en: 'The theme on the chords alone', fr: 'Le thème sur les accords seuls' }, bars: 8, parts: 2 },
    {
      name: { en: 'The theme: drums, bass and hi-hat come in at bar 9', fr: 'Le thème : batterie, basse et charley entrent à la mesure 9' },
      bars: 8,
      parts: 5,
    },
    {
      name: {
        en: 'Variation 1, the rhythm: half-time drums, swung sixteenths, the pad',
        fr: 'Variation 1, le rythme : batterie en demi-temps, doubles croches balancées, la nappe',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'Variation 2, the register: the theme in the bass, the inversion from bar 41',
        fr: 'Variation 2, le registre : le thème à la basse, le renversement dès la mesure 41',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'Variation 3, the key: E♭ minor, the canon on the bell, the filter opens an octave',
        fr: 'Variation 3, la tonalité : Mi♭ mineur, le canon à la cloche, le filtre s’ouvre d’une octave',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'Variation 4, the texture: the theme cut to one note per bar, an arpeggio from held chords',
        fr: 'Variation 4, la texture : le thème réduit à une note par mesure, un arpège tiré d’accords tenus',
      },
      bars: 16,
      parts: 5,
    },
    { name: { en: 'The theme returns on the chords alone', fr: 'Le thème revient sur les accords seuls' }, bars: 8, parts: 2 },
    { name: { en: 'The theme returns with the groove', fr: 'Le thème revient avec le groove' }, bars: 7, parts: 5 },
    { name: { en: 'The last note: the phrase ends on the tonic', fr: 'La dernière note : la phrase finit sur la tonique' }, bars: 1, parts: 5 },
  ],
} satisfies JourneyEntry
