import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-13',
  slug: 'braise',
  title: 'Braise',
  commit: '51698a9',
  genre: {
    en: 'Dark, warm instrumental in F minor (dorian, then natural minor at the top), one long crescendo: an ostinato of four quarter notes, almost inaudible, swells without ever stopping, by transformation more than by addition (it subdivides, its filter opens, it doubles at the low octave), up to a plateau where the two-chord cycle opens into a grid that falls one scale degree per bar; at the densest point the B♭ chord turns from major to minor, then everything cuts off on a held chord with no third',
    fr: 'Instrumental sombre et chaud en Fa mineur (dorien, puis mineur naturel au sommet), un seul long crescendo : un ostinato de quatre noires, presque inaudible, grossit sans jamais s’arrêter, par transformation plus que par ajout (il se subdivise, son filtre s’ouvre, il se double à l’octave grave), jusqu’à un plateau où le cycle de deux accords s’ouvre en une grille qui descend d’un degré par mesure ; au plus dense, l’accord de Si♭ bascule de majeur à mineur, puis tout se coupe sur un accord tenu sans tierce',
  },
  bpm: 112,
  key: { tonic: 'F', mode: 'minor' },
  bars: 96,
  duration: 210.4,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'morzak',
  brief: {
    en: 'Style profile morzak; the imposed form is F3 “Single long crescendo”, 96 bars of 4/4 at 112 bpm (#1167). The run tried what the last two days had delivered: the loop region from the keyboard (#1181), several selected points of a lane (#1187), “Measure without” in the Level panel to check each lead (#1185, #1190), and the mouse at a given position, available again. Three constraints: no track enters after bar 33, so everything that grows is a transformation; a richer chord grid for the last peak only (F minor, E♭, D♭, C minor after 64 bars of F minor and B♭); and the ostinato keeps its four quarter notes on the beats until bar 64, the bass taking them back two octaves lower in bars 57 to 64. The brief also asked to confirm the known limits (#1162, #1186, #1191, #1167), to check each lead against the mix and to compare the project’s notes with the sheet bar by bar.',
    fr: 'Profil de style morzak ; la forme imposée est F3 « Single long crescendo », 96 mesures de 4/4 à 112 bpm (#1167). Le passage a essayé ce que les deux derniers jours avaient livré : la région de boucle au clavier (#1181), plusieurs points sélectionnés d’un couloir (#1187), « Mesurer sans » du panneau Niveau pour contrôler chaque lead (#1185, #1190), et la souris à une position donnée, de nouveau possible. Trois contraintes : aucune piste n’entre après la mesure 33, donc tout ce qui grossit est une transformation ; une grille d’accords plus riche pour le dernier sommet seulement (Fa m, Mi♭, Ré♭, Do m après 64 mesures de Fa m et de Si♭) ; et l’ostinato garde ses quatre noires sur les temps jusqu’à la mesure 64, la basse les reprenant deux octaves plus bas aux mesures 57 à 64. Le brief demandait aussi de confirmer les limites connues (#1162, #1186, #1191, #1167), de contrôler chaque lead dans le mix et de comparer les notes du projet à la fiche mesure par mesure.',
  },
  built: {
    en: 'The thirty-seventh day built through the interface only, and the whole sheet was built: 6 tracks, 29 clips, 31 placements, 604 notes, 8 lanes of 25 points, 9 effects, 6 instruments and 1 change of key (natural minor at bar 65). The run took twenty-three minutes from opening the page to reopening the saved project, trials included: the 29 clips and their placements in six minutes, the sounds, the mix and six lanes in three, three rounds of lead checks in seven. The page was driven by batches of gestures sent to a Chromium started by the agent, the usual browser tools no longer answering; the batches carry only gestures, read the state back between two and stop if it is not the expected one. The saved project’s notes were compared with the sheet before the export and on the final folder: the 21 melodic clips are identical to their blocks, the 8 drum clips were read back hit by hit with their velocities, the 31 placements follow the arrangement, windows included, and the lanes were read back point by point. The sheet differs from the finished track in four ways, reported back into it after measuring: the ostinato starts at −11 dB, not −18 (the seed read −39 dBFS) and does not go down while its filter opens; two lanes were added, the bass volume (it entered with a step of 11 dB) and the lead volume; and the pad sits at −12.5 dB on the plateau. Lead check, with “Measure without” and then one export per lead muted, the two agreeing within 0.05 dB: the lead (sine) adds 1.25, 1.14, 1.05, 1.02 and 1.02 dB over bars 33 to 48, 49 to 56, 57 to 64, 65 to 80 and 81 to 88. The ostinato adds 3.49 dB over bars 17 to 24 (alone with a held bass, kept), 1.39, 1.05, 1.72, 1.58 (end of the opening, 61 to 64), 1.16 and 1.13 dB after that. A first round had read the lead at 0.9 dB from bar 49 on: a volume lane in steps (−8, −7, −6.5 dB), the bass 2 dB down on its held notes and the pad 1.5 dB down gave the figures above. The ostinato’s planned 1 dB drop during the opening was removed: with it, the end of the opening read 1.1 dB and the plateau 0.7 to 0.9. Levels by section go from −31.3 dBFS RMS (bars 1 to 8) to −14.8 dBFS (65 to 80) and never come back down until the cut: −14.9 (81 to 88), −18.2 (89 to 92), −32.9 (93 to 96). Balance: 0.05 dB over the whole piece; the lead alone leans 1.85 dB to the left over bars 65 to 72, up to 5.1 dB on a 2 s slice (its Reverb at a partial mix, #1162), not corrected. The export: peak −0.30 dBFS, −17.58 dBFS RMS, crest factor 17.3 dB, 3:30 (384 beats at 112 bpm are 205.7 s, and the tail adds the rest). All of this was measured on the files, not listened to.',
    fr: 'Trente-septième jour construit par l’interface seule, et toute la fiche a été construite : 6 pistes, 29 clips, 31 placements, 604 notes, 8 couloirs de 25 points, 9 effets, 6 instruments et 1 changement de tonalité (mineur naturel à la mesure 65). Le passage a duré vingt-trois minutes, de l’ouverture de la page à la réouverture du projet enregistré, essais compris : les 29 clips et leurs placements en six minutes, les sons, le mix et six couloirs en trois, trois tours de contrôle des leads en sept. La page a été pilotée par lots de gestes envoyés à un Chromium lancé par l’agent, les outils de navigateur habituels ne répondant plus ; les lots n’envoient que des gestes, relisent l’état entre deux et s’arrêtent s’il n’est pas celui attendu. Les notes du projet enregistré ont été comparées à la fiche avant l’export puis sur le dossier final : les 21 clips mélodiques sont identiques à leur bloc, les 8 clips de batterie ont été relus coup par coup avec leurs vélocités, les 31 placements suivent l’arrangement, fenêtres comprises, et les couloirs ont été relus point par point. La fiche diffère du morceau fini sur quatre points, reportés dans la fiche après les mesures : l’ostinato part à −11 dB, et non −18 (la graine se lisait −39 dBFS) et ne baisse pas pendant que son filtre s’ouvre ; deux couloirs ont été ajoutés, le volume de la basse (elle entrait avec une marche de 11 dB) et celui du lead ; et la nappe est à −12,5 dB au plateau. Contrôle des leads, avec « Mesurer sans » puis un export par lead coupé, les deux d’accord à 0,05 dB près : le lead (sinus) ajoute 1,25, 1,14, 1,05, 1,02 et 1,02 dB sur les mesures 33 à 48, 49 à 56, 57 à 64, 65 à 80 et 81 à 88. L’ostinato ajoute 3,49 dB sur les mesures 17 à 24 (seul avec une basse tenue, gardé), puis 1,39, 1,05, 1,72, 1,58 (fin de l’ouverture, 61 à 64), 1,16 et 1,13 dB. Un premier tour avait lu le lead à 0,9 dB dès la mesure 49 : un couloir de volume en paliers (−8, −7, −6,5 dB), la basse baissée de 2 dB sur ses notes tenues et la nappe de 1,5 dB ont donné les chiffres ci-dessus. La baisse de 1 dB prévue pour l’ostinato pendant l’ouverture a été retirée : avec elle, la fin de l’ouverture se lisait 1,1 dB et le plateau 0,7 à 0,9. Les niveaux par section vont de −31,3 dBFS RMS (mesures 1 à 8) à −14,8 dBFS (65 à 80) et ne redescendent pas avant la coupe : −14,9 (81 à 88), −18,2 (89 à 92), −32,9 (93 à 96). Balance : 0,05 dB sur tout le morceau ; le lead seul penche de 1,85 dB à gauche sur les mesures 65 à 72, jusqu’à 5,1 dB sur une tranche de 2 s (sa Reverb à mélange partiel, #1162), non corrigé. L’export : crête −0,30 dBFS, −17,58 dBFS RMS, facteur de crête 17,3 dB, 3:30 (384 temps à 112 bpm font 205,7 s, et la queue ajoute le reste). Tout cela est mesuré sur les fichiers, pas écouté.',
  },
  tested: [
    {
      en: 'The loop region from the keyboard (#1181). Ctrl+Shift+G opens “Loop bars” (from, to, a clear help line); with 65 and 68 the button reads “Loop, bars 65 to 68” and lights up; playback started at 67 went 68.2, 65.4, 67.3: it loops. Alt+Shift+G on a placement (the last lead clip) gave “Loop, bars 81 to 88”, with nothing said in the status bar. Dragging on the ruler gave “Loop, from 34.2 to 42.2”, snapped to the beat. The region comes back when the saved project is reopened. #1171 is closed',
      fr: 'La région de boucle au clavier (#1181). Ctrl+Maj+G ouvre « Boucler des mesures » (de, à, une aide claire) ; avec 65 et 68 le bouton dit « Boucle, mesures 65 à 68 » et s’allume ; la lecture lancée à 67 a donné 68.2, 65.4, 67.3 : elle boucle. Alt+Maj+G sur un placement (le dernier clip du lead) a donné « Boucle, mesures 81 à 88 », sans rien dans la barre d’état. Glisser sur la règle a donné « Boucle, de 34.2 à 42.2 », aimantée au temps. La région revient à la réouverture du projet enregistré. #1171 est bien close',
    },
    {
      en: 'Several points of a lane (#1187). Ctrl+A on a point (“3 points selected”), Shift+Right, one field (“Value of the 2 selected points”) and one Undo: the pad’s level on the plateau came down 1.5 dB in one gesture (two points). But a selection of a volume lane cannot be shifted by a number of dB: typing +1 sets the three points to +1.0 dB, and the arrow keys follow the fader’s travel (−16, −12, −10 dB became −14.4, −11.2, −9.2: 1.6 dB at the bottom, 0.8 dB at the top, so the slope changes) (#1193, new). Twice the wrong two points were set: the focused point’s name does not say it is selected',
      fr: 'Plusieurs points d’un couloir (#1187). Ctrl+A sur un point (« 3 points sélectionnés »), Maj+→, un seul champ (« Valeur des 2 points sélectionnés ») et un seul Annuler : le niveau de la nappe au plateau a baissé de 1,5 dB en un geste (deux points). Mais on ne peut pas décaler la sélection d’un couloir de volume d’un nombre de dB : saisir +1 met les trois points à +1,0 dB, et les flèches suivent la course du fader (−16, −12, −10 dB sont devenus −14,4, −11,2, −9,2 : 1,6 dB en bas, 0,8 dB en haut, donc la pente change) (#1193, nouveau). Deux fois les deux mauvais points ont été réglés : le nom du point focalisé ne dit pas qu’il est sélectionné',
    },
    {
      en: '“Measure without” in the Level panel (#1185, #1190). A list of tracks and a button; each reading names its reference (“Without: Chant vs All tracks, Bars 65–80”); 35 readings kept; “Copy as text” says “35 readings copied as text” (the clipboard could not be read back in a headless browser). Three rounds of lead checks without one export or one Mute press: the net gain of the run, with a single round of exports at the end to check the figures, which agree within 0.05 dB. In the Mixer, with the panel open, the six strips and the Master stay visible and clickable (#1186). In the arrangement the panel still covers the step entry’s indicator (#1191, confirmed)',
      fr: '« Mesurer sans » du panneau Niveau (#1185, #1190). Une liste de pistes et un bouton ; chaque lecture nomme sa référence (« Sans : Chant vs Toutes les pistes, Mesures 65–80 ») ; 35 lectures gardées ; « Copier en texte » dit « 35 lectures copiées en texte » (le presse-papiers n’a pas pu être relu dans un navigateur sans interface). Trois tours de contrôle des leads sans un export ni un appui sur Couper : le gain le plus net du passage, avec un seul tour d’exports à la fin pour vérifier les chiffres, qui s’accordent à 0,05 dB près. Dans le Mixeur, panneau ouvert, les six tranches et le Master restent visibles et cliquables (#1186). Dans l’arrangement le panneau cache toujours le témoin de la saisie pas à pas (#1191, confirmée)',
    },
    {
      en: 'Paste, Undo and the mouse. Ctrl+C on a placement, a click on another track’s header, Ctrl+G 97, Ctrl+V: “Pasted: 1 clip at bar 97”, on that track, at the copied length, one Undo (#1179, the limit #1137 is gone). Ctrl+Z with the focus in a drop-down list now runs Faulk’s Undo (“Undone: Pan of Charley: L20 → L25”) and the tempo stays at 112 (#1182). The mouse at a position, for the first time in several runs: Ctrl+wheel zooms; the right edge of a clip stretches (89 to 91), its middle drags (“Moved to bar 91”), one Undo each; in the piano roll a click with the Draw tool puts a note, its edge stretches, its middle drags, and the pointer changes (resize arrow, hand). In the arrangement the striped handle shows on hover but the pointer stays a cross. A scene was added to the grid and a clip created in a cell (Enter), then both undone',
      fr: 'Collage, Annuler et souris. Ctrl+C sur un placement, clic sur l’en-tête d’une autre piste, Ctrl+G 97, Ctrl+V : « Collé : 1 clip à la mesure 97 », sur cette piste, à la longueur copiée, un Annuler (#1179, la limite #1137 est réglée). Ctrl+Z avec le focus dans une liste déroulante lance maintenant l’Annuler de Faulk (« Annulé : Panoramique de Charley : L20 → L25 ») et le tempo reste à 112 (#1182). La souris à une position, pour la première fois depuis plusieurs passages : Ctrl+molette zoome ; le bord droit d’un clip se tire (89 vers 91), son milieu se glisse (« Déplacé à la mesure 91 »), un Annuler chacun ; dans le piano roll, un clic en outil Dessiner pose une note, son bord s’étire, son milieu se glisse, et le pointeur change (flèche d’étirement, main). Dans l’arrangement la poignée striée s’affiche au survol mais le pointeur reste une croix. Une scène a été ajoutée à la grille et un clip créé dans une case (Entrée), puis les deux annulés',
    },
    {
      en: 'Recording from the computer’s keyboard: with a track armed and a one-bar count-in, the keys play (the track’s meter moves) and the take is laid down. A trap found without looking for it: with step entry still armed, each key is also written into the open clip, so “Record 2 notes (Chant)” came right after two “Add a note (Chant A)” and the open clip went from 15 to 17 notes without a word; reproduced on the reopened project, where step entry is still armed (#1192, new). The three notes were undone before the export. Not tried after a change of time signature (the piece stays in 4/4, #1167)',
      fr: 'L’enregistrement au clavier de l’ordinateur : piste armée, décompte d’une mesure, les touches jouent (le vumètre de la piste bouge) et la prise est posée. Un piège rencontré sans le chercher : avec la saisie pas à pas encore armée, chaque touche est aussi écrite dans le clip ouvert, si bien que « Enregistrer 2 notes (Chant) » est venu juste après deux « Ajouter une note (Chant A) » et que le clip ouvert est passé de 15 à 17 notes sans un mot ; reproduit sur le projet rouvert, où la saisie pas à pas est encore armée (#1192, nouveau). Les trois notes ont été annulées avant l’export. Pas essayé après un changement de signature (le morceau reste en 4/4, #1167)',
    },
  ],
  gaps: [
    {
      en: 'Recording live with step entry armed also writes every key into the open clip, and nothing says so (#1192, new). A volume lane cannot be shifted by a number of dB across several points: +1 sets them all to +1 dB and the arrows change the slope (#1193, new).',
      fr: 'Enregistrer en direct avec la saisie pas à pas armée écrit aussi chaque touche dans le clip ouvert, et rien ne le dit (#1192, nouveau). Un couloir de volume ne se décale pas d’un nombre de dB sur plusieurs points : +1 les fixe tous à +1 dB et les flèches changent la pente (#1193, nouveau).',
    },
    {
      en: 'The Reverb at a partial mix leans: 1.85 dB over eight bars of a sine lead, up to 5.1 dB on a 2 s slice, and nothing in Faulk shows the balance, so the lead could not be centred (#1162). In the arrangement the Level panel covers the step entry’s indicator (#1191).',
      fr: 'La Reverb à mélange partiel penche : 1,85 dB sur huit mesures d’un lead sinus, jusqu’à 5,1 dB sur une tranche de 2 s, et rien dans Faulk ne montre la balance : le lead n’a pas pu être centré (#1162). Dans l’arrangement le panneau Niveau cache le témoin de la saisie pas à pas (#1191).',
    },
    {
      en: 'Chords are still entered voice by voice (four passes for each pad), a device setting takes two gestures (click on the value, type it), and a volume lane is raised point by point. Alt+N in the middle of a bar creates on the whole bar and refuses without offering the other gesture: a clip that starts on an upbeat (the hi-hat at bar 48 beat 3) needs the free cursor.',
      fr: 'Les accords s’entrent toujours voix par voix (quatre passes par nappe), un réglage de device prend deux gestes (clic sur la valeur, saisie), et un couloir de volume se remonte point par point. Alt+N au milieu d’une mesure crée sur la mesure entière et refuse sans proposer l’autre geste : un clip en levée (le charley à la mesure 48 temps 3) demande le curseur libre.',
    },
    {
      en: 'Not tried: a hardware MIDI device, the Boost mode, anything listened to. No FM voice in Faulk, which the profile asks for: a plucked sawtooth behind a low-pass stands in for it. Not checked: #1183 (nothing odd seen, not looked at further) and #1188 (showing a device by command cannot be checked from the interface).',
      fr: 'Non essayé : un périphérique MIDI, le mode Boost, tout ce qui s’écoute. Pas de voix FM dans Faulk, que le profil demande : un pincé en dent de scie derrière un passe-bas la remplace. Non contrôlé : #1183 (rien d’anormal vu, pas cherché plus loin) et #1188 (afficher un device par commande n’est pas vérifiable par l’interface).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7670176993',
  tracks: [
    { name: 'Ostinato', color: '#f08098' },
    { name: 'Basse', color: '#f18a76' },
    { name: 'Nappe', color: '#ea9356' },
    { name: 'Chant', color: '#d99e3f' },
    { name: 'Batterie', color: '#c1ab3c' },
    { name: 'Charley', color: '#a0b751' },
  ],
  sections: [
    {
      name: {
        en: 'Seed: the ostinato in quarter notes (C5 A♭4 G4 C4, then D5 B♭4 A♭4 D4) almost inaudible, the hi-hat on the offbeats from bar 1, the pad from bar 9 on a cycle of F m7 and B♭',
        fr: 'Graine : l’ostinato en noires (Do5 La♭4 Sol4 Do4, puis Ré5 Si♭4 La♭4 Ré4) presque inaudible, le charley sur les contretemps dès la mesure 1, la nappe dès la mesure 9 sur un cycle de Fa m7 et de Si♭',
      },
      bars: 16,
      parts: 3,
    },
    {
      name: {
        en: 'The ostinato in eighth notes with its four quarter notes kept on the beats, a long bass enters under it (bar 17), the soft kick enters as a ghost (25)',
        fr: 'L’ostinato en croches, ses quatre noires gardées sur les temps, une basse longue entre dessous (mesure 17), la grosse caisse douce entre en fantôme (25)',
      },
      bars: 16,
      parts: 5,
    },
    {
      name: {
        en: 'The ostinato in sixteenth notes, its filter starting to open (400 to 600 Hz); the bass in syncopated eighths, the clap and the lead (a sine) enter together, the last entry of the piece (33)',
        fr: 'L’ostinato en doubles croches, son filtre qui commence à s’ouvrir (400 à 600 Hz) ; la basse en croches syncopées, le clap et le chant (un sinus) entrent ensemble, la dernière entrée du morceau (33)',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'The ostinato doubled at the low octave while its filter opens up to 3.2 kHz; the bass plays the ostinato’s four quarter notes two octaves lower (57 to 64), the lead varied, a single clap roll in bar 64',
        fr: 'L’ostinato doublé à l’octave grave pendant que son filtre s’ouvre jusqu’à 3,2 kHz ; la basse joue les quatre noires de l’ostinato deux octaves plus bas (57 à 64), le chant varié, le seul roulement de clap à la mesure 64',
      },
      bars: 16,
      parts: 8,
    },
    {
      name: {
        en: 'Plateau, F natural minor: the cycle opens into F m, E♭, D♭, C m, the bass falling one scale degree per bar; the lead climbs to A♭5, the highest note of the piece',
        fr: 'Plateau, Fa mineur naturel : le cycle s’ouvre en Fa m, Mi♭, Ré♭, Do m, la basse descendant d’un degré par mesure ; le chant monte au La♭5, la note la plus haute du morceau',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'The switch: F m, E♭, B♭, B♭ m, then again; the third turns from major to minor (D becomes D♭) in the ostinato, the pad and the lead, the only time',
        fr: 'La bascule : Fa m, Mi♭, Si♭, Si♭ m, puis encore ; la tierce passe de majeur à mineur (Ré devient Ré♭) dans l’ostinato, la nappe et le chant, la seule fois',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The cut: one accented kick on bar 89, then a held chord with no third (F, C, G) with its filter closing, the lead down to one held note, and the hi-hat of the beginning for four more bars',
        fr: 'La coupe : un seul coup de grosse caisse accentué à la mesure 89, puis un accord tenu sans tierce (Fa, Do, Sol) dont le filtre se referme, le chant réduit à une note tenue, et le charley du début pour quatre mesures encore',
      },
      bars: 8,
      parts: 5,
    },
  ],
} satisfies JourneyEntry
