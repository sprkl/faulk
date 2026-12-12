import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-12',
  slug: 'tour-de-manege',
  title: 'Tour de manège',
  commit: '7000af3',
  genre: {
    en: 'Tuneful, playful instrumental in G major: a rondo (A B A C A) in which the eight-bar hook A comes back three times with the same notes and takes something from each verse it has just left, E♭ major for B (pad and bell, no drums), a single chord climbing by scale degrees for C (hi-hat in three against a kick on the quarter note), and a coda where the hook stays alone and its last note lands on the tonic',
    fr: 'Instrumental chantant et enjoué en Sol majeur : un rondo (A B A C A) où l’accroche A de huit mesures revient trois fois avec les mêmes notes et rapporte quelque chose de chaque couplet qu’elle vient de quitter, Mi♭ majeur pour B (nappe et cloche, sans batterie), un seul accord monté par degrés pour C (charley en trois contre une grosse caisse à la noire), puis une coda où l’accroche reste seule et où sa dernière note retombe sur la tonique',
  },
  bpm: 116,
  key: { tonic: 'G', mode: 'major' },
  bars: 80,
  duration: 167.6,
  model: 'Claude Fable',
  skills: ['music-producer'],
  brief: {
    en: 'No style profile; the imposed form is F10 “Rondo (A B A C A)”, 80 bars of 4/4 at 116 bpm (#1167). Nothing new in the product since yesterday except the Journey page (#1172), so the run explored what the last two days had not checked: Redo after several Undo, the grid and snapping, the metronome (does it follow the tempo and the bar), mouse gestures, and linked and independent copies for the three returns of A. Three constraints: the notes of A never change (the same clips at the three returns); each verse owns one thing that A takes back when it returns (the pad and the bell for B, the hi-hat in three for C); and C has a single chord, climbing by scale degrees, with no bass. The brief also asked to confirm the known limits (#1137, #1138, #1139, #1141, #1162, #1171), to check each lead against the mix, and to compare the project’s notes with the sheet bar by bar.',
    fr: 'Pas de profil de style ; la forme imposée est F10 « Rondo (A B A C A) », 80 mesures de 4/4 à 116 bpm (#1167). Rien de neuf dans le produit depuis hier, sauf la page Journey (#1172) : le passage a donc exploré ce que les deux derniers jours n’avaient pas vérifié : Rétablir après plusieurs Annuler, la grille et le magnétisme, le métronome (suit-il le tempo et la mesure), les gestes de souris, et les copies liées et indépendantes pour les trois retours de A. Trois contraintes : les notes de A ne changent jamais (les mêmes clips aux trois retours) ; chaque couplet possède une chose que A lui reprend au retour (la nappe et la cloche pour B, le charley en trois pour C) ; et C n’a qu’un accord, monté par degrés, sans basse. Le brief demandait aussi de confirmer les limites connues (#1137, #1138, #1139, #1141, #1162, #1171), de contrôler chaque lead dans le mix et de comparer les notes du projet à la fiche mesure par mesure.',
  },
  built: {
    en: 'The thirty-sixth day built through the interface only, and the whole sheet was built: 7 tracks, 18 clips, 32 placements, 482 notes, 10 effects, 7 instruments, 2 changes of key (E♭ major at bar 17, back to G major at bar 25) and 6 markers. The run took thirty minutes from opening the page to reopening the saved project, trials included: the 18 clips and their placements in ten minutes, the sounds and the mix in three, the first four lanes in two. The saved project’s notes were compared with the sheet twice (after entry, then on the final folder): the 12 melodic clips are identical to their blocks, the six drum clips were read back from their note lists, and the 32 placements follow the arrangement, windows included. The lanes were read back point by point. The sheet differs from the finished track in two ways, both reported back into it after measuring: the bell of the last A sits at −7 dB, not 3 dB under its level in B (at −11 dB it read as buried), and a fifth lane, the hook’s volume, adds 1 dB over bars 57 to 64. Lead check, with one export per lead muted: nine ranges (bars 1 to 4 aside), from 1.05 to 1.83 dB. The hook adds 1.55 dB (bars 9 to 16), 1.57 and 1.36 dB an octave up (25 to 32, 33 to 40), 1.37 dB (49 to 56), 1.13 and 1.12 dB as its filter finishes opening (57 to 60, 61 to 64) and 1.83 dB doubled at the octave (65 to 72). The bell adds 1.67 dB as the lead of B (17 to 24) and 1.15 and 1.05 dB as the counter-melody, on its own bars (58 to 64 and 66 to 72, even bars). Two corrections came from the first render: the hook read 0.92 and 0.91 dB over bars 57 to 64, hence the +1 dB lane, and the bell, 0.5 to 0.4 dB at −11 dB. Not measurable: bars 1 to 4 (no drums yet, 2.25 dB) and the coda, where the hook is alone. Levels by section go from −15.1 dBFS RMS (bars 65 to 72) to −18.6 dBFS (bars 41 to 47); bar 48, the hi-hat alone, is at −34.9 dBFS and the coda at −22.3 then −24.3 dBFS (left as is). Balance: 0.10 dB over the whole piece, but B leans 0.7 dB to the left (the bell alone, with its Reverb at a partial mix: 1.70 dB over bars 17 to 24, up to 5.5 dB on a 2 s slice; the pad alone: 0.35 dB), not corrected (#1162). The export: peak −0.30 dBFS, −16.96 dBFS RMS, crest factor 16.7 dB, 2:48 (320 beats at 116 bpm are 165.5 s, and the tail adds the rest). All of this was measured on the files, not listened to.',
    fr: 'Trente-sixième jour construit par l’interface seule, et toute la fiche a été construite : 7 pistes, 18 clips, 32 placements, 482 notes, 10 effets, 7 instruments, 2 changements de tonalité (Mi♭ majeur à la mesure 17, retour en Sol majeur à la mesure 25) et 6 marqueurs. Le passage a duré trente minutes, de l’ouverture de la page à la réouverture du projet enregistré, essais compris : les 18 clips et leurs placements en dix minutes, les sons et le mix en trois, les quatre premiers couloirs en deux. Les notes du projet enregistré ont été comparées à la fiche deux fois (après la saisie, puis sur le dossier final) : les 12 clips mélodiques sont identiques à leur bloc, les six clips de batterie ont été relus dans leurs listes de notes, et les 32 placements suivent l’arrangement, fenêtres comprises. Les couloirs ont été relus point par point. La fiche diffère du morceau fini sur deux points, reportés dans la fiche après les mesures : la cloche du dernier A est à −7 dB, et non 3 dB sous son niveau de B (à −11 dB elle se lisait enterrée), et un cinquième couloir, le volume de l’accroche, ajoute 1 dB sur les mesures 57 à 64. Contrôle des leads, avec un export par lead coupé : neuf plages (hors mesures 1 à 4), de 1,05 à 1,83 dB. L’accroche ajoute 1,55 dB (mesures 9 à 16), 1,57 et 1,36 dB à l’octave (25 à 32, 33 à 40), 1,37 dB (49 à 56), 1,13 et 1,12 dB quand son filtre finit de s’ouvrir (57 à 60, 61 à 64) et 1,83 dB doublée à l’octave (65 à 72). La cloche ajoute 1,67 dB comme lead de B (17 à 24) et 1,15 et 1,05 dB comme contre-chant, sur ses propres mesures (58 à 64 et 66 à 72, mesures paires). Deux corrections viennent du premier rendu : l’accroche se lisait 0,92 et 0,91 dB sur les mesures 57 à 64, d’où le couloir à +1 dB, et la cloche 0,5 à 0,4 dB à −11 dB. Non mesurables : les mesures 1 à 4 (pas encore de batterie, 2,25 dB) et la coda, où l’accroche est seule. Les niveaux par section vont de −15,1 dBFS RMS (mesures 65 à 72) à −18,6 dBFS (mesures 41 à 47) ; la mesure 48, le charley seul, est à −34,9 dBFS et la coda à −22,3 puis −24,3 dBFS (laissé ainsi). Balance : 0,10 dB sur tout le morceau, mais B penche de 0,7 dB à gauche (la cloche seule, avec sa Reverb à mélange partiel : 1,70 dB sur les mesures 17 à 24, jusqu’à 5,5 dB sur une tranche de 2 s ; la nappe seule : 0,35 dB), non corrigé (#1162). L’export : crête −0,30 dBFS, −16,96 dBFS RMS, facteur de crête 16,7 dB, 2:48 (320 temps à 116 bpm font 165,5 s, et la queue ajoute le reste). Tout cela est mesuré sur les fichiers, pas écouté.',
  },
  tested: [
    {
      en: 'Linked and independent copies. The hook is one clip placed four times (bars 1, 9, 49 and 57, as linked copies), plus three independent copies: an octave up (bars 25 and 33, linked to each other), doubled (65) and the coda (73). One note changed in the linked placement at bar 57 (B4 to A4, velocity 80) is found in the one at bar 1 (read back: “A4, bar 1 beat 1, velocity 80”) and not in the independent coda (“B4, velocity 100”). The piano roll’s list of clips names each placement (“Accroche (Arrangement · bar 57)”). The test was undone before the render',
      fr: 'Copies liées et indépendantes. L’accroche est un seul clip posé quatre fois (mesures 1, 9, 49 et 57, en copies liées), plus trois copies indépendantes : à l’octave (mesures 25 et 33, liées entre elles), doublée (65) et la coda (73). Une note changée dans le placement lié de la mesure 57 (Si4 vers La4, vélocité 80) se retrouve dans celui de la mesure 1 (relu : « A4, mesure 1 temps 1, vélocité 80 ») et pas dans la coda indépendante (« B4, vélocité 100 »). La liste des clips du piano roll nomme chaque placement (« Accroche (Arrangement · mesure 57) »). L’essai a été défait avant le rendu',
    },
    {
      en: 'Redo after several Undo, not tried the day before: three Undo (velocity, then two semitones: back to B4, velocity 100), one Redo (A♯4), two more (A4, velocity 80), a fourth with no effect, then three Undo: the clip was back to the sheet’s state, checked afterwards against the sheet. The History marks the three lines “Undone”. A trap found without looking for it: Ctrl+Z with the focus in a drop-down list (the arrangement’s snapping) is not Faulk’s Undo: the browser’s own text undo acts on the Tempo field, which took an old value back (116 to 90 bpm) and committed it as a new command once the focus left it (#1175, new)',
      fr: 'Rétablir après plusieurs Annuler, pas essayé la veille : trois Annuler (vélocité, puis deux demi-tons : retour à Si4, vélocité 100), un Rétablir (La♯4), deux autres (La4, vélocité 80), un quatrième sans effet, puis trois Annuler : le clip est revenu à l’état de la fiche, vérifié ensuite contre la fiche. L’Historique marque les trois lignes « Annulé ». Un piège rencontré sans le chercher : Ctrl+Z avec le focus dans une liste déroulante (le magnétisme de l’arrangement) n’est pas l’Annuler de Faulk : c’est l’annulation de texte du navigateur qui agit sur le champ Tempo, lequel reprend une ancienne valeur (116 vers 90 bpm) et la valide comme une commande neuve dès que le focus le quitte (#1175, nouveau)',
    },
    {
      en: 'The metronome, read on the master’s meter over an empty zone (bar 85), not listened to. At 116 bpm one click every 480 to 533 ms at the meter’s refresh step (517 expected); at 90 bpm every 659 to 685 ms over eight beats (667 expected). The first beat of each bar is louder (−12 dB against −15 dB on the others, at 85.4, 86.1 and 87.1): it follows the tempo and the bar. It does not reach the export: bar 48 exported with the metronome on holds only the five hi-hat hits, nothing on the beats. Not tried after a change of time signature (the piece stays in 4/4, #1167)',
      fr: 'Le métronome, lu au vumètre du master sur une zone vide (mesure 85), pas écouté. À 116 bpm, un coup tous les 480 à 533 ms au pas de rafraîchissement du vumètre (517 attendu) ; à 90 bpm, tous les 659 à 685 ms sur huit temps (667 attendu). Le premier temps de chaque mesure est plus fort (−12 dB contre −15 dB aux autres, à 85.4, 86.1 et 87.1) : il suit le tempo et la mesure. Il ne passe pas dans l’export : la mesure 48 exportée métronome allumé ne contient que les cinq coups du charley, rien sur les temps. Pas essayé après un changement de signature (le morceau reste en 4/4, #1167)',
    },
    {
      en: 'Snapping and mouse gestures. Snapping on “Beat” through the whole build: a marker dragged with the mouse lands on a beat (moved to bar 49 beat 3), and on a bar line with the snapping on “Bar” (bar 50 beat 1); Ctrl during the drag was not tried. Two gestures tried, by dragging from one element to another: a marker onto another (moved, snapped, undone with Ctrl+Z) and a track reordered by its handle (Nappe dropped on Accords goes above it, then undone). In the piano roll, Ctrl+D puts the copy at the start of the next bar even when the selection ends a sixteenth before the bar line. One chord written once (two bars, three voices), then Ctrl+A, Ctrl+D and Ctrl+Alt+↑ three times gave Am7, Bm7, Cmaj7 and D7 (132 notes) in six keystrokes after the first cell, exact on read-back',
      fr: 'Magnétisme et gestes de souris. Magnétisme sur « Temps » pendant toute la construction : un marqueur glissé à la souris tombe sur un temps (déplacé à la mesure 49 temps 3), et sur une barre avec le magnétisme sur « Mesure » (mesure 50 temps 1) ; Ctrl pendant le glisser pas essayé. Deux gestes essayés, par glisser d’un élément à un autre : un marqueur vers un autre (déplacé, aimanté, annulé par Ctrl+Z) et une piste réordonnée par sa poignée (Nappe déposée sur Accords passe au-dessus, puis annulé). Dans le piano roll, Ctrl+D pose la copie au début de la mesure suivante même quand la sélection finit une double croche avant la barre. Un accord écrit une fois (deux mesures, trois voix), puis Ctrl+A, Ctrl+D et Ctrl+Alt+↑ trois fois ont donné La m7, Si m7, Do maj7 et Ré 7 (132 notes) en six frappes après la première cellule, exact à la relecture',
    },
    {
      en: 'Known limits. #1137 confirmed: Ctrl+C on a placement, a click on another track’s header, Ctrl+G, Ctrl+V: nothing is pasted (32 clips) and nothing is said. #1171 confirmed: the loop region can only be set with the mouse, the palette offers only to switch the loop on or off. #1162 confirmed (the Reverb at a partial mix leans, see the balance above; no new comment, nothing to add). #1139 unchanged: eight readings per round, worked around by clearing between two rounds. #1138 (several points of a lane with the keyboard) not retried: the lanes were right the first time, a single point was retouched. #1141 (showing a device by command) cannot be checked from the interface. #1167 respected: the sheet stayed in 4/4, and the three against four of C is written in 4/4 (a hi-hat pattern three bars long)',
      fr: 'Les limites connues. #1137 confirmée : Ctrl+C sur un placement, clic sur l’en-tête d’une autre piste, Ctrl+G, Ctrl+V : rien n’est collé (32 clips) et rien n’est dit. #1171 confirmée : la région de boucle ne se règle qu’à la souris, la palette ne propose que d’activer ou de couper la boucle. #1162 confirmée (la Reverb à mélange partiel penche, voir la balance plus haut ; pas de nouveau commentaire, rien à ajouter). #1139 inchangée : huit lectures par tour, contourné en effaçant entre deux tours. #1138 (plusieurs points d’un couloir au clavier) pas remise à l’épreuve : les couloirs ont été justes du premier coup, un seul point a été retouché. #1141 (afficher un device par commande) n’est pas vérifiable par l’interface. #1167 respectée : la fiche est restée en 4/4, et le trois contre quatre de C est écrit en 4/4 (un motif de charley de trois mesures)',
    },
  ],
  gaps: [
    {
      en: 'Ctrl+Z with the focus in a drop-down list does not run Faulk’s Undo: the browser’s text undo changes the Tempo field, and the old value is committed as a new command once the focus leaves it. Nothing says so, and the edit being undone stays in place (#1175, new).',
      fr: 'Ctrl+Z avec le focus dans une liste déroulante ne lance pas l’Annuler de Faulk : l’annulation de texte du navigateur modifie le champ Tempo, et l’ancienne valeur est validée comme une commande neuve dès que le focus le quitte. Rien ne l’annonce, et l’édition visée reste en place (#1175, nouveau).',
    },
    {
      en: 'The Reverb at a partial mix leans: 1.70 dB over eight bars of a sine lead at 25 %, up to 5.5 dB on a 2 s slice, and nothing in Faulk shows the balance, so B could not be centred (#1162). The loop region can only be set by dragging on the ruler (#1171); Ctrl+V from a track’s header does nothing and says nothing (#1137).',
      fr: 'La Reverb à mélange partiel penche : 1,70 dB sur huit mesures d’un lead sinus à 25 %, jusqu’à 5,5 dB sur une tranche de 2 s, et rien dans Faulk ne montre la balance : B n’a pas pu être centré (#1162). La région de boucle ne se règle qu’en glissant sur la règle (#1171) ; Ctrl+V depuis l’en-tête d’une piste ne fait rien et ne dit rien (#1137).',
    },
    {
      en: 'Checking a counter-melody took six readings in the Level panel for three bars (one per bar, with then without the track), because the range has to be continuous (idea added to #253, next to #1139). Chords are still entered voice by voice (three passes for the plucked chords, four for the pad), a device setting takes two gestures (click on the value, type it), about a hundred of them for the sounds and the mix, and a filter has no keyboard tracking, so the hook an octave up came out muffled behind a fixed low-pass and needed a stepped lane.',
      fr: 'Contrôler un contre-chant a pris six lectures au panneau Niveau pour trois mesures (une par mesure, avec puis sans la piste), parce que la plage doit être continue (idée ajoutée à #253, voisine de #1139). Les accords s’entrent toujours voix par voix (trois passes pour les accords pincés, quatre pour la nappe), un réglage de device prend deux gestes (clic sur la valeur, saisie), une centaine pour les sons et le mix, et le filtre n’a pas de suivi de clavier : l’accroche à l’octave est sortie étouffée derrière un passe-bas fixe et a demandé un couloir en palier.',
    },
    {
      en: 'Not tried: stretching a clip by its edge, drawing a note and dragging on the ruler (the arrangement and the piano roll are canvases and the pointer tool with coordinates was not available, the third run in a row), a MIDI device, the Boost mode, anything listened to. Not built: C in a real bar of three beats, which the producer’s notation does not allow yet. An unexplained observation: in a four-note bass clip, the piano roll’s accessible list gave three notes while the counter said four and the saved project holds all four.',
      fr: 'Non essayé : étirer un clip par son bord, dessiner une note et glisser sur la règle (l’arrangement et le piano roll sont des canevas et l’outil de pointeur à coordonnées n’était pas disponible, troisième passage de suite), un périphérique MIDI, le mode Boost, tout ce qui s’écoute. Non construit : C dans une vraie mesure à trois temps, que la notation du producteur ne permet pas encore. Une observation inexpliquée : dans un clip de basse de quatre notes, la liste accessible du piano roll n’en a donné que trois alors que le compteur disait quatre et que le projet enregistré les contient toutes les quatre.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7648327885',
  tracks: [
    { name: 'Accroche', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Basse', color: '#d99e3f' },
    { name: 'Accords', color: '#c1ab3c' },
    { name: 'Cloche', color: '#a0b751' },
    { name: 'Nappe', color: '#79bf72' },
  ],
  sections: [
    {
      name: {
        en: 'A, the hook: eight bars (an arpeggio that climbs, a neighbour note, a fall, four times, one step higher on each chord of G, E minor, C, D) played twice; plucked chords on the offbeats, a syncopated bass, the drums from bar 5, and drums and bass cut on beat 3 of bar 16',
        fr: 'A, l’accroche : huit mesures (un arpège qui monte, une note voisine, une retombée, quatre fois, un cran plus haut à chaque accord de Sol, Mi m, Do, Ré) jouées deux fois ; accords pincés sur les contretemps, basse syncopée, la batterie dès la mesure 5, et batterie et basse coupées au troisième temps de la mesure 16',
      },
      bars: 16,
      parts: 5,
    },
    {
      name: {
        en: 'B, E♭ major, no drums: the pad (E♭ maj7, C m7, A♭ maj7, D 7 sus4, D 7), a held bass and a sine bell that starts from G, the common note, and ends on F♯, the leading note of the return; a clap lift on the last beat of bar 24',
        fr: 'B, Mi♭ majeur, sans batterie : la nappe (Mi♭ maj7, Do m7, La♭ maj7, Ré 7 sus4, Ré 7), une basse tenue et une cloche au sinus qui part de Sol, la note commune, et finit sur Fa♯, la sensible du retour ; une levée de clap sur le dernier temps de la mesure 24',
      },
      bars: 8,
      parts: 4,
    },
    {
      name: {
        en: 'A, an octave up: the hook one octave higher, then from bar 33 the chords and the pad of B under it; a clap roll in bar 40',
        fr: 'A, une octave plus haut : l’accroche une octave au-dessus, puis dès la mesure 33 les accords et la nappe de B dessous ; un roulement de clap à la mesure 40',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'C, A dorian, no bass: a single chord (A m7, B m7, C maj7, D 7) climbing by scale degrees, struck every three sixteenths, the hi-hat in three against a kick on the quarter note; in bar 48 only the hi-hat stays',
        fr: 'C, La dorien, sans basse : un seul accord (La m7, Si m7, Do maj7, Ré 7) monté par degrés, frappé toutes les trois doubles croches, le charley en trois contre la grosse caisse à la noire ; à la mesure 48, le charley reste seul',
      },
      bars: 8,
      parts: 3,
    },
    {
      name: {
        en: 'A, full: everything, with the pad of B and the hi-hat of C; the bell answers the hook in its rests (57) while its filter finishes opening, then the hook doubled at the octave (65)',
        fr: 'A, plein : tout, avec la nappe de B et le charley de C ; la cloche répond à l’accroche dans ses soupirs (57) pendant que son filtre finit de s’ouvrir, puis l’accroche doublée à l’octave (65)',
      },
      bars: 24,
      parts: 8,
    },
    {
      name: {
        en: 'Coda: the hook alone, its last note changed, G held, the only time it ends on the tonic',
        fr: 'Coda : l’accroche seule, sa dernière note changée, Sol tenu, la seule fois où elle finit sur la tonique',
      },
      bars: 8,
      parts: 1,
    },
  ],
} satisfies JourneyEntry
