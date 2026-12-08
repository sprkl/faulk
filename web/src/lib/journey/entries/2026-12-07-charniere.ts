import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-07',
  slug: 'charniere',
  title: 'Charnière',
  commit: 'b2d5d9f',
  genre: {
    en: 'Dark, warm electronic instrumental carried by the bass: a drop with fewer parts than the verse, hinged on two almost empty bars',
    fr: 'Instrumental électronique sombre et chaud, porté par la basse : un drop qui a moins de parties que le couplet, articulé par deux mesures presque vides',
  },
  bpm: 116,
  key: { tonic: 'D', mode: 'minor' },
  bars: 69,
  duration: 146.3,
  model: 'Claude Fable',
  style: 'morzak',
  skills: ['music-producer'],
  brief: {
    en: 'A song that turns on silence: D dorian in the verses (D minor, G major), D natural minor in the drops (D minor, D minor, B♭, C), 116 bpm, 72 bars on the sheet in the imposed form “Silence-hinged drop”. Four constraints: the drop has fewer parts than the verse (four against five) and no held harmony; the hook has three notes only (D, F, A) over two bars, with more silences than notes; the climbs are made by playing (filters, a phrase that gets shorter), not by stacking parts; the third that tips (G major at bar 56, G minor at 57) happens once, at the densest moment. The style profile is morzak. The brief also asked to check #1151 with a sidechain, to spend the free time on Sluice and its detection level (#1140), the launch grid and its chip, and note entry from the computer keyboard, to confirm the known limits (#1137, #1138, #1139, #1141), to check each lead in the Level panel and one section against an export, to read the left/right balance, and to compare the project’s notes with the sheet bar by bar.',
    fr: 'Un morceau qui tourne sur le silence : Ré dorien dans les couplets (Ré m, Sol majeur), Ré mineur naturel dans les drops (Ré m, Ré m, Si♭, Do), 116 bpm, 72 mesures sur la fiche dans la forme imposée « drop articulé par le silence ». Quatre contraintes : le drop a moins de parties que le couplet (quatre contre cinq) et aucune harmonie tenue ; l’accroche n’a que trois notes (Ré, Fa, La) sur deux mesures, plus de silences que de notes ; les montées se font en jouant (filtres, phrase qui raccourcit), pas en empilant des parties ; la tierce qui bascule (Sol majeur à la mesure 56, Sol mineur à 57) arrive une seule fois, au moment le plus dense. Le profil de style est morzak. Le brief demandait aussi de vérifier #1151 avec un sidechain, de passer le temps libre sur Sluice et son niveau de détection (#1140), la grille de lancement et sa pastille, et l’entrée de notes au clavier d’ordinateur, de confirmer les limites connues (#1137, #1138, #1139, #1141), de contrôler chaque lead au panneau Niveau et une section sur un export, de lire la balance gauche / droite, et de comparer les notes du projet à la fiche mesure par mesure.',
  },
  built: {
    en: 'The thirty-first day built through the interface only, and nothing of the sheet was dropped (the sheet plans 72 bars, the project and the audio hold 69: the last three bars of the tail are the resonance of the held chord, not clips): 6 tracks, 21 clips, 29 placements, 153 notes, 7 automation lanes, 19 devices. The whole arrangement took 9 minutes, the sounds 3, the lanes 3, the lead check 6 (three rounds for the plucked phrase, one for the hook). The saved project’s notes were compared with the sheet bar by bar: the 16 melodic clips are identical to their block (pitches, positions and lengths, checked again here from the exported note list), and the five drum clips were read back too (Beat leger 2 notes, Beat drop 6, Beat demi 3, Hat 8 4, Hat 16 12). One slip was caught on the way: the hi-hat in sixteenths, repeated with “Repeat”, landed every third sixteenth (16 notes instead of 12), so it was undone and played again beat by beat. Three touches after measuring went back into the sheet: the phrase’s starting cutoff (800 Hz to 1.2 kHz), its volume (a stepped lane, −13 dB on bars 1 to 8, −8 dB after) and a volume lane on the bass (−11 dB in the verses). The lead check was done in the Level panel (three rounds of eight readings for the plucked phrase, one for the hook), then with an export without the two leads (they never play together), and the two methods agree to 0.05 dB on the seven ranges compared. The plucked phrase adds 2.1 dB with the pad and the hi-hat alone (bars 1 to 8), 1.2 dB in the densest verse with its filter closed (9 to 16), 1.1 dB at the start of the opening (17 to 18, read on the export only), 1.9 dB at its end (21 to 24, 1.2 kHz to 3.2 kHz) and 1.5 dB as the hook an octave lower (42 to 49); the hook adds 1.6 dB in the drop (26 to 33 and 34 to 41), 1.5 dB in the second drop (51 to 54) and 1.2 dB at the end of its filter opening (55 to 57, 900 Hz to 1.8 kHz, an octave). On the exit (58 to 65) the hook is alone with the hi-hat, so the 27 dB there says nothing. At the first round the phrase was buried (0.2 to 0.3 dB in the verses): the filter was opened, its sustain raised and the verse bass lowered until the numbers above. The export: 2:26 (146.2 s, 69 bars and a tail), peak −0.3 dBFS, −19.1 dBFS RMS, crest factor 18.8 dB, 24 bits at 48 kHz. Left −19.19 and right −19.10 dBFS RMS (0.09 dB), sections 0.0 to 0.2 dB, except the bare verse (bars 1 to 8, 0.8 dB to the right: the pad’s reverb) and the final resonance (2 to 8 dB to the right, at −53 dBFS). RMS by section: bare verse −25.8, verse −18.9, build −19.3, first empty bar −27.0, drop −16.8, verse 2 −19.2, second empty bar −36.5, drop 2 −16.8, tip −17.1, exit −21.2, tail −25.8 dBFS. The project was saved and reopened with its 6 tracks, 29 placements, tempo, key and lanes as left; the three tries of the new features were undone afterwards, the saved folder came back identical except for the session file. The MP3 was encoded afterwards from the WAV, with no other processing. All of this was measured on the files, not listened to; what was left to the ear (the plucked phrase’s colour, the gate’s depth on the pad at 18 dB, the bare verse’s level 9 dB under the drop) is still to be listened to.',
    fr: 'Trente et unième jour construit par l’interface seule, et rien de la fiche n’a été abandonné (la fiche prévoit 72 mesures, le projet et l’audio en tiennent 69 : les trois dernières mesures de la queue sont la résonance de l’accord tenu, pas des clips) : 6 pistes, 21 clips, 29 placements, 153 notes, 7 couloirs d’automation, 19 devices. L’arrangement entier a pris 9 minutes, les sons 3, les couloirs 3, le contrôle des leads 6 (trois tours pour la phrase pincée, un pour l’accroche). Les notes du projet enregistré ont été comparées à la fiche mesure par mesure : les 16 clips mélodiques sont identiques à leur bloc (hauteurs, positions et longueurs, revérifiés ici dans la liste de notes exportée), et les cinq clips de batterie ont aussi été relus (Beat leger 2 notes, Beat drop 6, Beat demi 3, Hat 8 4, Hat 16 12). Un écart a été rattrapé en route : le charley en doubles croches, répété par « Répéter », s’était posé toutes les trois doubles croches (16 notes au lieu de 12) ; annulé et retapé temps par temps. Trois retouches après mesure sont revenues dans la fiche : la coupure de départ de la phrase (800 Hz puis 1,2 kHz), son volume (couloir en paliers, −13 dB sur les mesures 1 à 8, −8 dB ensuite) et un couloir de volume sur la basse (−11 dB dans les couplets). Le contrôle des leads s’est fait au panneau Niveau (trois tours de huit lectures pour la phrase pincée, un pour l’accroche), puis par un export sans les deux leads (ils ne jouent jamais ensemble), et les deux méthodes concordent à 0,05 dB près sur les sept plages comparées. La phrase pincée ajoute 2,1 dB avec la nappe et le charley seuls (mesures 1 à 8), 1,2 dB dans le couplet le plus dense filtre fermé (9 à 16), 1,1 dB au début de l’ouverture (17 à 18, lu sur l’export seulement), 1,9 dB à sa fin (21 à 24, 1,2 kHz à 3,2 kHz) et 1,5 dB comme accroche une octave plus bas (42 à 49) ; l’accroche ajoute 1,6 dB dans le drop (26 à 33 et 34 à 41), 1,5 dB dans le second drop (51 à 54) et 1,2 dB à la fin de l’ouverture de son filtre (55 à 57, 900 Hz à 1,8 kHz, une octave). Sur la sortie (58 à 65) l’accroche n’a que le charley avec elle : les 27 dB lus là ne disent rien. Au premier tour la phrase était enterrée (0,2 à 0,3 dB dans les couplets) : le filtre a été ouvert, son maintien relevé et la basse des couplets baissée jusqu’aux chiffres ci-dessus. L’export : 2 min 26 (146,2 s, 69 mesures et une queue), crête −0,3 dBFS, −19,1 dBFS RMS, facteur de crête 18,8 dB, 24 bits à 48 kHz. Gauche −19,19 et droite −19,10 dBFS RMS (0,09 dB), sections de 0,0 à 0,2 dB, sauf le couplet nu (mesures 1 à 8, 0,8 dB à droite : la réverbération de la nappe) et la résonance finale (2 à 8 dB à droite, à −53 dBFS). RMS par section : couplet nu −25,8, couplet −18,9, préparation −19,3, premier vide −27,0, drop −16,8, couplet 2 −19,2, second vide −36,5, drop 2 −16,8, bascule −17,1, sortie −21,2, queue −25,8 dBFS. Le projet a été enregistré puis rouvert avec ses 6 pistes, ses 29 placements, son tempo, sa tonalité et ses couloirs tels que laissés ; les trois essais des nouveautés ont été annulés ensuite, le dossier enregistré est revenu identique, au fichier de session près. Le MP3 a été encodé ensuite à partir du WAV, sans autre traitement. Tout cela est mesuré sur les fichiers, pas écouté ; ce qui a été laissé à l’oreille (la couleur de la phrase pincée, la profondeur de la porte sur la nappe à 18 dB, le niveau du couplet nu 9 dB sous le drop) reste à écouter.',
  },
  tested: [
    {
      en: 'The fix for #1151: with a Sluice on the pad listening to the hi-hat, the pad’s header keeps its name (48 px, “Nappe” readable) at rest and on hover, where the volume shows beside it (48 px). The “Listens to …” chip shrinks to 20 px (in the French interface it reads “É…”); its tooltip says everything (“Sluice on Nappe listens to Charley, not to Nappe. Open Sluice.”)',
      fr: 'Le correctif de #1151 : avec un Sluice sur la nappe qui écoute le charley, l’en-tête de Nappe garde son nom (48 px, « Nappe » lisible) au repos comme au survol, où le volume s’affiche à côté (48 px). La pastille « Écoute … » se réduit à 20 px et se lit « É… » ; son info-bulle dit tout (« Sluice sur Nappe écoute Charley, pas Nappe. Ouvrir Sluice. »)',
    },
    {
      en: 'Sluice and its detection level (#1140), tried for real: the verse 2 pad is chopped by the hi-hat (detection source: Charley; depth automated 0 to 18 dB in one step at bar 42); the Open / Closed state, the reduction and the level move in playback',
      fr: 'Sluice et son niveau de détection (#1140), essayés pour de bon : la nappe du couplet 2 est hachée par le charley (source de la détection : Charley ; profondeur automatisée de 0 à 18 dB en un palier à la mesure 42) ; l’état « Ouverte / Fermée », la réduction et le niveau bougent en lecture',
    },
    {
      en: 'The launch grid: the handle of a clip in the shelf drags onto a cell with the mouse (copy “Hook (2)”), a click launches it, the cell says it is playing and the track’s header carries a chip saying it plays from the grid (its tooltip says the grid holds Hook and its timeline stays silent until it is given back); “Back to the arrangement” gives it back. The chip shrinks to an icon, which reads better',
      fr: 'La grille de lancement : la poignée d’un clip de la réserve se glisse à la souris sur une case (copie « Hook (2) »), un clic la lance, la case dit « en lecture » et l’en-tête de la piste porte la pastille « Joue depuis la grille » (info-bulle : « La grille de lancement tient Hook : sa timeline reste muette tant qu’on ne la lui rend pas. ») ; « Revenir à l’arrangement » la rend. La pastille se réduit à une icône, plus lisible',
    },
    {
      en: 'Note entry from the computer keyboard: with a track armed, “Record” (“At bar 70”), a one-bar count-in, then four keys leave a four-note clip “Hook 1” (C, E, G, E) at bar 70, and “Record 4 notes (Hook)” in the History. Keys typed during the count-in leave nothing and the app says so (“Nothing was recorded.”). The three tries (scene, cell, take) were undone afterwards: the saved folder came back identical, except for the session file',
      fr: 'La prise au clavier d’ordinateur : piste armée, « Enregistrer » (« À la mesure 70 »), un décompte d’une mesure, puis quatre touches laissent un clip « Hook 1 » de quatre notes (Do, Mi, Sol, Mi) à la mesure 70 et « Enregistrer 4 notes (Hook) » dans l’Historique. Des touches tapées pendant le décompte ne laissent rien et l’app le dit (« Rien n’a été enregistré. »). Les trois essais (scène, case, prise) annulés ensuite : le dossier enregistré est revenu identique, au fichier de session près',
    },
    {
      en: 'The known limits: #1137 confirmed (Ctrl+V from a track header does nothing and says nothing); #1139 seen again (three rounds of eight readings, “Clear” between each, always; nothing new to add). #1138 and #1141 were not tried again. English read back at the end (“Listens to Charley”, “Detection level … Opens at −30.0 dB. Closes under −36.0 dB.”, “Key and scale: D Dorian”)',
      fr: 'Les limites connues : #1137 confirmée (Ctrl+V depuis l’en-tête de piste ne fait rien et ne dit rien) ; #1139 revue (trois tours de huit lectures, « Effacer » entre chaque, toujours ; rien de neuf à ajouter). #1138 et #1141 n’ont pas été réessayées. L’anglais relu en fin de passage (« Listens to Charley », « Detection level … Opens at −30.0 dB. Closes under −36.0 dB. », « Key and scale: D Dorian »)',
    },
  ],
  gaps: [
    {
      en: 'Sluice: the detection level stays above both thresholds while the gate reads “Closed”, so the closing threshold cannot be set by eye (#1153, new).',
      fr: 'Sluice : le niveau de détection reste au-dessus des deux seuils pendant que la porte est « Fermée » ; on ne peut pas poser le seuil de fermeture à l’œil (#1153, nouveau).',
    },
    {
      en: 'The lead check costs 4 ranges × 2 states × 4 rounds, about sixty gestures per round, and the panel has to be closed before touching a lane again (#1139). Correcting a volume lane point by point between two rounds takes three points and nine gestures each time (#1138 for multiple selection from the keyboard).',
      fr: 'Le contrôle des leads coûte 4 plages × 2 états × 4 tours, une soixantaine de gestes par tour, et le panneau est à fermer avant de retoucher un couloir (#1139). Corriger un couloir de volume point par point entre deux tours demande trois points et neuf gestes à chaque fois (#1138 pour la sélection multiple au clavier).',
    },
    {
      en: '“Repeat” on a figure that ends on a silence (a line in #253): the ghost-ghost-accent hi-hat had to be played again beat by beat. The clipboard follows its source: a placement copied at 2 bars then lengthened pastes at 16, where the notes of the day before said the copy kept its length (noted in #253, to settle).',
      fr: '« Répéter » sur une figure qui finit par un silence (ligne de #253) : le charley fantôme-fantôme-accent a dû être retapé temps par temps. Le presse-papiers suit sa source : un placement copié à 2 mesures puis allongé se colle à 16, alors que les notes de la veille disaient que la copie gardait sa longueur (noté dans #253, à trancher).',
    },
    {
      en: 'Not tried: the mouse at a precise position (stretching a clip by its edge, drawing a note, drawing a loop on the ruler: this session had no pointer tools with coordinates, only dragging one element onto another), a MIDI device, and holding a note on the computer keyboard (the driven key presses are instant: the recorded notes read “0 beats” long in the app).',
      fr: 'Non essayé : la souris à une position précise (étirer un clip par son bord, dessiner une note, tracer une boucle sur la règle : cette session n’avait pas d’outil de pointeur à coordonnées, seulement le glisser d’un élément vers un autre), un périphérique MIDI, et la tenue d’une note au clavier d’ordinateur (les appuis pilotés sont instantanés : les notes enregistrées se lisent « 0 temps » de longueur dans l’app).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7476234205',
  tracks: [
    { name: 'Basse', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Nappe', color: '#d99e3f' },
    { name: 'Pluck', color: '#c1ab3c' },
    { name: 'Hook', color: '#a0b751' },
  ],
  sections: [
    {
      name: {
        en: 'Verse: pad, plucked phrase, hi-hat; kick and bass come in at bar 9',
        fr: 'Couplet : nappe, phrase pincée, charley ; grosse caisse et basse entrent à la mesure 9',
      },
      bars: 16,
      parts: 5,
    },
    {
      name: {
        en: 'Build: no part added, the filter opens and the phrase gets shorter (8, 4, 2, then 1 beat)',
        fr: 'Préparation : aucune partie ajoutée, le filtre s’ouvre et la phrase raccourcit (8, 4, 2, puis 1 temps)',
      },
      bars: 8,
      parts: 5,
    },
    { name: { en: 'Empty bar: one note and its tail', fr: 'Vide : une note et sa queue' }, bars: 1, parts: 1 },
    {
      name: {
        en: 'Drop: drums, bass, three-note hook, hi-hat; no held harmony',
        fr: 'Drop : batterie, basse, accroche de trois notes, charley ; aucune harmonie tenue',
      },
      bars: 16,
      parts: 4,
    },
    {
      name: {
        en: 'Verse 2: the hook on the phrase’s sound, the pad chopped by the hi-hat',
        fr: 'Couplet 2 : l’accroche au son de la phrase, la nappe hachée par le charley',
      },
      bars: 8,
      parts: 5,
    },
    {
      name: { en: 'Empty bar 2: silence, only the reverb tails sound', fr: 'Vide 2 : silence, seules les queues de réverbération sonnent' },
      bars: 1,
      parts: 1,
    },
    {
      name: { en: 'Drop 2: the hook an eighth note late, the filter opens', fr: 'Drop 2 : l’accroche en retard d’une croche, le filtre s’ouvre' },
      bars: 4,
      parts: 4,
    },
    {
      name: {
        en: 'The tip: G major then G minor, the pad comes in for three bars',
        fr: 'La bascule : Sol majeur puis Sol mineur, la nappe entre pour trois mesures',
      },
      bars: 3,
      parts: 5,
    },
    { name: { en: 'Exit: the hook alone, the hi-hat fades out', fr: 'Sortie : l’accroche seule, le charley s’éteint' }, bars: 8, parts: 2 },
    { name: { en: 'Tail: a held chord and its resonance', fr: 'Queue : un accord tenu et sa résonance' }, bars: 4, parts: 2 },
  ],
} satisfies JourneyEntry
