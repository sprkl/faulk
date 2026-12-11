import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-11',
  slug: 'reflux',
  title: 'Reflux',
  commit: 'f0a6aca',
  genre: {
    en: 'Melodic electronic instrumental, bright then nostalgic, in A major then B major: the piece opens on its peak, with the six-note hook in bar 1, then strips down, grows back on a held bass note, restates the hook on other chords, and everything rises a tone and comes apart, down to the hook alone on a soft voice and a chord that never resolves',
    fr: 'Instrumental électronique mélodique, lumineux puis nostalgique, en La majeur puis Si majeur : le morceau s’ouvre sur son sommet, l’accroche de six notes dès la mesure 1, puis se dépouille, repousse sur une note de basse tenue, redit l’accroche sur d’autres accords, et tout monte d’un ton et se défait, jusqu’à l’accroche seule sur une voix douce et un accord qui ne se résout pas',
  },
  bpm: 122,
  key: { tonic: 'A', mode: 'major' },
  bars: 80,
  duration: 161.3,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'drifting-cycles',
  brief: {
    en: 'Style profile “drifting-cycles”, in the imposed form F1 “Reverse arc” (the peak first), 80 bars of 4/4 at 122 bpm (the profile’s dance reading). Nothing new in the product since yesterday except the Journey page (#1168), so the run explored what the last days had not checked: Ripple’s LFO set to “1 bar”, Undo and Redo over a long session, the loop and the metronome, the grid and snapping, mouse gestures, audio import and recording. Three constraints: one cycle of four chords per section with D (maj9 or add9) as the anchor chord of the three cycles in A major, cycle 1 coming back transposed after the rise (profile); a late rise of a tone at bar 57, after a lightened bar and a common note (profile); and a hook of six notes that never plays anything else (the run’s own). The brief also asked to confirm the known limits (#1137, #1138, #1139, #1141, #1162), to stay in 4/4 (#1167), to check each lead against the mix, and to compare the project’s notes with the sheet.',
    fr: 'Profil de style « drifting-cycles », dans la forme imposée F1 « Arc inversé » (le sommet d’abord), 80 mesures de 4/4 à 122 bpm (la lecture « danse » du profil). Rien de neuf dans le produit depuis hier, sauf la page Journey (#1168) : le passage a donc exploré ce que les derniers jours n’avaient pas vérifié : le LFO de Ripple calé sur « 1 mesure », Annuler et Rétablir sur une longue séance, la boucle et le métronome, la grille et le magnétisme, les gestes de souris, l’import audio et l’enregistrement. Trois contraintes : un cycle de quatre accords par section avec Ré (maj9 ou add9) pour accord d’ancrage des trois cycles en La majeur, le cycle 1 revenant transposé après la montée (profil) ; une montée tardive d’un ton à la mesure 57, après une mesure allégée et une note commune (profil) ; et une accroche de six notes qui ne joue jamais rien d’autre (celle du passage). Le brief demandait aussi de confirmer les limites connues (#1137, #1138, #1139, #1141, #1162), de rester en 4/4 (#1167), de contrôler chaque lead dans le mix et de comparer les notes du projet à la fiche.',
  },
  built: {
    en: 'The thirty-fifth day built through the interface only, and the whole sheet was built: 7 tracks, 23 clips, 30 placements, 332 notes, 7 automation lanes (31 points), 22 devices and one change of key (B major at bar 57). From the first clip to the last placement it took 10 minutes, the sounds and the mix 3, the lanes 3, the Level panel 3 (three rounds) and the exports and measurements 9 (three rounds of three exports). The saved project’s notes were compared with the sheet bar by bar, twice (after entry, then on the final folder): the 20 melodic clips are identical to their blocks, first time and with no retouch; the three drum clips were read back from their note lists, and the 30 placements are the arrangement’s, windows included. The seven lanes were read back on screen, point by point. Four volume lanes (pad, bass, hook, voice) were added or retouched after measuring and went back into the sheet. The sheet differs from the project in three ways: the arpeggio’s clips are the pad’s held chords pasted on its track, which Cascade arpeggiates, so what Cascade plays is not in the sheet; the common note of the rise is played again at bar 57 as a second clip, not held, because the notation does not tie a note from one section to the next; and Ripple’s mix lane has four points in the project (bars 1, 17, 21 and 25) against the three of the sheet’s block (17, 21 and 24.4), which tells the difference in prose. Lead check, with one export per lead muted (the two leads sound together in places): 15 ranges out of 17 are in the 1 to 3 dB window. The hook adds 1.42 dB (bars 1 to 16), 2.0 to 2.1 dB over the pad alone (17 to 24), 1.81 dB with its filter closed (33 to 36), 1.58 dB at the end of the opening (37 to 40) and 1.4 to 1.5 dB at the second peak and after the rise. The voice adds 2.14 dB as the counter-melody (29 to 32), 1.17 dB with the hook (33 to 40), 1.39 dB in the phrase (59 to 64), 2.26 and 2.34 dB without kick and clap (65 to 70; the hi-hat plays to 73) and 1.8 to 2.3 dB in the last voice. Outside the window, left and said: the common note at bars 55 and 56 (0.68 and 0.91 dB), a voice under the full second peak whose lane is already at −7 dB, 1 dB under the bass. Levels by section go from −24.7 dBFS RMS (bars 69 to 72) to −14.6 dBFS (bars 33 to 36 and 57 to 60); the opening peak is at −15.4 dBFS, and bars 33 to 36 and 57 to 60 come out 0.8 dB above it, bars 37 to 40 0.4 dB because two melodies sound together there (left as is). Balance: within 0.4 dB up to bar 56 (0.4 dB to the right in bars 29 to 32, 0.2 dB or less elsewhere), then 0.3 to 0.5 dB to the left (57 to 64), 1.6 dB (69 to 72) and 1.0 dB (77 to 80) after the voice was panned to R30. The export: peak −0.3 dBFS, −16.5 dBFS RMS, crest factor 16.2 dB, 2:41 (320 beats at 122 bpm are 157.4 s, and the tail adds the rest). All of this was measured on the files, not listened to.',
    fr: 'Trente-cinquième jour construit par l’interface seule, et toute la fiche a été construite : 7 pistes, 23 clips, 30 placements, 332 notes, 7 couloirs d’automation (31 points), 22 devices et un changement de tonalité (Si majeur à la mesure 57). Du premier clip au dernier placement : 10 minutes ; les sons et le mix 3 ; les couloirs 3 ; le panneau Niveau 3 (trois tours) ; les exports et les mesures 9 (trois tours de trois exports). Les notes du projet enregistré ont été comparées à la fiche mesure par mesure, deux fois (après la saisie, puis sur le dossier final) : les 20 clips mélodiques sont identiques à leur bloc, du premier coup et sans retouche ; les trois clips de batterie ont été relus dans leurs listes de notes, et les 30 placements sont ceux de l’arrangement, fenêtres comprises. Les sept couloirs ont été relus à l’écran, point par point. Quatre couloirs de volume (nappe, basse, accroche, chant) ont été ajoutés ou retouchés après mesure et sont revenus dans la fiche. La fiche diffère du projet sur trois points : les clips de l’arpège sont les accords tenus de la nappe, collés sur sa piste, que Cascade arpège, donc ce que joue Cascade n’est pas dans la fiche ; la note commune de la montée est rejouée à la mesure 57 dans un second clip, pas tenue, parce que la notation ne lie pas une note d’une section à la suivante ; et le couloir de mélange de Ripple a quatre points dans le projet (mesures 1, 17, 21 et 25) contre les trois du bloc de la fiche (17, 21 et 24.4), qui dit l’écart en prose. Contrôle des leads, avec un export par lead coupé (les deux leads sonnent ensemble par endroits) : 15 plages sur 17 sont dans la fourchette de 1 à 3 dB. L’accroche ajoute 1,42 dB (mesures 1 à 16), 2,0 à 2,1 dB sur la nappe seule (17 à 24), 1,81 dB filtre fermé (33 à 36), 1,58 dB en fin d’ouverture (37 à 40) et 1,4 à 1,5 dB au second sommet et après la montée. Le chant ajoute 2,14 dB en contre-chant (29 à 32), 1,17 dB avec l’accroche (33 à 40), 1,39 dB dans la phrase (59 à 64), 2,26 et 2,34 dB sans grosse caisse ni clap (65 à 70 ; le charley joue jusqu’à 73) et 1,8 à 2,3 dB pour la dernière voix. Hors fourchette, laissé et dit : la note commune des mesures 55 et 56 (0,68 et 0,91 dB), une voix de dessous posée sous le second sommet complet, son couloir déjà à −7 dB, à 1 dB sous la basse. Les niveaux par section vont de −24,7 dBFS RMS (mesures 69 à 72) à −14,6 dBFS (mesures 33 à 36 et 57 à 60) ; le sommet d’ouverture est à −15,4 dBFS, et les mesures 33 à 36 et 57 à 60 sortent 0,8 dB au-dessus, les mesures 37 à 40 0,4 dB parce que deux mélodies y sonnent ensemble (laissé ainsi). Balance : à 0,4 dB près jusqu’à la mesure 56 (0,4 dB à droite aux mesures 29 à 32, 0,2 dB ou moins ailleurs), puis 0,3 à 0,5 dB à gauche (57 à 64), 1,6 dB (69 à 72) et 1,0 dB (77 à 80) après le chant placé à R30. L’export : crête −0,3 dBFS, −16,5 dBFS RMS, facteur de crête 16,2 dB, 2:41 (320 temps à 122 bpm font 157,4 s, et la queue ajoute le reste). Tout cela est mesuré sur les fichiers, pas écouté.',
  },
  tested: [
    {
      en: 'Ripple’s LFO set to “1 bar”: the value is in the list (1/32 … 1/1, 1 bar, 2, 4, 8 bars; “1/1” by default, “Synced” rate). Measured on the pad alone, bars 21 to 24, Ripple as a phaser at 100 %, “Saw up” shape, the other effects bypassed: the level per eighth draws the same dip on eighths 4 and 5 in bars 22 and 23 (bar 21 starts on the pad’s attack, bar 23 is a new chord, bar 24’s chord stops at beat 3) and a maximum at the end of the bar and its start (bar 22, maximum on the eighth 8 then 1 and 2: −16.1 −16.4 −19.3 −19.3 −20.4 −18.2 −16.4 −15.6 dBFS), one cycle per bar that starts again on the bar line. In 4/4 “1 bar” and “1/1” last the same: their difference after a change of time signature was not measured on Ripple (the piece stays in 4/4, #1167). Ripple’s mix is automated: a ramp from 0 to 100 % over bars 17 to 21, back to 0 % at bar 25. Cascade, not checked the day before: the arpeggio alone, bars 40 and 41, attacks on the eighth in 40 (−28 / −32 dB alternating per sixteenth), on the sixteenth in 41 (−27 dB throughout): the Division lane is followed at export',
      fr: 'Le LFO de Ripple calé sur « 1 mesure » : la valeur est dans la liste (1/32 … 1/1, 1 mesure, 2, 4, 8 mesures ; « 1/1 » par défaut, cadence « Au tempo »). Mesuré sur la nappe seule, mesures 21 à 24, Ripple en phaser à 100 %, forme « Scie montante », les autres effets contournés : le niveau par croche refait le même creux aux croches 4 et 5 aux mesures 22 et 23 (la mesure 21 commence sur l’attaque de la nappe, la mesure 23 est un nouvel accord, l’accord de la mesure 24 s’arrête au temps 3) et un maximum en fin de mesure et à son début (mesure 22, maximum à la croche 8 puis 1 et 2 : −16,1 −16,4 −19,3 −19,3 −20,4 −18,2 −16,4 −15,6 dBFS), soit un cycle par mesure qui repart à la barre. En 4/4, « 1 mesure » et « 1/1 » ont la même durée : leur différence après un changement de signature n’a pas été mesurée sur Ripple (le morceau reste en 4/4, #1167). Le mélange de Ripple s’automatise : une rampe de 0 à 100 % sur les mesures 17 à 21, retour à 0 % à la mesure 25. Cascade, pas vérifié la veille : l’arpège seul, mesures 40 et 41, attaques à la croche en 40 (−28 / −32 dB en alternance par double croche), à la double croche en 41 (−27 dB partout) : le couloir Division est suivi à l’export',
    },
    {
      en: 'Undo over a long session (Redo was not tried): six Undo in a row gave the pad back its state (the LFO’s shape, three bypasses, two solos), then two and three Undo from the History tab removed a recorded take and its track, an imported audio clip, its placement and its track (7 tracks and 30 placements at the end). The History names every gesture (“Set LFO shape of Ripple (Nappe) to Saw up”, “Record 3 notes (Oscillator)”, “Import an audio file”) and marks “Undone”. Mutes and solos are in the stack; the loop switch and the metronome are “Not undoable”. After the project is reopened the history starts empty. The saved project was reopened: 7 tracks, volumes, 30 placements, tempo, key and its change, lanes and snapping, all unchanged',
      fr: 'Annuler sur une longue séance (Rétablir n’a pas été essayé) : six Annuler de suite ont rendu la nappe à son état (la forme du LFO, trois contournements, deux solos), puis deux et trois Annuler depuis l’onglet Historique ont retiré une prise enregistrée et sa piste, un clip audio importé, son placement et sa piste (7 pistes et 30 placements à la fin). L’Historique nomme chaque geste (« Régler Forme du LFO de Ripple (Nappe) à Scie montante », « Enregistrer 3 notes (Oscillator) », « Importer un fichier audio ») et marque « Annulé ». Coupures et solos sont dans la pile ; l’interrupteur de boucle et le métronome sont « Hors annulation ». Après une réouverture du projet, l’historique repart à vide. Le projet enregistré a été rouvert : 7 pistes, volumes, 30 placements, tempo, tonalité et son changement, couloirs et magnétisme, tout inchangé',
    },
    {
      en: 'Transport, snapping, recording and audio import. Play from bar 13: the position advances (13.2.076 to 14.4.163 in 3 s, 6.1 beats at 122 bpm), the meters move, Stop returns to the start bar; the metronome lights up (not listened to). Snapping set once to “Beat” (click, the first letter of the label, Enter), kept when the project is reopened; Ctrl+Shift+L and Alt+N still count in bars. Recording: an Oscillator track armed, Record, a one-bar count-in, three keys: “Record 3 notes (Oscillator)”, a clip “Oscillator 1” at the start bar (trap: Stop pressed while stopped goes back to bar 1, and the take prepared at bar 77 started from bar 1). Audio import: on an audio track, Clips tab, “Import audio…” (an 8 s WAV exported by Faulk, fed through a test file picker): the clip arrives “Not placed” and “Place at the playhead” puts it down (“bar 1 beat 1 to 5 beat 2, the last beat only part way, audio clip”); it is not in the delivered export or project: Undo removed it afterwards',
      fr: 'Transport, magnétisme, enregistrement et import audio. Lecture depuis la mesure 13 : la position avance (13.2.076 à 14.4.163 en 3 s, soit 6,1 temps à 122 bpm), les vumètres vivent, Stop ramène à la mesure de départ ; le métronome s’allume (pas écouté). Magnétisme réglé une fois sur « Temps » (clic, la première lettre du libellé, Entrée), gardé à la réouverture du projet ; Ctrl+Maj+L et Alt+N comptent quand même en mesures. Enregistrement : une piste Oscillator armée, Enregistrer, un décompte d’une mesure, trois touches : « Enregistrer 3 notes (Oscillator) », un clip « Oscillator 1 » à la mesure de départ (piège : Stop appuyé à l’arrêt ramène à la mesure 1, et la prise préparée à la mesure 77 est partie de 1). Import audio : sur une piste audio, onglet Clips, « Importer de l’audio… » (un WAV de 8 s exporté par Faulk, rendu par un sélecteur de fichier de test) : le clip arrive « Non placé » et « Placer à la tête de lecture » le pose (« mesure 1 temps 1 à 5 temps 2, le dernier temps en partie, clip audio ») ; il n’est ni dans l’export livré ni dans le projet livré : Annuler l’a retiré ensuite',
    },
    {
      en: 'The sounds: Cascade (up-down, sixteenths) before a Glass Pluck turned to a sawtooth and a 3 kHz low-pass; a Soft Pad (300 ms attack, 2.5 kHz low-pass, Ripple as a phaser with its LFO at “1 bar”) with a Compressor listening to the drums (threshold −28 dB), a Bloom in ensemble and a Reverb; a Square Lead behind a 1.4 kHz low-pass with an Echo at a dotted eighth and a Reverb for the hook; a sine voice with a Reverb; a Round Bass; a hi-hat on its own track with a Swing at 58 %; a Compressor then a Ceiling at the master. The hook’s cutoff opens by one octave over bars 33 to 40 (700 Hz to 1.4 kHz) with no lowering of the volume needed (the hook adds 1.81 dB at 700 Hz and 1.58 dB at the end of the opening). English read back at the end (“plays its content once, then part of it again”, “Key change at bar 57: B major”, “0 %, at bar 17, linear, point 2 of 4”, “Turn the loop on · Not undoable”)',
      fr: 'Les sons : Cascade (montant-descendant, doubles croches) devant un Glass Pluck passé en dent de scie derrière un passe-bas à 3 kHz ; un Soft Pad (attaque 300 ms, passe-bas à 2,5 kHz, Ripple en phaser avec son LFO à « 1 mesure ») avec un Compressor à l’écoute de la batterie (seuil −28 dB), un Bloom en ensemble et une Reverb ; un Square Lead derrière un passe-bas à 1,4 kHz avec un Echo à la croche pointée et une Reverb pour l’accroche ; un chant au sinus avec une Reverb ; une Round Bass ; un charley sur sa propre piste avec un Swing à 58 % ; un Compressor puis un Ceiling au master. La coupure de l’accroche s’ouvre d’une octave sur les mesures 33 à 40 (de 700 Hz à 1,4 kHz) sans baisse de volume nécessaire (l’accroche ajoute 1,81 dB à 700 Hz et 1,58 dB à la fin de l’ouverture). L’anglais relu en fin de passage (« plays its content once, then part of it again », « Key change at bar 57: B major », « 0 %, at bar 17, linear, point 2 of 4 », « Turn the loop on · Not undoable »)',
    },
    {
      en: 'The known limits: #1137 confirmed (Ctrl+V from a track’s header does nothing and says nothing, seen this time with an audio clip; the “?” list promises that paste). #1141 still open (the palette offers add, remove, move, bypass, change a parameter, set a detection source, open the device browser, but not “show a device”). #1162 commented again (the Reverb at a partial mix leans: up to 5 dB over a 2 s slice of a sine lead at 20 %). #1138 not tried again this run. #1139 not tried again either. #1167 respected: the piece stayed in 4/4',
      fr: 'Les limites connues : #1137 confirmée (Ctrl+V depuis l’en-tête d’une piste ne fait rien et ne dit rien, vu cette fois avec un clip audio ; la liste « ? » promet pourtant ce collage). #1141 toujours ouverte (la palette propose ajouter, retirer, déplacer, contourner, changer un paramètre, régler une source de détection, ouvrir le navigateur de devices, mais pas « afficher un device »). #1162 commentée de nouveau (la Reverb à mélange partiel penche : jusqu’à 5 dB sur une tranche de 2 s d’un lead sinus à 20 %). #1138 pas remise à l’épreuve ce passage. #1139 pas remise à l’épreuve non plus. #1167 respectée : le morceau est resté en 4/4',
    },
  ],
  gaps: [
    {
      en: 'The Loop button turns the loop on over a default region (bars 1 to 4), but choosing which bars loop is only done by dragging on the ruler with the mouse: no shortcut, nothing in the palette (`transport.set_loop` is hidden there), and nothing in the “…” menu. Switched on during playback around bar 18, past the region’s end, it did not loop. Looping bars 33 to 40 to tune a lead is not within reach of the keyboard (#1171, new).',
      fr: 'Le bouton Boucle allume la boucle sur une région par défaut (mesures 1 à 4), mais choisir quelles mesures bouclent ne se fait qu’en glissant sur la règle à la souris : ni raccourci, ni palette (`transport.set_loop` y est masquée), ni menu « … ». Allumée pendant la lecture vers la mesure 18, au-delà de la fin de la région, elle n’a pas bouclé. Boucler les mesures 33 à 40 pour régler un lead n’est pas à portée du clavier (#1171, nouveau).',
    },
    {
      en: 'The Reverb at a partial mix leans: up to 5 dB over a 2 s slice of a sine lead at 20 %, 1.6 dB at the end of the piece after the correction, and no reading in Faulk gives the balance (#1162). Checking the leads took three rounds of exports (nine files of 46 MB) for two leads; the Level panel works in rounds of eight readings (#1139, a known limit).',
      fr: 'La Reverb à mélange partiel penche : jusqu’à 5 dB sur une tranche de 2 s d’un lead sinus à 20 %, 1,6 dB à la fin du morceau après correction, et aucune lecture dans Faulk ne donne la balance (#1162). Le contrôle des leads a pris trois tours d’exports (neuf fichiers de 46 Mo) pour deux leads ; le panneau Niveau travaille par tours de huit lectures (#1139, limite connue).',
    },
    {
      en: 'Ctrl+V from a track’s header does nothing and says nothing (#1137); no command to show a device (#1141); and, known and not retried this run, Shift+→ does not extend the selection of automation points (#1138). The ramp’s arrival point is born “linear” even when drawn as a step: a point added afterwards made the volume glide over sixteen bars until the list of points showed it. Stop while stopped goes back to bar 1 without saying so, and the name offered for the “Some bars” export of a soloed track needs a look (lines in #253).',
      fr: 'Ctrl+V depuis l’en-tête d’une piste ne fait rien et ne dit rien (#1137) ; aucune commande pour afficher un device (#1141) ; et, connu et pas remis à l’épreuve ce passage, Maj+→ n’étend pas la sélection des points d’automation (#1138). Le point d’arrivée d’une rampe naît « linéaire » même tracé en palier : un point ajouté ensuite a fait glisser le volume sur seize mesures, jusqu’à ce que la liste des points le montre. Stop à l’arrêt ramène à la mesure 1 sans le dire, et le nom proposé pour un export « Quelques mesures » d’une piste en solo est à revoir (des lignes dans #253).',
    },
    {
      en: 'Not tried: mouse gestures at a precise position (dragging a clip’s edge, drawing a note, dragging on the ruler; the arrangement and the piano roll are canvases and the coordinate pointer tool was not available), the grid (scenes, launching), a MIDI device, the Boost mode, anything listened to. Not reached: a centred mix over the last twenty bars (#1162). The producer’s notation does not tie a note from one section to the next, so the common note of the rise is played again.',
      fr: 'Non essayé : les gestes de souris à une position précise (glisser le bord d’un clip, dessiner une note, glisser sur la règle ; l’arrangement et le piano roll sont des canevas et l’outil de pointeur à coordonnées n’était pas disponible), la grille (scènes, lancement), un périphérique MIDI, le mode Boost, tout ce qui s’écoute. Pas atteint : un mix centré sur les vingt dernières mesures (#1162). La notation du producteur ne lie pas une note d’une section à la suivante : la note commune de la montée est donc rejouée.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7614918808',
  tracks: [
    { name: 'Basse', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Nappe', color: '#d99e3f' },
    { name: 'Arp', color: '#c1ab3c' },
    { name: 'Accroche', color: '#a0b751' },
    { name: 'Chant', color: '#79bf72' },
  ],
  sections: [
    {
      name: {
        en: 'Peak, first: everything from bar 1, the six-note hook on cycle 1 (D maj9, A add9, E sus4, F♯ m7, two bars each), a kick on every beat',
        fr: 'Le sommet d’abord : tout dès la mesure 1, l’accroche de six notes sur le cycle 1 (Ré maj9, La add9, Mi sus4, Fa♯ m7, deux mesures chacun), la grosse caisse sur tous les temps',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'Stripped: the pad and the hook alone, the hook’s filter closes, a phaser of one bar on the pad, a half-note gap before the bar line',
        fr: 'Dépouillement : la nappe et l’accroche seules, le filtre de l’accroche se ferme, un phaser d’une mesure sur la nappe, un trou d’une blanche avant la barre',
      },
      bars: 8,
      parts: 2,
    },
    {
      name: {
        en: 'Regrowth: the bass holds A under cycle 2 (A sus2, D add9, E, D maj9, one chord a bar), the kick returns, then the hi-hat and a sine counter-melody (29), then the arpeggio in eighths and the hook behind an opening filter (33); a clap roll at bar 40',
        fr: 'Regain : la basse tient La sous le cycle 2 (La sus2, Ré add9, Mi, Ré maj9, un accord par mesure), la grosse caisse revient, puis le charley et un contre-chant au sinus (29), puis l’arpège en croches et l’accroche derrière un filtre qui s’ouvre (33) ; un roulement de clap à la mesure 40',
      },
      bars: 16,
      parts: 8,
    },
    {
      name: {
        en: 'Second peak: the same hook, not a note changed, on cycle 3 seen from the relative (F♯ m7, D add9, B m7, E); the kick and clap are silent in bar 49, bar 56 has no drums or bass, and the voice lays down E at 55',
        fr: 'Second sommet : la même accroche, sans une note changée, sur le cycle 3 vu depuis le relatif (Fa♯ m7, Ré add9, Si m7, Mi) ; la grosse caisse et le clap se taisent à la mesure 49, la mesure 56 est sans batterie ni basse, et le chant pose Mi à 55',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'Dissolution: everything rises a tone to B major, cycle 1 transposed, a long sung phrase; the arpeggio and the hook leave at 61, the kick and clap at 65, the bass at 69, the hi-hat at 73',
        fr: 'Dissolution : tout monte d’un ton en Si majeur, le cycle 1 transposé, une longue phrase chantée ; l’arpège et l’accroche sortent à 61, la grosse caisse et le clap à 65, la basse à 69, le charley à 73',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'Last voice: the hook on a sine over E maj9 then F♯ sus4, stopped on the fourth, no resolution',
        fr: 'Dernière voix : l’accroche au sinus sur Mi maj9 puis Fa♯ sus4, arrêtée sur la quarte, sans résolution',
      },
      bars: 8,
      parts: 2,
    },
  ],
} satisfies JourneyEntry
