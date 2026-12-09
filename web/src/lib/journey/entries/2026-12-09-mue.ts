import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-09',
  slug: 'mue',
  title: 'Mue',
  commit: '637f65e',
  genre: {
    en: 'Slow, dreamy electronic instrumental that sheds its skin five times without going back: a loop of plucked chords in D dorian, a bass cell under a sung line, the line turned into a pad, a harmony that moves to F major under a third idea, and that idea alone; one bar of 2/4 at the hinge',
    fr: 'Instrumental électronique lent et rêveur qui mue cinq fois sans jamais revenir : une boucle d’accords pincés en Ré dorien, une cellule de basse sous un chant, le chant devenu nappe, une harmonie qui se déplace en Fa majeur sous une troisième idée, et cette idée seule ; une mesure de 2/4 à la charnière',
  },
  bpm: 92,
  key: { tonic: 'D', mode: 'dorian' },
  bars: 96,
  duration: 249.2,
  model: 'Claude Fable',
  skills: ['music-producer'],
  brief: {
    en: 'No style profile, in the imposed form F11 “Through-composed morph”, 96 bars at 92 bpm: D dorian, then F major from bar 49 (the B becomes B♭ as the harmony moves). Three constraints: nothing comes back (each section keeps one fragment of the one before and changes the rest); the 3+3+2 rhythm is the only thread (chords of the first section, then the bass, then a texture in the last); three voices at most in a chord, and joins made by taking away. The brief also asked for one bar of 2/4 crossed by an effect set to the bar, to try #1159 (the placements’ clipboard, Ctrl+X) and #1145 (the Reverb’s centred output, to measure the balance again), to confirm the known limits (#1137, #1138, #1139, #1141), to check each lead in the Level panel and one section against an export, to read the left/right balance, and to compare the project’s notes with the sheet bar by bar.',
    fr: 'Sans profil de style, dans la forme imposée F11 « Through-composed morph », 96 mesures à 92 bpm : Ré dorien, puis Fa majeur dès la mesure 49 (le Si devient Si♭ quand l’harmonie se déplace). Trois contraintes : rien ne revient (chaque section ne garde qu’un fragment de la précédente et change le reste) ; le rythme 3+3+2 est le seul fil (accords de la première section, puis la basse, puis une texture à la dernière) ; trois voix au plus par accord, et des coutures faites par retrait. Le brief demandait aussi une mesure de 2/4 traversée par un effet calé sur la mesure, d’essayer #1159 (le presse-papiers des placements, Ctrl+X) et #1145 (la sortie centrée de la Reverb, pour remesurer la balance), de confirmer les limites connues (#1137, #1138, #1139, #1141), de contrôler chaque lead au panneau Niveau et une section sur un export, de lire la balance gauche / droite, et de comparer les notes du projet à la fiche mesure par mesure.',
  },
  built: {
    en: 'The thirty-third day built through the interface only, and the whole sheet was built: 7 tracks, 27 clips, 31 placements, 333 notes (302 melodic, 31 drums), 6 automation lanes (22 points), 20 devices, a time signature change (2/4 at bar 48, 4/4 at bar 49) and a key change (F major at bar 49). The clips, notes and placements took 11 minutes, the sounds and the mix 4, the lanes 2, the lead check 5 (two retouches), and the exports and the search on the balance 8. The sheet’s notation only knows 4/4: it writes bar 48 as a bar of 4/4 whose beats 3 and 4 are empty, and in Faulk it is a real change of signature with a two-beat clip (“Motif hoquet”, D5, F5, A5: the first half bar of “Motif germe”). The form is 382 beats (95 bars of four beats and the bar of 2/4), the audio lasts 4:09 (382 beats at 92 bpm: 249.1 s in the WAV, 249.2 s in the MP3). The pad’s filter has a LFO set to two bars where the sheet asked for one: there is no “1 bar” value (#1163); it crosses the bar of 2/4 and starts again on bar 49 (#1106, read per beat on a solo export). The saved project’s notes were compared with the sheet bar by bar from the exported note list (pitches, positions and lengths): the 21 melodic clips that have a block in the sheet are identical to it, and the 22nd, “Motif hoquet”, is the first two beats of “Motif germe”; the five drum clips were read back from their note lists. One slip was caught on the way: the accents of “Hat droit”, typed in capitals in one stroke, came out at 60 (the driver does not send Shift) and were typed again with Shift+T. Three retouches after measuring went back into the sheet: the Motif at −7 dB (1.0 dB, then 1.3 dB on bars 57 to 72), a volume lane on the Motif and one on the chords for the last section (the Motif read 6.1 dB above the rest on bars 73 to 80, 2.9 dB after), and the pad at L45 and the Motif at L22 to offset the Reverb. The lead check was done in the Level panel (four rounds of eight readings), then with an export without the two leads (they never play together), and the two agree to 0.05 dB. The Chant adds 2.2 dB with its filter closed (bars 13 to 16), 2.1 dB in the middle of the opening (21 to 24), 2.1 dB at its end (25 to 28; 2.0 in the panel) and 1.1 dB on the leftovers (37, 38, 41, 42). The Motif adds 0.7 dB on the seed (49 to 56, under the range, left: it is not whole yet), 1.2 and 1.3 dB on the densest sections (57 to 64, 65 to 72), 2.8 and 2.7 dB on 73 to 80 and 81 to 88, 2.3 dB on 89 to 92 and 2.8 dB on the last four bars; on bar 48 it is alone, so the gap means nothing there. Balance: the first render, everything centred but the hi-hat at L20 and the chords at R25, was 0.5 dB louder on the right on bars 49 to 72 (0.4 to 0.8 dB on 73 to 92, 1.3 dB on the last four); the final render is at 0.1 dB over the whole song (0.1 dB on bars 49 to 72, 0.2 on 73 to 80, 1.1 on the last four bars, where the chords at R25 and the tails weigh). The export: peak −0.3 dBFS, −18.8 dBFS RMS, crest factor 18.5 dB; by section the RMS goes from −32.5 dBFS (the last four bars) to −16.9 dBFS (bars 57 to 72). All of this was measured on the files, not listened to.',
    fr: 'Trente-troisième jour construit par l’interface seule, et toute la fiche a été construite : 7 pistes, 27 clips, 31 placements, 333 notes (302 mélodiques, 31 de batterie), 6 couloirs d’automation (22 points), 20 devices, un changement de signature (2/4 à la mesure 48, 4/4 à la mesure 49) et un changement de tonalité (Fa majeur à la mesure 49). Les clips, notes et placements ont pris 11 minutes, les sons et le mix 4, les couloirs 2, le contrôle des leads 5 (deux retouches), et les exports et la recherche sur la balance 8. La notation de la fiche ne connaît que le 4/4 : elle écrit la mesure 48 comme une mesure de 4/4 dont les temps 3 et 4 sont vides, et dans Faulk c’est un vrai changement de signature avec un clip de deux temps (« Motif hoquet », Ré5, Fa5, La5 : la première demi-mesure de « Motif germe »). La forme fait 382 temps (95 mesures de quatre temps et la mesure de 2/4), l’audio dure 4:09 (382 temps à 92 bpm : 249,1 s dans le WAV, 249,2 s dans le MP3). Le LFO du filtre de la nappe est calé sur deux mesures là où la fiche en voulait une : il n’y a pas de valeur « 1 mesure » (#1163) ; il traverse la mesure de 2/4 et repart sur la barre de 49 (#1106, lu par temps sur un export de la nappe en solo). Les notes du projet enregistré ont été comparées à la fiche mesure par mesure dans la liste de notes exportée (hauteurs, positions et longueurs) : les 21 clips mélodiques qui ont un bloc dans la fiche lui sont identiques, et le 22ᵉ, « Motif hoquet », est les deux premiers temps de « Motif germe » ; les cinq clips de batterie ont été relus dans leurs listes de notes. Un écart a été rattrapé en route : les accents de « Hat droit », tapés en majuscules d’un trait, sortaient à 60 (le pilote n’envoie pas Maj) et ont été retapés avec Maj+T. Trois retouches après mesure sont revenues dans la fiche : le Motif à −7 dB (1,0 dB, puis 1,3 dB sur les mesures 57 à 72), un couloir de volume sur le Motif et un sur les accords pour la dernière section (le Motif se lisait 6,1 dB au-dessus du reste sur 73 à 80, 2,9 dB après), et la nappe à L45 et le Motif à L22 pour compenser la Reverb. Le contrôle des leads s’est fait au panneau Niveau (quatre tours de huit lectures), puis par un export sans les deux leads (ils ne jouent jamais ensemble), et les deux concordent à 0,05 dB près. Le Chant ajoute 2,2 dB filtre fermé (mesures 13 à 16), 2,1 dB au milieu de l’ouverture (21 à 24), 2,1 dB à sa fin (25 à 28 ; 2,0 au panneau) et 1,1 dB sur les restes (37, 38, 41, 42). Le Motif ajoute 0,7 dB sur le germe (49 à 56, sous la fourchette, laissé : il n’est pas encore entier), 1,2 et 1,3 dB sur les sections les plus denses (57 à 64, 65 à 72), 2,8 et 2,7 dB sur 73 à 80 et 81 à 88, 2,3 dB sur 89 à 92 et 2,8 dB sur les quatre dernières mesures ; à la mesure 48 il est seul, l’écart n’y a pas de sens. Balance : le premier rendu, tout au centre sauf le charley à L20 et les accords à R25, était 0,5 dB plus fort à droite sur les mesures 49 à 72 (0,4 à 0,8 dB sur 73 à 92, 1,3 dB sur les quatre dernières) ; le rendu final est à 0,1 dB sur tout le morceau (0,1 dB sur 49 à 72, 0,2 sur 73 à 80, 1,1 sur les quatre dernières, où pèsent les accords à R25 et les queues). L’export : crête −0,3 dBFS, −18,8 dBFS RMS, facteur de crête 18,5 dB ; par section le RMS va de −32,5 dBFS (les quatre dernières mesures) à −16,9 dBFS (mesures 57 à 72). Tout cela est mesuré sur les fichiers, pas écouté.',
  },
  tested: [
    {
      en: 'The placements’ clipboard (#1159): “Motif germe” copied at four bars, the source lengthened to eight, then Ctrl+Shift+V at bar 81: four bars pasted, linked (the day before, the source’s current length). Same on “Motif A”, “Hat droit” and “Beat droit”. Ctrl+X on “Motif hoquet”: “Cut: 1 clip, ready to paste”, the placement leaves the timeline; Ctrl+Shift+V puts it back (“Pasted: 1 clip at bar 48”), and a second Ctrl+V at the same place is refused with its reason (“Not pasted: the place is taken by “Motif hoquet” at bar 48, nothing changed”). The Ctrl+X line is in the “?” list, in English and French. A note changed in the clip after the copy does not stop the linked paste (it places the live clip, as #1159 is drawn); not tried: delete the clip, then paste',
      fr: 'Le presse-papiers des placements (#1159) : « Motif germe » copié à quatre mesures, la source allongée à huit, puis Ctrl+Maj+V à la mesure 81 : quatre mesures collées, liées (la veille, la longueur courante de la source). Pareil sur « Motif A », « Hat droit » et « Beat droit ». Ctrl+X sur « Motif hoquet » : « Coupé : 1 clip, prêt à coller », le placement quitte la timeline ; Ctrl+Maj+V le repose (« Collé : 1 clip à la mesure 48 »), et un second Ctrl+V au même endroit est refusé avec sa raison (« Non collé : la place est prise par « Motif hoquet » à la mesure 48, rien n’a changé »). La ligne Ctrl+X est dans la liste « ? », en français et en anglais. Une note changée dans le clip après la copie ne fait pas refuser le collage lié (il pose le clip vivant, c’est le dessin de #1159) ; pas essayé : supprimer le clip puis coller',
    },
    {
      en: 'The effects’ bar divisions across a change of signature (#1106): the pad’s Filter with a LFO of “2 bars”, brightness read per beat on a solo export: bright on bars 45, 47, 49, 51, dark on 46, 50, 52, so the cycle starts again on bar 49, after the bar of 2/4. The changes of signature themselves count the short bar: the ruler, the counter (4 s of playing from bar 47 arrive at 49.2), Alt+N at bar 48 (a clip of two beats), Ctrl+Shift+L “47.1” and “72.3”, and the length the export announces (4:09). Left: there is no “1 bar” value for this LFO, and “1/1” is shifted by half a bar after the 2/4 (measured: open on beats 1 and 2 before, on 3 and 4 after; #1163, new). Hiccup and Trim were not tried',
      fr: 'Les divisions en mesures des effets à travers un changement de signature (#1106) : le Filter de la nappe avec un LFO de « 2 mesures », brillance lue par temps sur un export en solo : clair aux mesures 45, 47, 49, 51, sombre aux mesures 46, 50, 52, le cycle repart donc sur la barre de 49, après la mesure de 2/4. Les changements de signature eux-mêmes comptent la mesure courte : la règle, le compteur (4 s de lecture depuis la mesure 47 arrivent à 49.2), Alt+N à la mesure 48 (un clip de deux temps), Ctrl+Maj+L « 47.1 » et « 72.3 », et la durée que l’export annonce (4:09). Reste : il n’y a pas de valeur « 1 mesure » pour ce LFO, et « 1/1 » se décale d’une demi-mesure après le 2/4 (mesuré : ouvert sur les temps 1 et 2 avant, sur 3 et 4 après ; #1163, nouveau). Hiccup et Trim n’ont pas été essayés',
    },
    {
      en: 'The Reverb’s centred output, measured again (#1145): alone, the Reverb no longer leans; mixed with the direct sound it still does. The pad alone (Reverb size 75 %, damping 70 %, mix 40 %): right +2.5 dB over four bars, up to 5.0 dB on A3-C4-F4 and 0 dB on G3-C4-E4; with the Reverb bypassed 0.01 dB; the same chain at a mix of 100 %: 0.00 dB. At 40 % the left channel comes out 4.3 dB lower than at 100 %: the direct sound and the reverberation partly cancel (a reading of the code, not a measure). The leads (Reverb “Pièce”, size 40 %, mix 20 %, after an Echo): Chant 0.0 dB over eight bars but from −3.7 to +1.3 dB from one beat to the next depending on the note, Motif 0.7 dB to the right; drums and bass alone 0.00 dB. The pad was moved to L45 and the Motif to L22 to offset it (new issue #1162). The pan law is soft near the centre (L10 takes 0.1 dB off the right, L30 1 dB, L50 3 dB)',
      fr: 'La sortie centrée de la Reverb, remesurée (#1145) : seule, la Reverb ne penche plus ; mélangée au signal direct, elle penche encore. La nappe en solo (Reverb taille 75 %, amortissement 70 %, mélange 40 %) : droite +2,5 dB sur quatre mesures, jusqu’à 5,0 dB sur La3-Do4-Fa4 et 0 dB sur Sol3-Do4-Mi4 ; Reverb contournée 0,01 dB ; la même chaîne à mélange 100 % : 0,00 dB. À 40 % le canal gauche sort 4,3 dB plus bas qu’à 100 % : le signal direct et la réverbération s’annulent en partie (une lecture du code, pas une mesure). Les leads (Reverb « Pièce », taille 40 %, mélange 20 %, après un Echo) : Chant 0,0 dB sur huit mesures mais de −3,7 à +1,3 dB d’un temps à l’autre selon la note, Motif 0,7 dB à droite ; batterie et basse en solo 0,00 dB. La nappe a été décalée à L45 et le Motif à L22 pour compenser (issue nouvelle #1162). La loi de panoramique est douce près du centre (L10 retire 0,1 dB à droite, L30 1 dB, L50 3 dB)',
    },
    {
      en: 'The Swing can be automated: a lane “Hi-hat › Swing › Amount”, 58 % then 50 % in a step. The sounds: the pad’s Bloom as an ensemble (stereo phase 150, tone 300 Hz, mix 50 %), an Echo on each lead (dotted eighth, feedback 30 %, mix 20 %), one Reverb preset of the project (“Pièce”) shared by three tracks, a Compressor then a Ceiling at the master. English read back at the end (“Time signature 2/4 from bar 48”, “Key change at bar 49: F major”, “plays its content 3 times”, the Ctrl+X line of the “?” list)',
      fr: 'Le Swing s’automatise : un couloir « Charley › Swing › Quantité », 58 % puis 50 % en palier. Les sons : le Bloom de la nappe en ensemble (phase stéréo 150, tonalité 300 Hz, mélange 50 %), un Echo sur chaque lead (croche pointée, retour 30 %, mélange 20 %), un preset de Reverb du projet (« Pièce ») partagé par trois pistes, un Compressor puis un Ceiling au master. L’anglais relu en fin de passage (« Time signature 2/4 from bar 48 », « Key change at bar 49: F major », « plays its content 3 times », la ligne Ctrl+X de la liste « ? »)',
    },
    {
      en: 'The known limits: #1139 confirmed (the Level panel keeps eight readings: four rounds, “Clear” between each; with seven tracks it covers no mixer strip). #1137: Ctrl+V from a track’s header did nothing and said nothing, but after reopening the project (the clipboard may have been empty): not conclusive. #1138 and #1141 were not tried',
      fr: 'Les limites connues : #1139 confirmée (le panneau Niveau ne garde que huit lectures : quatre tours, « Effacer » entre chaque ; avec sept pistes il ne recouvre aucune tranche). #1137 : Ctrl+V depuis l’en-tête d’une piste n’a rien fait ni rien dit, mais après une réouverture du projet (le presse-papiers était peut-être vide) : pas concluant. #1138 et #1141 n’ont pas été essayées',
    },
  ],
  gaps: [
    {
      en: 'The Reverb still leans when mixed with the direct sound (2.5 dB to the right on a held chord at a mix of 40 %), and nothing in Faulk shows the balance: it takes an export, a measure and a pan to offset it (#1162, new).',
      fr: 'La Reverb penche encore quand on la mélange au signal direct (2,5 dB à droite sur un accord tenu à mélange 40 %), et rien dans Faulk ne montre la balance : il faut exporter, mesurer et compenser au panoramique (#1162, nouveau).',
    },
    {
      en: 'No LFO of one bar on Filter and Ripple, and “1/1” is shifted by half a bar after a short bar: the pad’s breath is built at two bars (#1163, new).',
      fr: 'Pas de LFO d’une mesure sur Filter et Ripple, et « 1/1 » se décale d’une demi-mesure après une mesure courte : le souffle de la nappe est construit à deux mesures (#1163, nouveau).',
    },
    {
      en: 'The Level panel keeps eight readings, so the lead check takes four rounds with “Clear” between each (#1139). Changing the last note of a pasted clip took 14 strokes before typing the pitch (an idea added to #253). The sheet’s notation only knows 4/4.',
      fr: 'Le panneau Niveau ne garde que huit lectures, le contrôle des leads prend donc quatre tours avec « Effacer » entre chaque (#1139). Changer la dernière note d’un clip copié a pris 14 frappes avant de taper la hauteur (une idée ajoutée à #253). La notation de la fiche ne connaît que le 4/4.',
    },
    {
      en: 'Not tried: the mouse at a precise position (dragging a clip’s edge, drawing a note, dragging a marker: this session had clicks, double clicks, keystrokes and fields only), a MIDI device, the Boost mode. Nice to have: a meter per channel or a balance indicator, going to a clip’s last note, a mixer strip that says it shows the lane’s value, the tail added to an export said aloud (a line in #253).',
      fr: 'Non essayé : la souris à une position précise (glisser le bord d’un clip, dessiner une note, glisser un marqueur : cette session n’avait que les clics, doubles clics, frappes et champs), un périphérique MIDI, le mode Boost. Agréable à avoir : un vumètre par canal ou un indicateur de balance, aller à la dernière note d’un clip, une tranche du mixeur qui dise qu’elle affiche la valeur du couloir, la queue ajoutée à l’export dite à voix haute (une ligne dans #253).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7545205319',
  tracks: [
    { name: 'Basse', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Accords', color: '#d99e3f' },
    { name: 'Chant', color: '#c1ab3c' },
    { name: 'Nappe', color: '#a0b751' },
    { name: 'Motif', color: '#79bf72' },
  ],
  sections: [
    {
      name: {
        en: 'First state: plucked chords (D m7, G, C maj7, A m7) in 3+3+2, a slow pulse, a swung hi-hat from bar 5',
        fr: 'Premier état : accords pincés (Ré m7, Sol, Do maj7, La m7) en 3+3+2, un pouls lent, un charley balancé dès la mesure 5',
      },
      bars: 12,
      parts: 4,
    },
    {
      name: {
        en: 'The loop comes undone: the chords lose two hits in three, then stop; the rhythm moves to a bass cell and an eight-bar sung line enters twice (peak F5), its filter opening from 900 Hz to 1.8 kHz',
        fr: 'La boucle se défait : les accords perdent deux coups sur trois, puis se taisent ; le rythme passe à une cellule de basse et un chant de huit mesures entre deux fois (sommet Fa5), son filtre s’ouvrant de 900 Hz à 1,8 kHz',
      },
      bars: 16,
      parts: 5,
    },
    {
      name: {
        en: 'The line becomes the harmony: a pad on D sus2, A m7, D m, E m7 (two bars each), drums from swung to four on the floor, a one-note ostinato, the line keeps its first rise',
        fr: 'Le chant devient l’harmonie : une nappe sur Ré sus2, La m7, Ré m, Mi m7 (deux mesures chacun), la batterie passe du balancé au quatre temps au sol, un ostinato d’une note, le chant ne garde que sa première montée',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'Pivot: D sus2 for two bars, then C, the dominant of F; the kick keeps only the first beat of bar 47',
        fr: 'Pivot : Ré sus2 deux mesures, puis Do, la dominante de Fa ; la grosse caisse ne garde que le premier temps de la mesure 47',
      },
      bars: 3,
      parts: 5,
    },
    {
      name: {
        en: 'Hitch: one bar of 2/4, the seed of the third idea alone',
        fr: 'Hoquet : une mesure de 2/4, le germe de la troisième idée seul',
      },
      bars: 1,
      beats: 2,
      parts: 1,
    },
    {
      name: {
        en: 'F major: B♭ maj7, F/A, G m7, C, one bar each; the motif grows from the ostinato’s rhythm, first half, then whole, then up to C6',
        fr: 'Fa majeur : Si♭ maj7, Fa/La, Sol m7, Do, une mesure chacun ; le motif grandit du rythme de l’ostinato, d’abord à moitié, puis entier, puis jusqu’au Do6',
      },
      bars: 24,
      parts: 5,
    },
    {
      name: {
        en: 'The motif alone: drums and bass do not come back, the pad fades, the 3+3+2 returns as a soft texture of stabs, the motif loses its second half',
        fr: 'Le motif seul : batterie et basse ne reviennent pas, la nappe s’éteint, le 3+3+2 revient en texture douce de stabs, le motif reperd sa seconde moitié',
      },
      bars: 20,
      parts: 3,
    },
    {
      name: {
        en: 'End: one held note, three spaced stabs, a bar of resonance',
        fr: 'Fin : une note tenue, trois coups espacés, une mesure de résonance',
      },
      bars: 4,
      parts: 2,
    },
  ],
} satisfies JourneyEntry
