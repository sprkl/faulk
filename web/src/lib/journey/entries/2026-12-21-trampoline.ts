import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-21',
  slug: 'trampoline',
  title: 'Trampoline',
  commit: '62dc448',
  genre: {
    en: 'Light and playful, leaning on the bass, at 112 bpm in F major. A verse with no tonic (it circles B♭ and C, the first F in the bass is the first beat of the drop), a build where the plucked phrase gets shorter while its filter opens, a bar of silence, then a drop that has fewer notes than the verse: a kick on every beat, a bouncing bass and a three-note hook (C, A, F). The second verse hands the hook to the plucked voice an octave higher; at the second silence the verse comes back as a recording, one bar of audio resampled from the project, and the same recording, looped on two beats, closes the track',
    fr: 'Clair et joueur, penché vers la basse, à 112 bpm en Fa majeur. Un couplet sans tonique (il tourne autour de Si♭ et Do, le premier Fa à la basse est le premier temps du drop), une montée où la phrase pincée se resserre pendant que son filtre s’ouvre, une mesure de silence, puis un drop qui a moins de notes que le couplet : une grosse caisse sur chaque temps, une basse qui rebondit et un hook de trois notes (Do, La, Fa). Le second couplet confie le hook à la voix pincée une octave plus haut ; au second silence le couplet revient comme un enregistrement, une mesure d’audio rééchantillonnée du projet, et ce même enregistrement, bouclé sur deux temps, ferme le morceau',
  },
  bpm: 112,
  key: { tonic: 'F', mode: 'major' },
  bars: 71,
  duration: 151.9,
  model: 'Claude Fable',
  skills: ['music-producer'],
  brief: {
    en: 'No style profile; the imposed form is F2, a drop hinged on a silence, planned at 72 bars of 4/4 (16 + 8 + 1 + 16 + 8 + 1 + 7 + 15). Three constraints: never more than three tracks at once, from start to end (the drop has no more parts than the verse, and fewer notes); the hook has three notes only, F, A and C, in all its states; no kick before the drop (26.1) and no hi-hat inside the drops. Two hypotheses: no fade on an audio clip, so the end of the recording closes with a volume lane; no noise in the Oscillator, so the build is the phrase getting shorter and the filter opening, with no breath. The brief asked to explore what the last runs had not touched, the clip grid (scenes, launching), the audio track (import an exported WAV, place it, loop it, trim it) and live recording from the computer keyboard, and to use at least one of them in the track; to confirm the known limits (#1162, the comfort lines of #253, no noise source and no detune in the Oscillator, no fade on a clip) and to check each lead against the mix with “Measure without” in the Level panel.',
    fr: 'Aucun profil de style ; la forme imposée est F2, un drop charnière de silence, prévue à 72 mesures de 4/4 (16 + 8 + 1 + 16 + 8 + 1 + 7 + 15). Trois contraintes : jamais plus de trois pistes à la fois, du début à la fin (le drop n’a pas plus de parties que le couplet, et moins de notes) ; le hook n’a que trois notes, Fa, La et Do, dans tous ses états ; pas de grosse caisse avant le drop (26.1) et pas de charley dans les drops. Deux hypothèses : pas de fondu sur un clip audio, donc la fin de l’enregistrement se ferme par un couloir de volume ; pas de bruit dans l’Oscillator, donc la montée est la phrase qui se resserre et le filtre qui s’ouvre, sans souffle. Le brief demandait d’explorer ce que les derniers passages n’avaient pas touché, la grille de clips (scènes, lancement), la piste audio (importer un WAV exporté, le placer, le boucler, le rogner) et l’enregistrement en direct au clavier de l’ordinateur, et d’en utiliser au moins un dans le morceau ; de confirmer les limites connues (#1162, les lignes de confort de #253, ni source de bruit ni désaccord dans l’Oscillator, pas de fondu sur un clip) et de contrôler chaque lead dans le mix avec « Mesurer sans » du panneau Niveau.',
  },
  built: {
    en: 'The forty-fifth day built through the interface only, and the whole sheet was built: 7 tracks (6 MIDI and one audio), 19 clips (17 MIDI and 2 audio), 23 placements, 210 notes, 4 lanes of 17 points in all, 15 effects (5 Filters, 4 Reverbs, 2 Echos, 2 Compressors, one of them listening to the Beat track, a Bloom and a Ceiling), 8 markers and one scene. By the workstation’s clock, six minutes went from the first track to the first complete folder, and five more to four rounds of lead checks. The drop was written in the clip grid (a scene renamed “Drop”, three clips, launched, then sent to the arrangement at bar 26 as linked clips) and the audio track holds a resampled export of the plucked phrase: bars 1 and 2 of the Pincé alone exported from the project, imported on the audio track and placed at bar 50, the second silence, then a copy looped on its first two beats for four passes at 69 to 70. The page was driven by batches of gestures sent to a Chromium started by the agent, the shared browser tools being blocked. The folder was read back with the sheet before the first export and again at the end: the 12 melodic clips (161 notes) match bar by bar, the 5 drum clips (49 hits) step by step and velocity by velocity, the placements follow the windows of the sheet and the four lanes carry its positions and curves. The folder was reopened after “New project”: tracks, placements, markers, 112 bpm, F major, lanes and the two audio clips came back, and the Level panel read the same figures as before. The sheet plans 72 bars; the exported audio, 2:31.9 long, ends in bar 71 (the last bars are the tail of the recording), so the entry counts 71. The pack holds the project with its audio, 1.49 MB.',
    fr: 'Quarante-cinquième jour construit par l’interface seule, et toute la fiche a été construite : 7 pistes (6 MIDI et une audio), 19 clips (17 MIDI et 2 audio), 23 placements, 210 notes, 4 couloirs de 17 points au total, 15 effets (5 Filters, 4 Reverbs, 2 Echos, 2 Compressors dont un qui écoute la piste Beat, un Bloom et un Ceiling), 8 marqueurs et une scène. D’après l’horloge du poste, six minutes de la première piste au premier dossier complet, et cinq de plus pour quatre tours de contrôle des leads. Le drop a été écrit dans la grille de clips (une scène renommée « Drop », trois clips, lancée, puis envoyée dans l’arrangement à la mesure 26 en clips liés) et la piste audio porte un export rééchantillonné de la phrase pincée : les mesures 1 et 2 du Pincé seul exportées du projet, importées sur la piste audio et placées à la mesure 50, le second silence, puis une copie bouclée sur ses deux premiers temps pour quatre passes en 69 à 70. La page a été pilotée par lots de gestes envoyés à un Chromium lancé par l’agent, le navigateur partagé étant bloqué. Le dossier a été relu avec la fiche avant le premier export puis à la fin : les 12 clips mélodiques (161 notes) sont conformes mesure par mesure, les 5 clips de batterie (49 coups) pas par pas et vélocité par vélocité, les placements suivent les fenêtres de la fiche et les quatre couloirs portent ses positions et ses courbes. Le dossier a été rouvert après « Nouveau projet » : pistes, placements, marqueurs, 112 bpm, Fa majeur, couloirs et les deux clips audio sont revenus, et le panneau Niveau a relu les mêmes chiffres qu’avant. La fiche prévoit 72 mesures ; l’audio exporté, long de 2:31,9, s’arrête dans la mesure 71 (les dernières mesures sont la queue de l’enregistrement), l’entrée en compte donc 71. Le pack contient le projet avec son audio, 1,49 Mo.',
  },
  tested: [
    {
      en: 'The clip grid, used in the track: a scene added and renamed “Drop”; a click on an empty cell then Enter creates the clip and opens the piano roll; three clips written (Beat D, Bass D, Hook). “Launch Drop” puts the three cells “playing” and starts the transport from the playhead; “Stop Hook” puts its cell “stopped”; a click on the cell reads “waiting”, then “playing” on the next bar; “Stop all”, Stop, “Back to the arrangement” (“All tracks follow their timeline.”). Then Ctrl+G 26 and “Send the scene to the arrangement (linked)”: “Drop placed, clips: 3, bars 26 to 29”. Ctrl+Shift+L 41 is refused as a whole, with the reason (“Not lengthened: Beat D fill, bars 41 to 41, is in the way”); 40 gives “3 clips lengthened to the end of bar 40”. In a trial project, launching scene 2 while scene 1 plays puts its clip “waiting” and the audio clip of scene 1, with no replacement, “stop waiting”, and everything switches on the bar. Right, and readable. Two comfort lines: a cell does not show where its loop is, and the pool writes “Grid · ·” for a scene never renamed',
      fr: 'La grille de clips, utilisée dans le morceau : une scène ajoutée et renommée « Drop » ; un clic sur une case vide puis Entrée crée le clip et ouvre le piano roll ; trois clips écrits (Beat D, Bass D, Hook). « Lancer Drop » passe les trois cases « en lecture » et lance le transport depuis la tête de lecture ; « Arrêter Hook » passe sa case « à l’arrêt » ; un clic sur la case la dit « en attente », puis « en lecture » à la barre suivante ; « Tout arrêter », Stop, « Revenir à l’arrangement » (« Toutes les pistes suivent leur timeline. »). Puis Ctrl+G 26 et « Envoyer la scène dans l’arrangement (liée) » : « Drop posée, clips : 3, mesures 26 à 29 ». Ctrl+Maj+L 41 est refusé en entier, avec la raison (« Non allongé : Beat D fill, mesures 41 à 41, est sur le chemin ») ; 40 donne « 3 clips allongés jusqu’à la fin de la mesure 40 ». Dans un projet d’essai, lancer la scène 2 pendant que la 1 joue passe son clip « en attente » et le clip audio de la scène 1, sans remplaçant, « arrêt en attente », et tout bascule à la barre. Juste, et lisible. Deux lignes de confort : une case ne montre pas où en est sa boucle, et la réserve écrit « Grille · · » pour une scène jamais renommée',
    },
    {
      en: 'The audio track, used in the track: the Pincé in solo, export “A few bars” 1 to 2 (6 s with the tail), then Clips tab of the audio track > “Import audio…”: the clip arrives “Not placed”. “Place at the playhead” at 50: “bar 50 beat 1 to 52 beat 4, the last beat in part”; Ctrl+Shift+L 50 makes it one bar. “Place a copy” at 69, then the “Loop” button (proposed end 3.4, the end of the file), start 1.1, end 1.3, Ctrl+Shift+L 70: “plays its loop 4 times”. All of it came back on reopening. In the trial project the whole 43.7 MB export of the track imports in one second, both edges of an audio clip can be dragged (the right one brings the end back, 71 to 53; the left one trims the start, 1 to 9, leaving the content in place: the Level panel reads −22.6 dBFS on bar 50 of the trimmed clip, as on bar 50 of the file), Ctrl+E cuts it at the playhead (“Clips cut: 1”, the pieces linked) and a right click opens a menu of eleven actions. Missing: a fade, and an audio recording (no Rec button on an audio track, #86 and #88, open): resampling goes through the export and the import, about ten gestures and two file pickers',
      fr: 'La piste audio, utilisée dans le morceau : le Pincé en solo, export « Quelques mesures » 1 à 2 (6 s avec la queue), puis onglet Clips de la piste audio > « Importer de l’audio… » : le clip arrive « Non placé ». « Placer à la tête de lecture » à 50 : « mesure 50 temps 1 à 52 temps 4, le dernier temps en partie » ; Ctrl+Maj+L 50 en fait une mesure. « Placer une copie » à 69, puis le bouton « Boucle » (fin proposée 3.4, la fin du fichier), début 1.1, fin 1.3, Ctrl+Maj+L 70 : « joue sa boucle 4 fois ». Tout est revenu à la réouverture. Dans le projet d’essai, l’export entier du morceau (43,7 Mo) s’importe en une seconde, les deux bords d’un clip audio se tirent (le droit ramène la fin, 71 à 53 ; le gauche rogne le début, 1 à 9, en laissant le contenu à sa place : le panneau Niveau lit −22,6 dBFS à la mesure 50 du clip rogné, comme à la mesure 50 du fichier), Ctrl+E le coupe à la tête de lecture (« Clips coupés : 1 », morceaux liés) et un clic droit ouvre un menu de onze actions. Ce qui manque : un fondu, et un enregistrement audio (pas de bouton Rec sur une piste audio, #86 et #88, ouverts) : rééchantillonner passe par l’export et l’import, une dizaine de gestes et deux sélecteurs de fichiers',
    },
    {
      en: 'Live recording from the computer keyboard, in the trial project only (not in the track): it works. Rec on the track row, the transport’s Record button (“At bar 1”), a one-bar count-in, then keys held 400 to 900 ms at 120 bpm: “Record 7 notes (Synth)”, a clip “Synth 1” on bars 1 to 3, the notes where they were played, a chord of three keys held together included. “Quantize” on the selection: “Notes moved on the grid: 7” (starts at 2.25, 3.25…; lengths stay). A second take at the same place is added to the same clip. With the loop on (bars 5 to 6), three passes of one note each give a single clip with the three notes stacked. Velocity is 100 for every key (expected from a computer keyboard). No count-in setting in the transport (one bar, always: the recording interface is #89, open). A real MIDI controller was not tried',
      fr: 'L’enregistrement en direct au clavier de l’ordinateur, dans le projet d’essai seulement (pas dans le morceau) : il marche. Rec sur la ligne de la piste, bouton Enregistrer du transport (« À la mesure 1 »), décompte d’une mesure, puis des touches tenues 400 à 900 ms à 120 bpm : « Enregistrer 7 notes (Synth) », un clip « Synth 1 » aux mesures 1 à 3, les notes là où elles ont été jouées, un accord de trois touches tenues ensemble compris. « Quantifier » sur la sélection : « Notes déplacées sur la grille : 7 » (débuts à 2.25, 3.25… ; les longueurs restent). Une seconde prise au même endroit s’ajoute au même clip. Avec la boucle allumée (mesures 5 à 6), trois passes d’une note chacune donnent un seul clip avec les trois notes superposées. La vélocité vaut 100 pour toutes les touches (attendu au clavier de l’ordinateur). Pas de réglage du décompte dans le transport (une mesure, toujours : l’interface d’enregistrement est #89, ouverte). Un vrai contrôleur MIDI n’a pas été essayé',
    },
    {
      en: 'Lead check with “Measure without”, first in the Level panel then on one export per lead (the mixer’s mute button, restored afterwards); every stretch reads between 1.16 and 2.88 dB at the end. The Pincé: 2.78 dB on bars 9 to 16, 2.27 on 17 to 18 with its filter closed, 2.88 on 23 to 24 at the end of its opening, 1.59 on 42 to 49 (the pinched hook of the second verse), 2.33 on 62 to 65 and 2.80 on 66 to 67. The Hook: 1.20 dB on 26 to 33, 1.16 on 34 to 40 and 1.28 on 51 to 57. On bars 58 to 61 the Pincé plays alone (a constraint of the form) and the difference means nothing there (−24.8 against −64.5 dBFS). The first round (Pincé at −9 dB, Hook at −8 dB) read 3.5, 3.0, 4.2 at the end of the opening, 1.0, 2.3 and 3.3 dB for the Pincé and 0.9 dB (buried) for the Hook: the Pincé went to −10.5 dB with a 2 dB drop during its opening, then steps in a volume lane (−7.5 dB on 42, −9 on 58, −10 on 66), and the Hook took three rounds, ending at −7 dB with its filter at 2.4 kHz and the drums 1 dB lower, 1 dB under the bass fader, not the 2 to 4 dB of the rule: under a kick on every beat, a square of three sixteenth notes a bar reads buried at 2 dB under the bass. Global peak −0.33 dBFS, −18.47 dBFS RMS (the drops −15.4 to −15.8, the verse −21.1, the empty bar −28.6, the second silence −22.6); the left and right sides differ by 0.19 dB (to the right) and mono loses 0.11 dB',
      fr: 'Contrôle des leads avec « Mesurer sans », d’abord au panneau Niveau puis sur un export par lead (le bouton Couper du mixeur, rétabli ensuite) ; à la fin chaque tranche se lit entre 1,16 et 2,88 dB. Le Pincé : 2,78 dB sur les mesures 9 à 16, 2,27 sur 17 à 18 filtre fermé, 2,88 sur 23 à 24 à la fin de son ouverture, 1,59 sur 42 à 49 (le hook pincé du second couplet), 2,33 sur 62 à 65 et 2,80 sur 66 à 67. Le Hook : 1,20 dB sur 26 à 33, 1,16 sur 34 à 40 et 1,28 sur 51 à 57. Sur 58 à 61 le Pincé joue seul (une contrainte de la forme) et l’écart n’y a pas de sens (−24,8 contre −64,5 dBFS). Le premier tour (Pincé à −9 dB, Hook à −8 dB) lisait 3,5, 3,0, 4,2 en fin d’ouverture, 1,0, 2,3 et 3,3 dB pour le Pincé et 0,9 dB (enterré) pour le Hook : le Pincé est passé à −10,5 dB avec une baisse de 2 dB pendant son ouverture, puis des paliers dans un couloir de volume (−7,5 dB à 42, −9 à 58, −10 à 66), et le Hook a demandé trois tours, pour finir à −7 dB avec son filtre à 2,4 kHz et la batterie 1 dB plus bas, 1 dB sous le fader de la basse, pas les 2 à 4 dB de la règle : sous une grosse caisse sur chaque temps, un carré de trois doubles croches par mesure se lit enterré à 2 dB sous la basse. Crête globale −0,33 dBFS, −18,47 dBFS RMS (les drops −15,4 à −15,8, le couplet −21,1, la mesure vide −28,6, le second silence −22,6) ; la gauche et la droite diffèrent de 0,19 dB (vers la droite) et le mono perd 0,11 dB',
    },
    {
      en: '#1162 confirmed again: the verse leans 0.7 dB to the right while the hi-hat sits at L20; without the Pincé, bars 23 to 24 (the pad’s C, F, B♭ chord, Reverb at 40 %) come out 1.8 dB louder on the right and the tail of bar 25 2.3 dB louder; nothing on screen shows it, so no ticket comment was added. The Compressor of the bass, listening to the Beat, reads “Beat” in the detection source list after typing (threshold −18 dB, ratio 3, release 120 ms). Still true: no noise source and no detune in the Oscillator; no fade on a clip; three of the comfort lines of #253 are still there (the export name offered, the dragged edge that announces nothing, the Level panel’s difference to 0.1 dB)',
      fr: '#1162 confirmée de nouveau : le couplet penche de 0,7 dB à droite alors que le charley est à L20 ; sans le Pincé, les mesures 23 à 24 (l’accord Do, Fa, Si♭ de la nappe, Reverb à 40 %) sortent 1,8 dB plus fort à droite et la queue de la mesure 25 2,3 dB ; rien à l’écran ne le montre, aucun commentaire n’a donc été ajouté au ticket. Le Compressor de la basse, qui écoute le Beat, lit « Beat » dans la liste « Source de la détection » après la frappe (seuil −18 dB, ratio 3, relâchement 120 ms). Toujours vrai : ni source de bruit ni désaccord dans l’Oscillator ; pas de fondu sur un clip ; trois lignes de confort de #253 sont toujours là (le nom d’export proposé, le bord tiré sans annonce, l’écart du panneau Niveau à 0,1 dB)',
    },
  ],
  gaps: [
    {
      en: 'No fade in or out on an audio clip (#1237, new, to triage). It showed twice in this track: the clip at bar 50 stops dead at 51.1, and the closing loop could only die out through a volume lane on the whole track (three points for one clip, which also lower what enters the Reverb). Left as it is, the drum of the second drop covers the cut at 51.1.',
      fr: 'Pas de fondu d’entrée ni de sortie sur un clip audio (#1237, nouveau, à trier). Il s’est vu deux fois dans ce morceau : le clip de la mesure 50 s’arrête net à 51.1, et la boucle de fin n’a pu s’éteindre que par un couloir de volume sur toute la piste (trois points pour un clip, qui baissent aussi l’entrée de la Reverb). Laissé tel quel, la grosse caisse du drop 2 couvre la coupe à 51.1.',
    },
    {
      en: 'Resampling a section is possible but long: solo, export box (range, name), end of the solo, audio track, Clips tab, import, about ten gestures and two file pickers, and the file carries the master chain (Compressor and Ceiling included). A reverb that leans (#1162) shows nothing on screen: no meter separates left from right. And the Hook took three rounds to leave 0.9 dB, because the rule of the faders (2 to 4 dB under the bass) does not hold for a square with short notes; the Level panel makes each round short (twenty seconds).',
      fr: 'Rééchantillonner une section se fait mais c’est long : solo, boîte d’export (plage, nom), fin du solo, piste audio, onglet Clips, import, une dizaine de gestes et deux sélecteurs de fichiers, et le fichier porte la chaîne du master (Compressor et Ceiling compris). Une Reverb qui penche (#1162) ne montre rien à l’écran : aucun vumètre ne sépare la gauche de la droite. Et le Hook a demandé trois tours pour sortir de 0,9 dB, la règle des faders (2 à 4 dB sous la basse) ne tenant pas pour un carré aux notes brèves ; le panneau Niveau rend chaque tour court (vingt secondes).',
    },
    {
      en: 'Two loop lengths mean two audio clips: the loop is a setting of the clip in the pool, not of the placement, so “Place a copy” comes first, then the loop. Clear once known. There is still no noise or detune in the Oscillator (the build goes without a breath), and no audio recording on an audio track. No part of the sheet was given up.',
      fr: 'Deux longueurs de boucle font deux clips audio : la boucle est un réglage du clip dans la réserve, pas du placement, donc « Placer une copie » d’abord, puis la boucle. Clair une fois su. Toujours ni bruit ni désaccord dans l’Oscillator (la montée se passe de souffle), et pas d’enregistrement audio sur une piste audio. Aucune partie de la fiche n’a été abandonnée.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7906018396',
  tracks: [
    { name: 'Nappe', color: '#f08098' },
    { name: 'Pincé', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Beat', color: '#d99e3f' },
    { name: 'Basse', color: '#c1ab3c' },
    { name: 'Hook', color: '#a0b751' },
    { name: 'Souvenir', color: '#79bf72' },
  ],
  sections: [
    {
      name: {
        en: 'The verse (1): B♭ maj7, C, D m, A m7 two bars each, twice, with no tonic; the plucked two-bar phrase over it, the hi-hat coming in on 5',
        fr: 'Le couplet (1) : Si♭ maj7, Do, Ré m, La m7 de deux mesures chacun, deux fois, sans tonique ; la phrase pincée de deux mesures par-dessus, le charley entrant à la 5',
      },
      bars: 16,
      parts: 3,
    },
    {
      name: {
        en: 'The build (17): the phrase gets shorter (8 beats, 4, 2, 1, then half a beat climbing to the F) while its filter opens from 800 Hz to 2.4 kHz; the pad climbs G m7, A m7, B♭ maj7, C 7 sus4; the hi-hat tightens to sixteenths on 21; everything but the pad stops on the last beat of 24',
        fr: 'La montée (17) : la phrase se resserre (8 temps, 4, 2, 1, puis un demi-temps qui grimpe jusqu’au Fa) pendant que son filtre s’ouvre de 800 Hz à 2,4 kHz ; la nappe monte Sol m7, La m7, Si♭ maj7, Do 7 sus4 ; le charley se resserre en doubles croches à la 21 ; tout sauf la nappe se tait au dernier temps de 24',
      },
      bars: 8,
      parts: 4,
    },
    {
      name: {
        en: 'Empty bar (25): nothing but the tails, the pad’s Reverb and the pluck’s Echo, at −28.6 dBFS RMS',
        fr: 'Vide (25) : rien que les queues, la Reverb de la nappe et l’Echo du pincé, à −28,6 dBFS RMS',
      },
      bars: 1,
      parts: 1,
    },
    {
      name: {
        en: 'The drop (26): the first F in the bass and the first kick, then a kick on every beat, a clap on 2 and 4, the bass bouncing on F, F, D m, B♭ / C and the three-note hook between its notes; the drums skip a beat on 33.4, the bass stops on 41.3 and a clap roll closes it',
        fr: 'Le drop (26) : le premier Fa à la basse et la première grosse caisse, puis une grosse caisse sur chaque temps, un clap sur 2 et 4, la basse qui rebondit sur Fa, Fa, Ré m, Si♭ / Do et le hook de trois notes entre ses notes ; la batterie saute un temps à 33.4, la basse s’arrête à 41.3 et un roulement de clap ferme la section',
      },
      bars: 16,
      parts: 4,
    },
    {
      name: {
        en: 'The second verse (42): the hook goes to the plucked voice an octave higher over a halved drum and a new pad (D m7, B♭ maj7, G m7, C)',
        fr: 'Le second couplet (42) : le hook passe à la voix pincée une octave plus haut sur une batterie divisée par deux et une nappe nouvelle (Ré m7, Si♭ maj7, Sol m7, Do)',
      },
      bars: 8,
      parts: 3,
    },
    {
      name: {
        en: 'Second empty bar (50): everything stops on the bar and the verse comes back as a recording, one bar of the resampled phrase alone, cut dead at 51.1',
        fr: 'Second vide (50) : tout s’arrête à la barre et le couplet revient comme un enregistrement, une mesure de la phrase rééchantillonnée seule, coupée net à 51.1',
      },
      bars: 1,
      parts: 1,
    },
    {
      name: {
        en: 'The second drop (51): seven bars, cut one bar before the end of its cycle; the hook turned over (it climbs and ends on the F) over a bass that starts from B♭; the drums stop a beat early, on 57.4',
        fr: 'Le second drop (51) : sept mesures, coupées une mesure avant la fin du cycle ; le hook renversé (il monte et finit sur le Fa) sur une basse qui part de Si♭ ; la batterie s’arrête un temps avant, à 57.4',
      },
      bars: 7,
      parts: 3,
    },
    {
      name: {
        en: 'The way out (58): the pinched hook alone, its filter closing from 2 kHz to 700 Hz, the pad coming back on 62 under it (B♭ maj7, C)',
        fr: 'La sortie (58) : le hook pincé seul, son filtre qui se referme de 2 kHz à 700 Hz, la nappe qui revient en 62 sous lui (Si♭ maj7, Do)',
      },
      bars: 8,
      parts: 2,
    },
    {
      name: {
        en: 'The end (66 to 71): the verse phrase once more on the F major chord, held three bars, the only F major of the pad; from 69 the recording looped on two beats, four passes, closed by the volume lane. The sheet plans 72 bars, the exported audio ends in bar 71',
        fr: 'La fin (66 à 71) : la phrase du couplet revient une fois sur l’accord de Fa majeur, tenu trois mesures, le seul Fa majeur de la nappe ; dès 69 l’enregistrement bouclé sur deux temps, quatre passes, refermé par le couloir de volume. La fiche prévoit 72 mesures, l’audio exporté s’arrête dans la mesure 71',
      },
      bars: 6,
      parts: 2,
    },
  ],
} satisfies JourneyEntry
