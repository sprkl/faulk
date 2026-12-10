import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-10',
  slug: 'autre-mesure',
  title: 'Autre mesure',
  commit: '016bba3',
  genre: {
    en: 'Slow, dark and warm electronic instrumental in F dorian: a three-part groove in 4/4, then a long visit in 6/8 in the relative major (A♭), drums cut down to one pulse and a bell in long values, then 4/4 comes back with the bell’s cell running against it and a descending grid for the peak',
    fr: 'Instrumental électronique lent, sombre et chaud en Fa dorien : un groove de trois parties en 4/4, puis une longue visite en 6/8 dans le relatif majeur (La♭), la batterie réduite à un pouls et une cloche en valeurs longues, puis le 4/4 revient avec la cellule de la cloche qui court contre lui et une grille descendante pour le sommet',
  },
  bpm: 88,
  key: { tonic: 'F', mode: 'dorian' },
  bars: 72,
  duration: 182.9,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'morzak',
  brief: {
    en: 'Style profile “morzak”, in the imposed form F8 “A B A′ with a B in another time signature”, 72 bars at 88 bpm (the profile’s slow family, read as is): B built with Faulk’s time signature changes. Three constraints: a richer, faster grid for the last peak only (F minor, E♭, D♭, C minor, one chord per bar, the bass stepping down one degree per bar); an arpeggio that changes by section (eighths on one octave, six eighths a bar in B, sixteenths on two octaves at the peak, through two stepped lanes); and the bar as the unit of breath (the pad’s filter makes one cycle per bar, four beats in A, three in B). The profile’s signature: the chord that changes its third, once, at bar 56 (B♭ major becomes B♭ minor). The brief also asked for the LFO set to “1 bar” (#1165) to cross the change of time signature, for the known limits to be confirmed (#1137, #1138, #1139, #1141, #1162), for each lead to be checked, and for the project’s notes to be compared with the sheet bar by bar.',
    fr: 'Profil de style « morzak », dans la forme imposée F8 « A B A′ avec un B dans une autre mesure », 72 mesures à 88 bpm (la famille lente du profil, lue telle quelle) : B construit avec les changements de signature de Faulk. Trois contraintes : une grille plus riche et plus rapide pour le dernier sommet seulement (Fa mineur, Mi♭, Ré♭, Do mineur, un accord par mesure, la basse descendant d’un degré par mesure) ; un arpège qui évolue par section (croches sur une octave, six croches par mesure en B, doubles croches sur deux octaves au sommet, par deux couloirs en paliers) ; et la mesure comme unité de souffle (le filtre de la nappe fait un cycle par mesure, quatre temps en A, trois en B). La signature du profil : l’accord qui change de tierce, une seule fois, à la mesure 56 (Si♭ majeur devient Si♭ mineur). Le brief demandait aussi de faire traverser le changement de signature au LFO calé sur « 1 mesure » (#1165), de confirmer les limites connues (#1137, #1138, #1139, #1141, #1162), de contrôler chaque lead, et de comparer les notes du projet à la fiche mesure par mesure.',
  },
  built: {
    en: 'The thirty-fourth day built through the interface only, and the whole sheet was built: 7 tracks, 29 clips, 35 placements, 283 notes, 6 automation lanes (19 points), 20 devices, two changes of time signature (6/8 at bar 25, 4/4 at bar 49) and three changes of key (A♭ major at bar 25, F dorian at bar 49, F natural minor at bar 57). The clips, notes and placements took 11 minutes, the sounds and the mix 3, the lanes 3, the lead check 4 (three rounds) and the exports, the balance and the LFO 6. The sheet’s notation only knows 4/4: it counts section B in bars of 4/4 (18 bars instead of 24 bars of 6/8) and so 66 bars where the project has 72 (#1167); the entry uses the project’s bars. After B, the project’s bar is the sheet’s bar plus 6. The form is 264 beats (24 bars of 4/4, 24 bars of 6/8 at 3 beats, 24 bars of 4/4); the exported audio lasts 3:03 (264 beats at 88 bpm are 180 s, and the tail adds 2.9 s). The pad’s filter has its LFO set to “1 bar” and the cycle starts again on every bar line, in 4/4 (eight eighths) as in 6/8 (six eighths), measured per eighth on the pad alone. The saved project’s notes were compared with the sheet bar by bar from the exported note list (pitches, positions, lengths): the 25 melodic clips are identical to their blocks, first time and with no retouch; the four drum clips were read back from their note lists. Four retouches after measuring went back into the sheet: the Bell from −7 to −9.5 dB (it read 2.5 to 2.9 dB above the rest), a volume lane on the bass (−8.5 dB during B, because its long notes made B louder than the peak: −15.0 against −16.1 dBFS RMS), the Bell at R38 and the Pad at L35 to offset the Reverb. The lead check was done in the Level panel (three rounds of eight readings), then with an export without the two leads (they never play together), and the two agree to 0.1 dB. The Chant adds 1.8 dB with its filter closed (bars 9 to 16), 1.9 dB (17 to 24); at the peak 1.6 dB at the start of the opening (57 to 60) and 1.4 dB at its end (61 to 64); 3.0 dB on the leftovers without drums (65, 66). The Bell adds 1.8 dB (33 to 40), 1.7 dB (41 to 48), 1.6 dB on the groove (49 to 56) and 2.2 dB at the end (69 to 72). Levels by section go from −19.2 dBFS RMS (bars 25 to 32) to −16.1 dBFS (the peak, bars 57 to 64). Balance: A within 0.2 dB, B and the peak within 0.1 to 0.2 dB, but 0.7 to 0.8 dB to the right on bars 49 to 56 and 1.5 dB on the last four bars (a fixed pan does not offset a gap that changes with the note). The export: peak −0.3 dBFS, −17.3 dBFS RMS, crest factor 17 dB. What Cascade plays (eighths in A, sixteenths on two octaves at the peak) was not measured on its own: only its two stepped lanes were read back. All of this was measured on the files, not listened to.',
    fr: 'Trente-quatrième jour construit par l’interface seule, et toute la fiche a été construite : 7 pistes, 29 clips, 35 placements, 283 notes, 6 couloirs d’automation (19 points), 20 devices, deux changements de signature (6/8 à la mesure 25, 4/4 à la mesure 49) et trois changements de tonalité (La♭ majeur à la mesure 25, Fa dorien à la mesure 49, Fa mineur naturel à la mesure 57). Les clips, notes et placements ont pris 11 minutes, les sons et le mix 3, les couloirs 3, le contrôle des leads 4 (trois tours) et les exports, la balance et le LFO 6. La notation de la fiche ne connaît que le 4/4 : elle compte la section B en mesures de 4/4 (18 mesures au lieu de 24 mesures de 6/8), donc 66 mesures là où le projet en a 72 (#1167) ; l’entrée suit les mesures du projet. Après B, la mesure du projet est celle de la fiche plus 6. La forme fait 264 temps (24 mesures de 4/4, 24 mesures de 6/8 à 3 temps, 24 mesures de 4/4) ; l’audio exporté dure 3:03 (264 temps à 88 bpm font 180 s, et la queue en ajoute 2,9). Le Filter de la nappe a son LFO calé sur « 1 mesure » et le cycle repart à chaque barre, en 4/4 (huit croches) comme en 6/8 (six croches), mesuré par croche sur la nappe en solo. Les notes du projet enregistré ont été comparées à la fiche mesure par mesure dans la liste de notes exportée (hauteurs, positions, longueurs) : les 25 clips mélodiques sont identiques à leur bloc, du premier coup et sans retouche ; les quatre clips de batterie ont été relus dans leurs listes de notes. Quatre retouches après mesure sont revenues dans la fiche : la Cloche de −7 à −9,5 dB (elle se lisait 2,5 à 2,9 dB au-dessus du reste), un couloir de volume sur la basse (−8,5 dB pendant B, parce que ses notes tenues rendaient B plus fort que le sommet : −15,0 contre −16,1 dBFS RMS), la Cloche à R38 et la Nappe à L35 pour compenser la Reverb. Le contrôle des leads s’est fait au panneau Niveau (trois tours de huit lectures), puis par un export sans les deux leads (ils ne jouent jamais ensemble), et les deux concordent à 0,1 dB près. Le Chant ajoute 1,8 dB filtre fermé (mesures 9 à 16), 1,9 dB (17 à 24) ; au sommet 1,6 dB au début de l’ouverture (57 à 60) et 1,4 dB à sa fin (61 à 64) ; 3,0 dB sur les restes sans batterie (65, 66). La Cloche ajoute 1,8 dB (33 à 40), 1,7 dB (41 à 48), 1,6 dB sur le groove (49 à 56) et 2,2 dB à la fin (69 à 72). Les niveaux par section vont de −19,2 dBFS RMS (mesures 25 à 32) à −16,1 dBFS (le sommet, mesures 57 à 64). Balance : A à 0,2 dB près, B et le sommet à 0,1 à 0,2 dB, mais 0,7 à 0,8 dB à droite sur les mesures 49 à 56 et 1,5 dB sur les quatre dernières (un panoramique fixe ne rattrape pas un écart qui change avec la note). L’export : crête −0,3 dBFS, −17,3 dBFS RMS, facteur de crête 17 dB. Ce que joue Cascade (croches en A, doubles croches sur deux octaves au sommet) n’a pas été mesuré à part : seuls ses deux couloirs en paliers ont été relus. Tout cela est mesuré sur les fichiers, pas écouté.',
  },
  tested: [
    {
      en: 'The LFO set to “1 bar” (#1165) across two changes of time signature: the Filter’s note-value list reads …, 1/1, 1 bar, 2 bars, 4 bars, 8 bars, and so does the Bloom’s “At tempo” rate (1, 2, 4 and 8 bars). Measured per eighth on the pad alone (low-pass at 1.2 kHz, sine LFO): in 4/4 (bars 21 to 24) one cycle per bar of eight eighths, bright on eighths 2 and 3, dark on 6 and 7, the same phase every bar; in 6/8 (bars 25 to 28 and 45 to 48) one cycle per bar of six eighths, bright on the second, dark on the fifth, so the cycle starts again on every 6/8 bar line from bar 25; back in 4/4 (49 to 52) eight eighths again, with bars 50 to 52 equal to bars 22 to 24 to the unit. Left: in the lane of the LFO’s note value, ↓ on a point set to “1 bar” gives “8 bars” and ↑ goes nowhere, because “1 bar” comes after “8 bars” in the lane’s order. Not tried: “1 bar” on Ripple; the Bloom’s own cycle stayed at “2 bars” and was not measured apart',
      fr: 'Le LFO calé sur « 1 mesure » (#1165) à travers deux changements de signature : la liste de valeurs de note du Filter se lit …, 1/1, 1 mesure, 2 mesures, 4 mesures, 8 mesures, et celle de la cadence « Au tempo » du Bloom aussi (1, 2, 4 et 8 mesures). Mesuré par croche sur la nappe seule (passe-bas à 1,2 kHz, LFO sinus) : en 4/4 (mesures 21 à 24) un cycle par mesure de huit croches, clair sur les croches 2 et 3, sombre sur 6 et 7, la même phase à chaque mesure ; en 6/8 (mesures 25 à 28 et 45 à 48) un cycle par mesure de six croches, clair sur la deuxième, sombre sur la cinquième : le cycle repart donc à chaque barre de 6/8 dès la mesure 25 ; retour en 4/4 (49 à 52) huit croches de nouveau, les mesures 50 à 52 égales aux mesures 22 à 24 à l’unité près. Reste : dans le couloir de la valeur de note du LFO, ↓ sur un point posé à « 1 mesure » donne « 8 mesures » et ↑ ne va nulle part, car « 1 mesure » vient après « 8 mesures » dans l’ordre du couloir. Pas essayé : « 1 mesure » sur Ripple ; le cycle propre du Bloom est resté à « 2 mesures » et n’a pas été mesuré à part',
    },
    {
      en: 'A whole section in 6/8 (the day before, one bar of 2/4): everything followed. “6/8” typed in the ruler’s marker (F2), the next change placed at bar 49 counted in 6/8, Alt+N (a clip of one 6/8 bar), Ctrl+Shift+L “32” and “47”, the piano roll (“beat 1” to “beat 6”, an eighth is “1 beat”), the length “2 bars” (12 eighths), the transport (“6 / 8” when the playhead is in B), the duration announced by the export (3:00), the Level panel and the “A few bars” export (bars 33 to 40 are eight bars of 6/8). The placements’ clipboard on several placements (#1159): the seven placements of the pad selected (Shift+→ six times), Ctrl+C (“Copied: 7 clips, ready to paste”), Esc, ↓, Home, Ctrl+V: “Pasted: 7 clips at bar 1” on the arpeggio’s track, at the same bars, the two linked placements still linked to each other: a whole track doubled in eleven strokes',
      fr: 'Une section entière en 6/8 (la veille, une seule mesure de 2/4) : tout a suivi. « 6/8 » tapé dans le repère de la règle (F2), le changement suivant posé à la mesure 49 comptée en 6/8, Alt+N (un clip d’une mesure de 6/8), Ctrl+Maj+L « 32 » et « 47 », le piano roll (« temps 1 » à « temps 6 », une croche vaut « 1 temps »), la longueur « 2 mesures » (12 croches), le transport (« 6 / 8 » quand la tête de lecture est en B), la durée annoncée par l’export (3:00), le panneau Niveau et l’export « Quelques mesures » (les mesures 33 à 40 sont huit mesures de 6/8). Le presse-papiers des placements sur plusieurs placements (#1159) : les sept placements de la nappe sélectionnés (Maj+→ six fois), Ctrl+C (« Copié : 7 clips, prêts à coller »), Échap, ↓, Début, Ctrl+V : « Collé : 7 clips à la mesure 1 » sur la piste de l’arpège, aux mêmes mesures, les deux placements liés encore liés entre eux : une piste entière doublée en onze frappes',
    },
    {
      en: 'The Reverb’s partial mix still leans, and the side changes with the note (#1162): the Bell alone (sine, mix 25 %), bars 33 to 40, 1.8 dB louder on the left, from +6.7 to −2.1 dB per two seconds depending on the note; the Pad alone (mix 35 %) 1.3 to 2.5 dB louder on the right, though its Bloom takes part in that. Offset with the pan (Bell R38, Pad L35): bars 33 to 48 within 0.1 dB, but not bars 49 to 56 (0.7 to 0.8 dB to the right) nor the end (1.5 dB), since a fixed pan cannot follow a gap that changes with the note. The sounds: Cascade (up, eighths) before a Glass Pluck turned to a sawtooth, a Soft Pad behind a Filter with its LFO and a Bloom in ensemble set to two bars, a Round Bass turned to a sawtooth behind a 400 Hz low-pass, a Square Lead behind a 900 Hz low-pass, a sine Bell, one Reverb room shared by the pad and the two leads, a Compressor then a Ceiling at the master. English read back at the end (“Time signature 6/8 from bar 25”, “Key change at bar 57: F natural minor”, “plays its content 23 times, then part of it again”, “LFO note value: … 1/1, 1 bar, 2 bars, 4 bars, 8 bars”)',
      fr: 'Le mélange partiel de la Reverb penche encore, et le côté change avec la note (#1162) : la Cloche seule (sinus, mélange 25 %), mesures 33 à 40, 1,8 dB plus forte à gauche, de +6,7 à −2,1 dB par tranche de deux secondes selon la note ; la Nappe seule (mélange 35 %) 1,3 à 2,5 dB plus forte à droite, mais son Bloom y prend part. Compensé au panoramique (Cloche R38, Nappe L35) : mesures 33 à 48 à 0,1 dB près, mais pas les mesures 49 à 56 (0,7 à 0,8 dB à droite) ni la fin (1,5 dB), car un panoramique fixe ne suit pas un écart qui change avec la note. Les sons : Cascade (montant, croches) devant un Glass Pluck passé en dent de scie, un Soft Pad derrière un Filter avec son LFO et un Bloom en ensemble calé sur deux mesures, une Round Bass passée en dent de scie derrière un passe-bas à 400 Hz, un Square Lead derrière un passe-bas à 900 Hz, une Cloche en sinus, une pièce de Reverb partagée par la nappe et les deux leads, un Compressor puis un Ceiling au master. L’anglais relu en fin de passage (« Time signature 6/8 from bar 25 », « Key change at bar 57: F natural minor », « plays its content 23 times, then part of it again », « LFO note value: … 1/1, 1 bar, 2 bars, 4 bars, 8 bars »)',
    },
    {
      en: 'The known limits: #1137 confirmed (Ctrl+V from a track’s header does nothing and says nothing, the clipboard having been filled in the same session: “35 clips” before and after). #1138 confirmed, not commented again (Shift+→ on an automation point does not add it to the selection). #1141 still open (no command “show a device” in the palette). #1139 not tried again: the Level panel keeps eight readings, so the lead check went in rounds with “Clear” between each, and with seven tracks it covers no mixer strip',
      fr: 'Les limites connues : #1137 confirmée (Ctrl+V depuis l’en-tête d’une piste ne fait rien et ne dit rien, alors que le presse-papiers était rempli dans la même séance : « 35 clips » avant et après). #1138 confirmée, pas recommentée (Maj+→ sur un point d’automation ne l’ajoute pas à la sélection). #1141 toujours ouverte (aucune commande « afficher un device » dans la palette). #1139 pas remise à l’épreuve : le panneau Niveau ne garde que huit lectures, le contrôle des leads s’est donc fait par tours avec « Effacer » entre chaque, et avec sept pistes il ne recouvre aucune tranche du mixeur',
    },
  ],
  gaps: [
    {
      en: 'The Reverb at a partial mix leans by up to 6.7 dB on one held note of a sine lead, and the side changes with the note, so a fixed pan cannot offset it (1.5 dB to the right remain on the last four bars); nothing in Faulk shows the balance (#1162).',
      fr: 'La Reverb à mélange partiel penche jusqu’à 6,7 dB sur une note tenue d’un lead sinus, et le côté change avec la note : un panoramique fixe ne le rattrape pas (1,5 dB restent sur les quatre dernières mesures) ; rien dans Faulk ne montre la balance (#1162).',
    },
    {
      en: 'The producer’s notation only knows 4/4: with B in 6/8 the sheet is 66 bars and the project 72, the windows and automation points are shifted by six bars after B, and the MIDI render has no change of time signature (#1167, new).',
      fr: 'La notation du producteur ne connaît que le 4/4 : avec B en 6/8 la fiche fait 66 mesures et le projet 72, les fenêtres et les points d’automation sont décalés de six mesures après B, et le rendu MIDI n’a pas de changement de signature (#1167, nouveau).',
    },
    {
      en: 'Ctrl+V from a track’s header does nothing and says nothing (#1137); the Level panel keeps eight readings (#1139); Shift+→ does not extend the selection of automation points (#1138); no command to show a device (#1141); in the lane of an LFO’s note value, “1 bar” comes after “8 bars”.',
      fr: 'Ctrl+V depuis l’en-tête d’une piste ne fait rien et ne dit rien (#1137) ; le panneau Niveau ne garde que huit lectures (#1139) ; Maj+→ n’étend pas la sélection des points d’automation (#1138) ; aucune commande pour afficher un device (#1141) ; dans le couloir de la valeur de note d’un LFO, « 1 mesure » vient après « 8 mesures ».',
    },
    {
      en: 'Not tried: the mouse at a precise position (dragging a clip’s edge, drawing a note, dragging a marker), a MIDI device, the Boost mode, the metronome in 6/8, the loop, recording, audio import, Undo and Redo, “1 bar” on Ripple. Nice to have: dotted values in the piano roll’s length list (a melody in dotted quarters in 6/8 took 48 strokes for eight bars), a meter per channel or a balance indicator, and pasted clips on another track that keep the source’s name (five to rename, one by one) (lines in #253).',
      fr: 'Non essayé : la souris à une position précise (glisser le bord d’un clip, dessiner une note, glisser un marqueur), un périphérique MIDI, le mode Boost, le métronome en 6/8, la boucle, l’enregistrement, l’import audio, Annuler et Rétablir, « 1 mesure » sur Ripple. Agréable à avoir : des valeurs pointées dans la liste de longueurs du piano roll (une mélodie en noires pointées en 6/8 a pris 48 frappes pour huit mesures), un vumètre par canal ou un indicateur de balance, et des clips collés sur une autre piste qui ne gardent pas le nom de la source (cinq à renommer, un par un) (des lignes dans #253).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7580160413',
  tracks: [
    { name: 'Basse', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Nappe', color: '#d99e3f' },
    { name: 'Arp', color: '#c1ab3c' },
    { name: 'Chant', color: '#a0b751' },
    { name: 'Cloche', color: '#79bf72' },
  ],
  sections: [
    {
      name: {
        en: 'First groove in 4/4: bass in 3+3+2 on F m7 and B♭ (two bars each), a broken kick and clap, the pad breathing once a bar, the hi-hat from bar 5',
        fr: 'Premier groove en 4/4 : basse en 3+3+2 sur Fa m7 et Si♭ (deux mesures chacun), grosse caisse cassée et clap, la nappe qui respire une fois par mesure, le charley dès la mesure 5',
      },
      bars: 8,
      parts: 4,
    },
    {
      name: {
        en: 'The arpeggio and an eight-bar sung line enter together (peak A♭5, filter closed)',
        fr: 'L’arpège et un chant de huit mesures entrent ensemble (sommet La♭5, filtre fermé)',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The line again, its ending rising to E♭, the common note that opens B; the drums stop on beat 3 of bar 24',
        fr: 'Le chant encore, sa fin montant au Mi♭, la note commune qui ouvre B ; la batterie s’arrête au troisième temps de la mesure 24',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'B, 6/8 and A♭ major: A♭, C m, D♭, E♭ (two bars each); no kick, a hi-hat saying three eighths twice, the pad lowered to −9 dB',
        fr: 'B, 6/8 et La♭ majeur : La♭, Do m, Ré♭, Mi♭ (deux mesures chacun) ; pas de grosse caisse, un charley qui dit deux fois trois croches, la nappe baissée à −9 dB',
      },
      bars: 8,
      beats: 24,
      parts: 4,
    },
    {
      name: {
        en: 'B continues: a kick once a bar and the bell, in long values (E♭, C, E♭, G; peak A♭5)',
        fr: 'B continue : une grosse caisse par mesure et la cloche, en valeurs longues (Mi♭, Do, Mi♭, Sol ; sommet La♭5)',
      },
      bars: 8,
      beats: 24,
      parts: 6,
    },
    {
      name: {
        en: 'Third turn of B: it ends on C major (the only E natural of the piece), the V of F minor that brings the key back; the kick is silent on bar 48',
        fr: 'Troisième tour de B : il finit sur Do majeur (le seul Mi bécarre du morceau), le V de Fa mineur qui ramène la tonalité ; la grosse caisse se tait à la mesure 48',
      },
      bars: 8,
      beats: 24,
      parts: 6,
    },
    {
      name: {
        en: 'Return to 4/4: the bell’s cell in dotted quarters runs against the groove',
        fr: 'Retour du 4/4 : la cellule de la cloche en noires pointées court contre le groove',
      },
      bars: 4,
      parts: 6,
    },
    {
      name: {
        en: 'The tilt: the second half goes up to B♭, and on bar 56 B♭ major becomes B♭ minor, once',
        fr: 'La bascule : la seconde moitié monte au Si♭, et à la mesure 56 Si♭ majeur devient Si♭ mineur, une seule fois',
      },
      bars: 4,
      parts: 6,
    },
    {
      name: {
        en: 'Peak: F m, E♭, D♭, C m, one chord per bar, the bass stepping down; the arpeggio in sixteenths on two octaves, the bass’s and the line’s filters opening, the line up to C6',
        fr: 'Sommet : Fa m, Mi♭, Ré♭, Do m, un accord par mesure, la basse qui descend ; l’arpège en doubles croches sur deux octaves, les filtres de la basse et du chant qui s’ouvrent, le chant jusqu’au Do6',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'Withdrawal: the drums leave, the arpeggio goes back to eighths, the line keeps only its first phrase',
        fr: 'Retrait : la batterie sort, l’arpège revient aux croches, le chant ne garde que sa première phrase',
      },
      bars: 4,
      parts: 5,
    },
    {
      name: {
        en: 'End: F minor held, the bell’s cell one last time, landing on F',
        fr: 'Fin : Fa mineur tenu, la cellule de la cloche une dernière fois, qui se pose sur le Fa',
      },
      bars: 4,
      parts: 4,
    },
  ],
} satisfies JourneyEntry
