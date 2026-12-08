import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-08',
  slug: 'deux-rives',
  title: 'Deux rives',
  commit: 'b88b504',
  genre: {
    en: 'Electronic instrumental in two songs sewn together: a dark half-time first shore in E minor, four bars where one chord holds, then a bright four-on-the-floor second shore that rises a tone',
    fr: 'Instrumental électronique en deux morceaux cousus : une première rive sombre en mi-temps, en Mi mineur, quatre mesures où un seul accord tient, puis une seconde rive claire à quatre temps au sol qui monte d’un ton',
  },
  bpm: 120,
  key: { tonic: 'E', mode: 'minor' },
  bars: 80,
  duration: 163.7,
  model: 'Claude Fable',
  style: 'drifting-cycles',
  skills: ['music-producer'],
  brief: {
    en: 'Two songs in one: E minor in half-time (bars 1 to 32), then G major, its relative, four on the floor (bars 33 to 56), then A major after a rise of a tone at bar 57 (the key path is written in the sheet), 120 bpm, 80 bars, in the imposed form “Two tracks in one”. Four bars (33 to 36) hold one common chord (G, B, D) while everything else is replaced. Three constraints: a late rise of a tone at 70 % (bar 57) after a thinned bar and a held note; a melody that is reharmonised, not rewritten (the five-note cell of the first shore comes back sung an octave up on other chords, the long phrase of bars 57 to 64 comes back at 65 on another cycle); the two shores share one track only, the pad. The style profile is drifting-cycles. The brief also asked to check #1155 with a Sluice in sidechain, to spend the free time on precise mouse gestures, the mixer’s sends and returns, exporting separate tracks or a selection and the MIDI effects, to settle the paste that takes the source’s current length, to confirm the known limits (#1137, #1138, #1139, #1141), to check each lead in the Level panel and one section against an export, to read the left/right balance, and to compare the project’s notes with the sheet bar by bar.',
    fr: 'Deux morceaux en un : Mi mineur en mi-temps (mesures 1 à 32), puis Sol majeur, son relatif, à quatre temps au sol (mesures 33 à 56), puis La majeur après une montée d’un ton à la mesure 57 (le chemin des tonalités est écrit dans la fiche), 120 bpm, 80 mesures, dans la forme imposée « Deux pistes en une ». Quatre mesures (33 à 36) tiennent un accord commun (Sol, Si, Ré) pendant que tout le reste est remplacé. Trois contraintes : une montée tardive d’un ton à 70 % (mesure 57) après une mesure amincie et une note tenue ; une mélodie réharmonisée et non réécrite (la cellule de cinq notes de la première rive revient chantée une octave plus haut sur d’autres accords, la longue phrase des mesures 57 à 64 revient à 65 sur un autre cycle) ; les deux rives ne partagent qu’une piste, la nappe. Le profil de style est drifting-cycles. Le brief demandait aussi de vérifier #1155 avec un Sluice en sidechain, de passer le temps libre sur les gestes de souris précis, les envois et retours du mixeur, l’export de pistes séparées ou d’une sélection et les effets MIDI, de trancher le collage qui prend la longueur courante de la source, de confirmer les limites connues (#1137, #1138, #1139, #1141), de contrôler chaque lead au panneau Niveau et une section sur un export, de lire la balance gauche / droite, et de comparer les notes du projet à la fiche mesure par mesure.',
  },
  built: {
    en: 'The thirty-second day built through the interface only, and the whole sheet was built: 8 tracks, 31 clips, 36 placements, 246 notes (210 melodic, 36 drums), 7 automation lanes, 24 devices. The sheet plans 80 bars; the audio lasts 2:44 (81.9 bars at 120 bpm), the last 1.85 bars being the resonance of the held chord after the form, so the entry gives 80. The whole arrangement took 11 minutes, the sounds 3, the lanes 3, the lead check 7 (four retouches) and the exports 2. The tempo family change that the form asks for could not be built as such: Faulk has one tempo per project, so the sheet turns it into a change of feel (half-time, then four on the floor); the held note cannot cross bar 57 (a clip cannot overlap another on its track), so it stops at the bar and the voice takes the same E5 up. The saved project’s notes were compared with the sheet bar by bar: the 25 melodic clips are identical to their block (pitches, positions and lengths), checked again here from the exported note list with a second script (210 notes, no clip without a block), and the six drum clips were read back (Beat demi 3 notes, Beat nu 1, Beat B 6, Roulement 6, Hat 8 4, Hat 16 16). One slip was caught on the way: the two accents of the clap roll, typed with Shift+E, were at velocity 120 and not 127, so they were played again in two gestures. Four retouches after measuring went back into the sheet: the cell from −9 to −8 dB, the pad at −14 dB on bars 9 to 28, the arpeggio from −13 to −15 dB, and a volume lane on the voice for the exit. The lead check was done in the Level panel (four rounds of eight readings), then with an export without the two leads (they never play together), and the two agree to 0.05 dB on the full sections (0.2 dB less in the panel on the very quiet exit). The cell adds 2.0 dB alone with the sub (bars 1 to 8), 1.1 dB with its filter closed (9 to 12), 1.2 and 1.1 dB through the opening from 900 Hz to 1.8 kHz (17 to 20, 21 to 24), 0.6 dB on the leftovers (25 to 28, below the range, wanted: only two notes in two bars) and 1.8 dB on the held note (55 to 56). The voice adds 1.1 dB on bars 45 to 52, 1.4 and 1.5 dB on the long phrase (57 to 64, 65 to 72), 1.8 dB on 73 to 76 and 2.9 dB on the final note (77 to 80): on those last bars it read 6.0 and 8.5 dB before the lane that brings it to −12.5 dB at bar 73 and −15 dB at 77. Left −17.81 and right −17.65 dBFS RMS over the whole song (0.16 dB); the long phrase sits 0.3 to 0.4 dB louder on the right (0.1 dB without the leads), the last four bars 1.5 dB, which the Reverb on the voice’s long notes explains (#1089). The export: peak −0.4 dBFS, −17.7 dBFS RMS, crest factor 17.3 dB; by section the RMS goes from −25.1 dBFS (the last four bars) to −15.4 dBFS (the two lifts). All of this was measured on the files, not listened to.',
    fr: 'Trente-deuxième jour construit par l’interface seule, et toute la fiche a été construite : 8 pistes, 31 clips, 36 placements, 246 notes (210 mélodiques, 36 de batterie), 7 couloirs d’automation, 24 devices. La fiche prévoit 80 mesures ; l’audio dure 2:44 (81,9 mesures à 120 bpm), les 1,85 dernières mesures étant la résonance de l’accord tenu après la forme, l’entrée en annonce donc 80. L’arrangement entier a pris 11 minutes, les sons 3, les couloirs 3, le contrôle des leads 7 (quatre retouches) et les exports 2. Le changement de famille de tempo que demande la forme n’a pas pu être construit tel quel : Faulk n’a qu’un tempo par projet, la fiche en fait donc un changement de carrure (mi-temps, puis quatre temps au sol) ; la note tenue ne peut pas traverser la mesure 57 (un clip ne peut pas en chevaucher un autre sur sa piste), elle s’arrête à la barre et le chant reprend le même Mi5. Les notes du projet enregistré ont été comparées à la fiche mesure par mesure : les 25 clips mélodiques sont identiques à leur bloc (hauteurs, positions et longueurs), revérifiés ici dans la liste de notes exportée avec un second script (210 notes, aucun clip sans bloc), et les six clips de batterie ont été relus (Beat demi 3 notes, Beat nu 1, Beat B 6, Roulement 6, Hat 8 4, Hat 16 16). Un écart a été rattrapé en route : les deux accents du roulement de clap, tapés par Maj+E, étaient à la vélocité 120 et non 127 ; repris en deux gestes. Quatre retouches après mesure sont revenues dans la fiche : la cellule de −9 à −8 dB, la nappe à −14 dB sur les mesures 9 à 28, l’arpège de −13 à −15 dB, et un couloir de volume sur le chant pour la sortie. Le contrôle des leads s’est fait au panneau Niveau (quatre tours de huit lectures), puis par un export sans les deux leads (ils ne jouent jamais ensemble), et les deux concordent à 0,05 dB près sur les sections pleines (0,2 dB de moins au panneau sur la sortie, très calme). La cellule ajoute 2,0 dB seule avec le sub (mesures 1 à 8), 1,1 dB filtre fermé (9 à 12), 1,2 et 1,1 dB pendant l’ouverture de 900 Hz à 1,8 kHz (17 à 20, 21 à 24), 0,6 dB sur les restes (25 à 28, sous la fourchette, voulu : deux notes seulement en deux mesures) et 1,8 dB sur la note tenue (55 à 56). Le chant ajoute 1,1 dB sur les mesures 45 à 52, 1,4 et 1,5 dB sur la longue phrase (57 à 64, 65 à 72), 1,8 dB sur 73 à 76 et 2,9 dB sur la note finale (77 à 80) : sur ces dernières mesures il se lisait 6,0 et 8,5 dB avant le couloir qui le ramène à −12,5 dB à la mesure 73 et −15 dB à 77. Gauche −17,81 et droite −17,65 dBFS RMS sur tout le morceau (0,16 dB) ; la longue phrase est 0,3 à 0,4 dB plus forte à droite (0,1 dB sans les leads), les quatre dernières mesures 1,5 dB, ce que la Reverb sur les notes longues du chant explique (#1089). L’export : crête −0,4 dBFS, −17,7 dBFS RMS, facteur de crête 17,3 dB ; par section le RMS va de −25,1 dBFS (les quatre dernières mesures) à −15,4 dBFS (les deux envols). Tout cela est mesuré sur les fichiers, pas écouté.',
  },
  tested: [
    {
      en: 'The fix for #1155 (Sluice’s detection level, from #1153): with a Sluice on the pad listening to the hi-hat, read four times a second over bars 52 to 56 (28 readings), no reading says “Closed” with a level above a threshold (all the “Closed” readings are at “<−120.0 dB”); “Open” from −17 to −34.5 dB (between the two thresholds the gate stays as it is); “Open (hold)” at −38.4 and −52.4 dB, below the closing threshold. The recent peak is a separate mark, said in the meter’s text (“−27.5 dB. Recent peak −14.5 dB. Opens at −30.0 dB. Closes under −36.0 dB.”). In inverted mode the text reads “Lowers the sound at −30.0 dB. Lets it come back under −36.0 dB.”; the two settings and the state keep their normal-mode names (a line in #253)',
      fr: 'Le correctif de #1155 (niveau de détection de Sluice, suite de #1153) : avec un Sluice sur la nappe à l’écoute du charley, lu quatre fois par seconde pendant les mesures 52 à 56 (28 lectures), aucune lecture ne dit « Fermée » avec un niveau au-dessus d’un seuil (toutes les lectures « Fermée » sont à « <−120,0 dB ») ; « Ouverte » de −17 à −34,5 dB (entre les deux seuils, la porte reste comme elle est) ; « Ouverte (maintien) » à −38,4 et −52,4 dB, sous le seuil de fermeture. La crête récente est une marque à part, dite dans le texte du vumètre (« −27,5 dB. Crête récente −14,5 dB. S’ouvre à −30,0 dB. Se ferme sous −36,0 dB. »). En mode inversé le texte devient « Baisse le son à −30,0 dB. Le laisse revenir sous −36,0 dB. » ; les deux réglages et l’état gardent leurs noms du mode normal (une ligne de #253)',
    },
    {
      en: 'The paste that takes the source’s current length, settled: it is not a regression. The clipboard of #1094 keeps the placement’s identifier, not a copy, and has since the feature exists (the notes of the day before were wrong): “Beat nu” copied at one bar, lengthened to four, pasted: four bars. More awkward: copy, delete the source, paste pastes nothing (“Not pasted: a copied clip no longer exists”), and Ctrl+X does nothing (new, #1157)',
      fr: 'Le collage qui prend la longueur courante de la source, tranché : ce n’est pas un recul. Le presse-papiers de #1094 garde l’identifiant du placement, pas une copie, et c’est ainsi depuis que la fonction existe (les notes de la veille étaient fausses) : « Beat nu » copié à une mesure, allongé à quatre, collé : quatre mesures. Plus gênant : copier, supprimer la source, coller ne colle rien (« Non collé : un clip copié n’existe plus »), et Ctrl+X ne fait rien (nouveau, #1157)',
    },
    {
      en: 'Pasting onto another track, tried for real: the pad’s three chord clips pasted onto the Arp track then raised an octave (+12 in Pitch), eight gestures per clip, no note retyped. The rise of a tone for the second shore (“Basse A”, “Nappe A”, “Chant cellule A”) took seven gestures per clip',
      fr: 'Coller sur une autre piste, essayé pour de bon : les trois clips d’accords de la nappe collés sur la piste Arp puis montés d’une octave (+12 dans Hauteur), huit gestes par clip, aucune note retapée. La montée d’un ton pour la seconde rive (« Basse A », « Nappe A », « Chant cellule A ») a pris sept gestes par clip',
    },
    {
      en: 'The MIDI effects and the mixer: Cascade turns the held chords of the Arp track into an arpeggio (its Division automated in steps: sixteenths, eighths from bar 73, quarters from 75) and Swing makes only the hi-hat swing (58 %); Stack and Scatter were added then undone (settings read, not heard). A Compressor listening to the drum track makes the bass pump, a Sluice on the pad listens to the hi-hat (depth automated 0 to 18 dB on bars 53 to 56), and one Reverb preset of the project (“Pièce”) is shared by three tracks, there being no sends or returns',
      fr: 'Les effets MIDI et le mixeur : Cascade égrène les accords tenus de la piste Arp (sa Division automatisée en paliers : doubles croches, croches dès la mesure 73, noires dès 75) et Swing ne fait balancer que le charley (58 %) ; Stack et Scatter ajoutés puis annulés (réglages lus, pas écoutés). Un Compressor à l’écoute de la batterie fait pomper la basse, un Sluice sur la nappe écoute le charley (profondeur automatisée de 0 à 18 dB sur les mesures 53 à 56), et un preset de Reverb du projet (« Pièce ») est partagé par trois pistes, faute d’envois et de retours',
    },
    {
      en: 'The known limits: #1139 confirmed (the Level panel covers the eighth mixer strip, so “Automate: Volume of Chant” cannot be reached with the panel open; the Δ reads against the previous reading of the same bars; four rounds of eight readings, “Clear” between each). #1137, #1138 and #1141 were not tried again. English read back at the end (“plays its content 15 times, then part of it again”, “Sluice on Nappe listens to Charley, not to Nappe. Open Sluice.”, “Automation of Nappe › Sluice › Depth”)',
      fr: 'Les limites connues : #1139 confirmée (le panneau Niveau recouvre la huitième tranche du mixeur : « Automatiser : Volume de Chant » est inatteignable panneau ouvert ; le Δ se lit contre la lecture précédente des mêmes mesures ; quatre tours de huit lectures, « Effacer » entre chaque). #1137, #1138 et #1141 n’ont pas été réessayées. L’anglais relu en fin de passage (« plays its content 15 times, then part of it again », « Sluice on Nappe listens to Charley, not to Nappe. Open Sluice. », « Automation of Nappe › Sluice › Depth »)',
    },
  ],
  gaps: [
    {
      en: 'The clipboard of placements: copying then deleting the source pastes nothing, the paste follows its source’s length, and Ctrl+X does not exist (#1157, new).',
      fr: 'Le presse-papiers des placements : copier puis supprimer la source ne colle rien, le collé suit la longueur de sa source, et Ctrl+X n’existe pas (#1157, nouveau).',
    },
    {
      en: 'The Level panel covers the eighth mixer strip, and the lead check costs four rounds of eight readings with “Clear” between each (#1139). The Reverb leans to the right on a lead’s long notes (1.9 dB on the last four bars before the pan correction, 1.5 dB after), the pan only catches part of it, and no meter separates left from right (#1089).',
      fr: 'Le panneau Niveau recouvre la huitième tranche du mixeur, et le contrôle des leads coûte quatre tours de huit lectures avec « Effacer » entre chaque (#1139). La Reverb penche à droite sur les notes longues d’un lead (1,9 dB sur les quatre dernières mesures avant la correction du panoramique, 1,5 dB après), le panoramique ne rattrape qu’une partie, et aucun vumètre ne sépare la gauche de la droite (#1089).',
    },
    {
      en: 'A cell of short notes stays at the bottom of the range (1.1 dB) at 2 dB under the bass: three retouches for 0.3 dB. Not buildable: a real tempo change at the hinge (one tempo per project) and a note held across bar 57 (a clip cannot overlap another on its track). Accents of the clap roll: Shift+letter adds 20 from 100, not up to 127.',
      fr: 'Une cellule de notes brèves reste au bas de la fourchette (1,1 dB) à 2 dB sous la basse : trois retouches pour 0,3 dB. Non constructible : un vrai changement de tempo à la charnière (un tempo par projet) et une note tenue à travers la mesure 57 (un clip ne peut pas en chevaucher un autre sur sa piste). Les accents du roulement de clap : Maj+lettre ajoute 20 à partir de 100, pas jusqu’à 127.',
    },
    {
      en: 'Not tried: the mouse at a precise position (stretching a clip by its edge, drawing or moving a note, drawing a loop on the ruler: this session had only click and drag of one element onto another), a MIDI device, the launch grid and note entry from the computer keyboard (done the day before). There are no sends or returns in the mixer, and exporting separate tracks or a selection is not offered (a line in #253).',
      fr: 'Non essayé : la souris à une position précise (étirer un clip par son bord, dessiner ou déplacer une note, tracer une boucle sur la règle : cette session n’avait que le clic et le glisser d’un élément vers un autre), un périphérique MIDI, la grille de lancement et la prise au clavier (faites la veille). Le mixeur n’a ni envois ni retours, et l’export de pistes séparées ou d’une sélection n’est pas proposé (une ligne de #253).',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7510981088',
  tracks: [
    { name: 'Sub', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Basse', color: '#d99e3f' },
    { name: 'Nappe', color: '#c1ab3c' },
    { name: 'Cellule', color: '#a0b751' },
    { name: 'Arp', color: '#79bf72' },
    { name: 'Chant', color: '#4ac495' },
  ],
  sections: [
    {
      name: { en: 'Intro: the sub on E and the five-note cell, no chords', fr: 'Intro : le sub sur Mi et la cellule de cinq notes, aucun accord' },
      bars: 8,
      parts: 2,
    },
    {
      name: {
        en: 'Dark shore: half-time drums, the pad, the cell’s filter opens (900 Hz to 1.8 kHz)',
        fr: 'Rive sombre : batterie à mi-temps, la nappe, le filtre de la cellule s’ouvre (900 Hz à 1,8 kHz)',
      },
      bars: 16,
      parts: 5,
    },
    {
      name: {
        en: 'Leftovers: the cell keeps two notes, then an almost stop (29 to 32)',
        fr: 'Les restes : la cellule ne garde que deux notes, puis un presque-arrêt (29 à 32)',
      },
      bars: 8,
      parts: 5,
    },
    {
      name: {
        en: 'Hinge: one chord holds (G, B, D) while everything else is replaced',
        fr: 'Charnière : un seul accord tient (Sol, Si, Ré) pendant que tout le reste est remplacé',
      },
      bars: 4,
      parts: 4,
    },
    {
      name: {
        en: 'Bright shore: four on the floor, pumping bass, swung hi-hat, arpeggio, the cell sung an octave up',
        fr: 'Rive claire : quatre temps au sol, basse qui pompe, charley balancé, arpège, la cellule chantée une octave plus haut',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'Pedal on E: the pad chopped by the hi-hat, a thinned bar 56, a held E5',
        fr: 'Pédale sur Mi : la nappe hachée par le charley, une mesure 56 amincie, un Mi5 tenu',
      },
      bars: 4,
      parts: 6,
    },
    {
      name: {
        en: 'The rise of a tone: A major, the long eight-bar phrase',
        fr: 'La montée d’un ton : La majeur, la longue phrase de huit mesures',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'Second lift: the same phrase on the same chords in another order',
        fr: 'Second envol : la même phrase sur les mêmes accords dans un autre ordre',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'Exit: the arpeggio slows (sixteenths, eighths, quarters), a held chord and a held note',
        fr: 'Sortie : l’arpège ralentit (doubles croches, croches, noires), un accord et une note tenus',
      },
      bars: 8,
      parts: 6,
    },
  ],
} satisfies JourneyEntry
