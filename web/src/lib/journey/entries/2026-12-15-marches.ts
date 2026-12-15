import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-15',
  slug: 'marches',
  title: 'Marches',
  commit: 'b04d40b',
  genre: {
    en: 'Warm, head-nodding instrumental in G dorian at 108 bpm, built as a strict staircase: one track enters every four bars (plucked chords, hi-hat, bass, kick, clap and pad, then the hook) and the way out mirrors the way in, in reverse order. A break on another cycle carried by a sine voice, a half bar of silence, then a peak with a sixteenth-note hi-hat and a bass in octaves. The hook has only five notes and its one F5 is kept for the peak',
    fr: 'Instrumental chaud qui fait hocher la tête, en Sol dorien à 108 bpm, construit comme un escalier strict : une piste entre toutes les quatre mesures (accords pincés, charley, basse, grosse caisse, clap et nappe, puis l’accroche) et la sortie reprend l’entrée à l’envers. Un break sur un autre cycle porté par une voix sinus, une demi-mesure de silence, puis un pic au charley en doubles croches et à la basse en octaves. L’accroche n’a que cinq notes et son seul Fa5 est gardé pour le pic',
  },
  bpm: 108,
  key: { tonic: 'G', mode: 'dorian' },
  bars: 64,
  duration: 142.8,
  model: 'Claude Fable',
  skills: ['music-producer'],
  brief: {
    en: 'No style profile; the imposed form is F0 “Ladder”, 64 bars of 4/4 (#1167). Three constraints: the hook has five notes only; no open hi-hat; the staircase is strict, one entry every four bars and the exits in reverse order. With little new since the last day (#1200, the Level panel leaving its width free in every view), the brief asked to explore what the recent runs had not touched: audio clips (importing an exported WAV, looping it, cutting it), the arrangement in a narrow window with the Level panel and the device browser open, presets, and the export dialog’s options. It also asked to confirm the known limits (#1162, #1201), to check each lead against the mix with “Measure without” in the Level panel, and to compare the project’s notes with the sheet bar by bar.',
    fr: 'Pas de profil de style ; la forme imposée est F0 « Ladder », 64 mesures de 4/4 (#1167). Trois contraintes : l’accroche n’a que cinq notes ; aucun charley ouvert ; l’escalier est strict, une entrée toutes les quatre mesures et les sorties dans l’ordre inverse. Avec peu de nouveautés depuis la veille (#1200, le panneau Niveau qui laisse sa largeur libre dans toutes les vues), le brief demandait d’explorer ce que les passages récents n’avaient pas touché : les clips audio (importer un WAV exporté, le boucler, le couper), l’arrangement en fenêtre étroite avec le panneau Niveau et le Navigateur ouverts, les presets et les options de la boîte d’export. Il demandait aussi de confirmer les limites connues (#1162, #1201), de contrôler chaque lead dans le mix avec « Mesurer sans » du panneau Niveau et de comparer les notes du projet à la fiche mesure par mesure.',
  },
  built: {
    en: 'The thirty-ninth day built through the interface only, and the whole sheet was built: 7 tracks, 19 clips, 28 placements, 365 notes, 3 lanes of 13 points, 11 effects and 1 project preset shared by two tracks. The run took six minutes of clock from opening the page to the two exports: the 19 clips and their placements in under two minutes, the sounds, the mix and the lanes in two, two rounds of lead checks in one. The page was driven by batches of gestures sent to a Chromium started by the agent, the shared browser tools having failed on their first call. The saved project’s notes were compared with the sheet before the export: the 13 melodic clips are identical to their blocks, the 6 drum clips were read back hit by hit with their velocities, the 28 placements follow the arrangement, windows included, and the lanes were read back point by point. The folder was reopened twice (Open a folder, then Recent projects) and read back unchanged. The sheet differs from the finished track in one place: the hook went up 1 dB (−9 to −8 dB) after the first round of lead checks. Lead check, with “Measure without” and then one export with both leads muted, the two agreeing within 0.1 dB: the hook (a square behind a low-pass, opening from 900 Hz to 1.8 kHz over bars 33 to 45, one octave) adds 1.09 to 1.26 dB over the bars measured, 1.26 dB with the filter closed and 1.21 dB at the end of its opening; the voice (sine) adds 2.18 and 1.96 dB over bars 25 to 28 and 29 to 31. The hook first read 1.0 to 1.1 dB at −9 dB, at the edge of buried. Final render: peak −0.30 dBFS, RMS −16.96 dBFS, crest factor 16.7 dB; by section the levels climb from −26.3 dBFS RMS in bars 1 to 8 to −14.5 in the peak, and the level falls by 30 dB inside bar 32 before the peak. The break sits almost at the level of the second step, the voice weighing 2 dB there. Nothing was listened to.',
    fr: 'Trente-neuvième jour construit par l’interface seule, et toute la fiche a été construite : 7 pistes, 19 clips, 28 placements, 365 notes, 3 couloirs de 13 points, 11 effets et 1 preset de projet partagé entre deux pistes. Le passage a duré six minutes d’horloge, de l’ouverture de la page aux deux exports : les 19 clips et leurs placements en moins de deux minutes, les sons, le mix et les couloirs en deux, deux tours de contrôle des leads en une. La page a été pilotée par lots de gestes envoyés à un Chromium lancé par l’agent, le navigateur partagé ayant échoué dès son premier appel. Les notes du projet enregistré ont été comparées à la fiche avant l’export : les 13 clips mélodiques sont identiques à leur bloc, les 6 clips de batterie ont été relus coup par coup avec leurs vélocités, les 28 placements suivent l’arrangement, fenêtres comprises, et les couloirs ont été relus point par point. Le dossier a été rouvert deux fois (Ouvrir un dossier, puis Projets récents) et relu inchangé. La fiche diffère du morceau fini en un point : l’accroche est montée de 1 dB (−9 à −8 dB) après le premier tour de contrôle des leads. Contrôle des leads, avec « Mesurer sans » puis un export avec les deux leads coupés, les deux d’accord à 0,1 dB près : l’accroche (un carré derrière un passe-bas qui s’ouvre de 900 Hz à 1,8 kHz sur les mesures 33 à 45, une octave) ajoute 1,09 à 1,26 dB sur les mesures contrôlées, 1,26 dB filtre fermé et 1,21 dB à la fin de l’ouverture ; la voix (un sinus) ajoute 2,18 et 1,96 dB sur les mesures 25 à 28 et 29 à 31. L’accroche lisait d’abord 1,0 à 1,1 dB à −9 dB, au bord d’enterrée. Rendu final : crête −0,30 dBFS, RMS −16,96 dBFS, facteur de crête 16,7 dB ; par section les niveaux montent de −26,3 dBFS RMS aux mesures 1 à 8 à −14,5 au pic, et le niveau tombe de 30 dB dans la mesure 32 avant le pic. Le break se lit presque au niveau de la marche suivante, la voix y pesant 2 dB. Rien n’a été écouté.',
  },
  tested: [
    {
      en: 'Audio clips, for the first time in a run. Measures 33 to 36 exported with “A few bars”, re-imported into a new project at 108 bpm (Clips tab, “Import audio…”), looped with its end typed as 5.1, placed at the playhead, its end set with Ctrl+Shift+L (12) and cut at bar 3 with Ctrl+E. In the export the second pass of the loop falls back on the source to the sample (offset 0, residual −53 dB; the first pass differs by the placement’s fade-in). Files at 44.1 kHz (16 bit) and 96 kHz (32-bit float) import at the right pitch and length in a 48 kHz project. Found: at 108 bpm a looping audio placement’s label counts one pass too few (“plays its loop once, then one more part” for eight bars of a four-bar loop; right at 100 and 120 bpm), and Enter on an audio placement says “opened in the piano roll” when nothing opens (#1205). Six small comforts went to #253: nothing says the clip does not follow the tempo, no export without the effects’ tail to make a loop, loop bounds typed blind',
      fr: 'Les clips audio, pour la première fois dans un passage. Mesures 33 à 36 exportées par « Quelques mesures », réimportées dans un projet neuf à 108 bpm (onglet Clips, « Importer de l’audio… »), bouclées avec la fin tapée « 5.1 », placées à la tête de lecture, fin posée par Ctrl+Maj+L (12) et coupée à la mesure 3 par Ctrl+E. Dans l’export, la seconde passe de la boucle retombe sur la source à l’échantillon près (décalage 0, résidu −53 dB ; la première passe diffère par le fondu d’entrée du placement). Des fichiers à 44,1 kHz (16 bits) et 96 kHz (32 bits flottants) s’importent à la bonne hauteur et à la bonne durée dans un projet à 48 kHz. Trouvé : à 108 bpm le libellé d’un placement audio bouclé compte une passe de moins (« joue sa boucle une fois, puis une partie de plus » pour huit mesures d’une boucle de quatre ; juste à 100 et 120 bpm), et Entrée sur un placement audio annonce « ouvert dans le piano roll » alors que rien ne s’ouvre (#1205). Six petits conforts sont allés dans #253 : rien ne dit que le clip ne suit pas le tempo, pas d’export sans la queue des effets pour fabriquer une boucle, des bornes de boucle tapées à l’aveugle',
    },
    {
      en: 'The arrangement in a narrow window with the Level panel and the device browser open (#1201, confirmed and measured in a comment). With both panels open the timeline is 220 px wide at 1440 px and 0 px from 1200 px; the main area is 56 px at 1000 px and 0 px from 900 to 761 px; with the Level panel alone at 1000 px the area is 352 px and the timeline 76 px; at 760 px the panel goes back over the view. #1200 verified: at 1440 px the panel no longer covers the arrangement, the grid or the mixer',
      fr: 'L’arrangement en fenêtre étroite avec le panneau Niveau et le Navigateur ouverts (#1201, confirmée et mesurée dans un commentaire). Les deux panneaux ouverts, la timeline fait 220 px à 1440 px et 0 px dès 1200 px ; la zone principale fait 56 px à 1000 px et 0 px de 900 à 761 px ; avec le panneau Niveau seul à 1000 px la zone fait 352 px et la timeline 76 px ; à 760 px le panneau repasse par-dessus. #1200 vérifiée : à 1440 px le panneau ne recouvre plus ni l’arrangement, ni la grille, ni le mixeur',
    },
    {
      en: 'Presets and the export dialog. The lead’s Reverb saved as a project preset (“Pièce du lead”), taken up on the voice from the name list: the two leads share a room in four gestures, and “Copy to my library” makes it available in another project. Found: in the device browser, typing “Pièce” then Enter inserts the bare Reverb, not the preset (Down then Enter inserts it) (#1204). Export options: WAV at 24 bit, 16 bit and 32-bit float, at 48, 44.1 and 96 kHz; the three files’ headers are the announced ones, and the predicted length and size are right but for the tail',
      fr: 'Les presets et la boîte d’export. La Reverb de l’accroche enregistrée comme preset du projet (« Pièce du lead »), reprise sur la voix par la liste des noms : les deux leads partagent une pièce en quatre gestes, et « Copier dans ma bibliothèque » la rend disponible dans un autre projet. Trouvé : dans le Navigateur, chercher « Pièce » puis Entrée insère la Reverb nue, pas le preset (↓ puis Entrée l’insère) (#1204). Options d’export : WAV en 24 bits, 16 bits et 32 bits flottants, à 48, 44,1 et 96 kHz ; les en-têtes des trois fichiers sont ceux annoncés, et la durée et la taille prévues sont justes à la queue près',
    },
    {
      en: '“Measure without” in the Level panel, two rounds of lead checks without exporting (#1185, #1190). First round: the hook at −9 dB read 1.1, 1.0 and 1.0 dB, at the edge of buried; its fader went up 1 dB and the second round gave 1.3, 1.2 and 1.2 dB, the exports’ figures within 0.1 dB. The voice read 2.0 to 2.2 dB from the first round. In bars 25 to 31 the same panel gave 1.8 dB without the held bass and 0.5 dB without the pad',
      fr: '« Mesurer sans » du panneau Niveau, deux tours de contrôle des leads sans exporter (#1185, #1190). Premier tour : l’accroche à −9 dB lisait 1,1, 1,0 et 1,0 dB, au bord d’enterrée ; son fader est monté de 1 dB et le second tour a donné 1,3, 1,2 et 1,2 dB, les chiffres des exports à 0,1 dB près. La voix lisait 2,0 à 2,2 dB dès le premier tour. Sur les mesures 25 à 31 le même panneau donnait 1,8 dB sans la basse tenue et 0,5 dB sans la nappe',
    },
  ],
  gaps: [
    {
      en: 'The Level panel and the device browser together leave nothing of the arrangement from 1200 px wide (#1201, confirmed with figures). A project preset is not found by its name in the device browser when Enter is pressed (#1204), and a looping audio clip’s label is wrong at some tempos (#1205); both new this day.',
      fr: 'Le panneau Niveau et le Navigateur ensemble ne laissent rien de l’arrangement dès 1200 px de large (#1201, confirmée chiffres à l’appui). Un preset de projet n’est pas trouvé par son nom dans le Navigateur quand on appuie sur Entrée (#1204), et le libellé d’un clip audio bouclé est faux à certains tempos (#1205) ; les deux sont nouvelles ce jour-là.',
    },
    {
      en: 'The Reverb at a partial mix leans with the note (#1162, confirmed, no new figure): a sine voice in solo with a 20 % mix goes from −2.7 to +1.5 dB between left and right by two-second slice, and no left-right meter shows it.',
      fr: 'La Reverb à mélange partiel penche selon la note (#1162, confirmée, pas de chiffre nouveau) : une voix sinus en solo avec un mélange de 20 % va de −2,7 à +1,5 dB entre gauche et droite par tranche de deux secondes, et aucun vumètre gauche-droite ne le montre.',
    },
    {
      en: 'An audio clip does not follow the tempo and nothing says so; “Copy to my library” announces nothing; a clip left empty stays in the project’s pool once its only placement is deleted; Ctrl+G does nothing from the loop end field. Six lines added to #253. No other export format and no export per track (already in #253).',
      fr: 'Un clip audio ne suit pas le tempo et rien ne le dit ; « Copier dans ma bibliothèque » n’annonce rien ; un clip vide reste dans la réserve du projet une fois son seul placement supprimé ; Ctrl+G ne fait rien depuis le champ de fin de boucle. Six lignes ajoutées à #253. Pas d’autre format d’export ni d’export par piste (déjà dans #253).',
    },
    {
      en: 'Not tried: a hardware MIDI device, the Boost mode, anything listened to. Nothing in the piece itself was hard to build; only the trials cost: setting a loop’s bounds without seeing them, and finding a preset through the browser’s search.',
      fr: 'Non essayé : un périphérique MIDI, le mode Boost, tout ce qui s’écoute. Rien n’a coûté dans le morceau lui-même ; seuls les essais ont coûté : poser les bornes d’une boucle sans les voir, et retrouver un preset par la recherche du Navigateur.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7728213019',
  tracks: [
    { name: 'Touches', color: '#f08098' },
    { name: 'Charley', color: '#f18a76' },
    { name: 'Basse', color: '#ea9356' },
    { name: 'Batterie', color: '#d99e3f' },
    { name: 'Nappe', color: '#c1ab3c' },
    { name: 'Accroche', color: '#a0b751' },
    { name: 'Voix', color: '#79bf72' },
  ],
  sections: [
    {
      name: {
        en: 'The first steps: the plucked chords alone on G m7, C 7, G m7, F maj7, the hi-hat entering on bar 5',
        fr: 'Les premières marches : les accords pincés seuls sur Sol m7, Do 7, Sol m7, Fa maj7, le charley qui entre à la mesure 5',
      },
      bars: 8,
      parts: 2,
    },
    {
      name: {
        en: 'The bass enters (9), then the kick drum (13)',
        fr: 'La basse entre (9), puis la grosse caisse (13)',
      },
      bars: 8,
      parts: 4,
    },
    {
      name: {
        en: 'The clap and the pad enter (17), the hook on bar 21 with its filter closed at 900 Hz; a clap roll on bar 24',
        fr: 'Le clap et la nappe entrent (17), l’accroche à la mesure 21 filtre fermé à 900 Hz ; un roulement de clap à la mesure 24',
      },
      bars: 8,
      parts: 7,
    },
    {
      name: {
        en: 'The break, no drums: B♭ maj7, C 7, A m7, D m7 two bars each, carried by a sine voice up to its one F5; a hi-hat returns on bar 29; bar 32 holds the voice for two beats, then silence',
        fr: 'Le break, sans batterie : Si♭ maj7, Do 7, La m7, Ré m7 deux mesures chacun, porté par une voix sinus jusqu’à son seul Fa5 ; un charley revient à la mesure 29 ; la mesure 32 tient la voix deux temps puis le silence',
      },
      bars: 8,
      parts: 5,
    },
    {
      name: {
        en: 'The peak on a third cycle (G m7, B♭ maj7, C 7, D m7): the hi-hat in sixteenth notes, the bass in octaves, the hook’s F5 on bar 34 and its filter opening an octave (33 to 45); the drums skip a beat on 40.4 and the bass stops on 48.3',
        fr: 'Le pic sur un troisième cycle (Sol m7, Si♭ maj7, Do 7, Ré m7) : le charley en doubles croches, la basse en octaves, le Fa5 de l’accroche à la mesure 34 et son filtre qui s’ouvre d’une octave (33 à 45) ; la batterie saute un temps à 40.4 et la basse s’arrête à 48.3',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'The way down begins: the hook leaves (49), then the pad and the clap (53), the kick alone from 53',
        fr: 'La descente commence : l’accroche sort (49), puis la nappe et le clap (53), la grosse caisse seule dès 53',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The last steps in reverse order: the kick (57), the bass (59), the hi-hat (61); the plucked chords stay alone and end on one G m7 left to ring',
        fr: 'Les dernières marches dans l’ordre inverse : la grosse caisse (57), la basse (59), le charley (61) ; les accords pincés restent seuls et finissent sur un Sol m7 laissé sonner',
      },
      bars: 8,
      parts: 4,
    },
  ],
} satisfies JourneyEntry
