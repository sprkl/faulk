import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-18',
  slug: 'balancelle',
  title: 'Balancelle',
  commit: '6daae5e',
  genre: {
    en: 'Dreamy instrumental in C minor at 104 bpm that sits for a while on a swing: a four-beat groove, then a whole section in 6/8 in the relative key of E♭ major, then the groove again carrying the melody home. A plucked chord riff opens alone behind a low-pass filter that opens by an octave, the sub bass and the drums join one by one, and the rhythm drops two beats early so that the riff alone crosses into 6/8. There a warm pad and a sine voice with long notes (dotted quarter, dotted quarter, then a whole bar) carry the harmony over a soft pulse, the cycle changes order on bar 41, the voice touches its one high A♭ and ends on a held D alone over half a bar of silence. The groove comes back all at once on bar 49 with the same cell turned into a 3 + 3 + 2 on the beat, one single drum roll on bar 64, and the piece ends on a C minor add9 whose top note is that D',
    fr: 'Instrumental songeur en Do mineur à 104 bpm qui s’assoit un moment sur une balancelle : un groove à quatre temps, puis toute une section en 6/8 dans le ton relatif de Mi♭ majeur, puis le groove de nouveau, rapportant la mélodie à la maison. Un riff d’accords pincés ouvre seul derrière un passe-bas qui s’ouvre d’une octave, la basse sub et la batterie le rejoignent une à une, et la rythmique lâche deux temps avant la barre pour que le riff seul passe en 6/8. Là, une nappe chaude et une voix sinus aux notes longues (noire pointée, noire pointée, puis une mesure entière) portent l’harmonie sur un pouls doux, le cycle change d’ordre à la mesure 41, la voix touche son unique La♭ aigu et finit sur un Ré tenu, seul, par-dessus une demi-mesure de vide. Le groove revient d’un coup à la mesure 49 avec la même cellule devenue un 3 + 3 + 2 sur le temps, un seul roulement de batterie à la mesure 64, et le morceau finit sur un Do mineur add9 dont la note haute est ce Ré',
  },
  bpm: 104,
  key: { tonic: 'C', mode: 'minor' },
  bars: 72,
  duration: 155.6,
  model: 'Claude Fable',
  skills: ['music-producer'],
  brief: {
    en: 'No style profile; the imposed form is F8, A then B in another meter then A’, 72 bars: 24 of 4/4, 24 of 6/8 and 24 of 4/4, written with the notation of bars of #1167 and read back against the project. At 104 bpm the eighth keeps its length, so a bar of 6/8 is three quarter notes and the felt beat becomes the dotted quarter. Three constraints: A never has more than three parts (riff, bass, drums), entering one by one; the voice’s cell keeps its rhythm in both meters (it fills a bar of 6/8, and becomes a 3 + 3 + 2 on the groove in 4/4); one single drum roll in the whole piece, on bar 64, and one single note above G5, the A♭5 of bar 43. The brief asked to try #1221 (held notes picked up at a jump of the transport, ranges rendered two bars earlier), to confirm the known limits (#1162, the comfort lines of #253, no noise source and no detune in the Oscillator) and to check each lead against the mix with “Measure without” in the Level panel. This is the first track built with a section in 6/8 since #1167.',
    fr: 'Pas de profil de style ; la forme imposée est F8, A puis B dans une autre mesure puis A’, 72 mesures : 24 de 4/4, 24 de 6/8 et 24 de 4/4, écrites avec la notation des mesures de #1167 et relues contre le projet. À 104 bpm la croche garde sa durée, donc une mesure de 6/8 vaut trois noires et le temps ressenti devient la noire pointée. Trois contraintes : A n’a jamais plus de trois parties (riff, basse, batterie), qui entrent une par une ; la cellule de la voix garde son rythme dans les deux mesures (elle remplit une mesure de 6/8 et devient un 3 + 3 + 2 sur le groove en 4/4) ; un seul roulement de batterie dans tout le morceau, à la mesure 64, et une seule note au-dessus de Sol5, le La♭5 de la mesure 43. Le brief demandait d’essayer #1221 (notes tenues reprises à un saut du transport, plages rendues deux mesures plus tôt), de confirmer les limites connues (#1162, les lignes de confort de #253, ni source de bruit ni désaccord dans l’Oscillator) et de contrôler chaque lead dans le mix avec « Mesurer sans » du panneau Niveau. C’est le premier morceau construit avec une section en 6/8 depuis #1167.',
  },
  built: {
    en: 'The forty-second day built through the interface only, and the whole sheet was built: 5 tracks, 20 clips, 25 placements, 253 notes, 4 lanes of 18 points, 9 effects, 4 markers, two changes of time signature and two of key. The 20 clips and their placements took five minutes of clock, the sounds and lanes two, the mix and the exports six. The page was driven by batches of gestures sent to a Chromium started by the agent, the shared browser tools still being blocked. The section in 6/8 was built like the rest: the changes of signature and key placed before the clips, one step of “Eighth” per bar of six, the piano roll and the Level panel counting in bars of 6/8; a four-bar clip of 4/4 dropped into the 6/8 section reads “bar 25 beat 1 to bar 30 beat 2”, which is right, so the voice’s cell was rewritten for the return instead of copied (seven notes). The saved project’s notes were compared with the sheet before the first export and again on the final folder: the 16 melodic clips are identical to their blocks, the 4 drum clips were compared step by step and velocity by velocity, and the 25 placements follow the windows of the sheet. The folder was reopened after “New project”: tracks, volumes, pans, placements, markers, signatures, keys, tempo and lanes came back, and the export of the reopened project is identical byte for byte to the first. The pack is the project as the app exported it.',
    fr: 'Quarante-deuxième jour construit par l’interface seule, et toute la fiche a été construite : 5 pistes, 20 clips, 25 placements, 253 notes, 4 couloirs de 18 points, 9 effets, 4 marqueurs, deux changements de signature et deux de tonalité. Les 20 clips et leurs placements ont pris cinq minutes d’horloge, les sons et les couloirs deux, le mix et les exports six. La page a été pilotée par lots de gestes envoyés à un Chromium lancé par l’agent, le navigateur partagé étant toujours bloqué. La section en 6/8 s’est construite comme le reste : changements de signature et de tonalité posés avant les clips, « Croche » comme pas d’une mesure de six, piano roll et panneau Niveau comptant en mesures de 6/8 ; un clip de quatre mesures de 4/4 posé dans la section en 6/8 se lit « mesure 25 temps 1 à 30 temps 2 », ce qui est juste, donc la cellule de la voix a été réécrite pour le retour plutôt que copiée (sept notes). Les notes du projet enregistré ont été comparées à la fiche avant le premier export puis sur le dossier final : les 16 clips mélodiques sont identiques à leur bloc, les 4 clips de batterie ont été comparés pas par pas et vélocité par vélocité, et les 25 placements suivent les fenêtres de la fiche. Le dossier a été rouvert après « Nouveau projet » : pistes, volumes, pans, placements, marqueurs, signatures, tonalités, tempo et couloirs sont revenus, et l’export du projet rouvert est identique octet par octet au premier. Le pack est le projet tel que l’app l’a exporté.',
  },
  tested: [
    {
      en: '#1221 verified in its four forms, all right. Playback started in the middle of a held chord (Ctrl+G to bar 28, the pad chord held since 27): the pad sounds from 28.2 (−21 to −23 dB on the meter; the day before, −60 dB until the next chord). A loop inside a held note (Ctrl+Shift+G, 28 to 28): the pad resumes on each return with its attack. After a pause in the middle of the chord (pause at 35.4, then Space) the pad comes back, and so does the voice’s G begun before the pause. “Measure without” on a range that starts mid-note against the whole exports: bar 32 without the voice 1.2 dB against 1.18, bar 48 2.8 against 2.84, bar 28 without the pad 2.3 against 2.35; the “A few bars” export from bar 28 reads −18.41 dBFS against −18.40 in the whole export. This closes the gap of the day before (#1218)',
      fr: '#1221 vérifiée sous ses quatre formes, juste partout. Lecture lancée au milieu d’un accord tenu (Ctrl+G à la mesure 28, l’accord de nappe tenu depuis 27) : la nappe sonne dès 28.2 (−21 à −23 dB au vumètre ; la veille, −60 dB jusqu’à l’accord suivant). Boucle dans une note tenue (Ctrl+Maj+G, 28 à 28) : la nappe reprend à chaque retour avec son attaque. Après une pause au milieu de l’accord (pause à 35.4, puis Espace) la nappe revient, et le Sol de la voix commencé avant la pause aussi. « Mesurer sans » sur une plage qui commence au milieu d’une note, contre les exports entiers : mesure 32 sans la voix 1,2 dB contre 1,18, mesure 48 2,8 contre 2,84, mesure 28 sans la nappe 2,3 contre 2,35 ; l’export « Quelques mesures » depuis la mesure 28 lit −18,41 dBFS contre −18,40 dans l’export entier. Cela ferme le défaut de la veille (#1218)',
    },
    {
      en: 'Lead check with “Measure without”, one export per lead (the mixer’s mute button, restored afterwards), all between 1 and 3 dB: the riff 2.48 dB on bars 5 to 8 (filter still closed, with the bass alone), 1.19, 1.18 and 1.18 dB while its filter opens by an octave (600 Hz to 1.2 kHz, no drop in volume), 0.5 dB from bar 49, where it accompanies the voice; the voice 2.35, 1.67 and 1.75 dB over the three passes of B (1.92 dB on the A♭5 of bar 43), then 1.88, 1.61, 1.58 and 1.96 dB in the return. No export gave a difference of 0.1 dB, so the mutes did go through. The first round, at −8 dB everywhere with the pad at −12 dB, read the voice 5.6 dB on bars 25 to 32 and 2.8 dB on 33 to 48: two stepped volume lanes (−11.5, −9.5 then −8 dB) and the pad at −9 dB during B fixed it in one round, read in twenty seconds in the panel. Global peak −0.30 dBFS, −17.0 dBFS RMS, crest factor 16.7 dB; the return on bar 49 is 0.7 dB above B and 2 dB above the first A; mono loses 0.15 dB, nothing cancels',
      fr: 'Contrôle des leads avec « Mesurer sans », un export par lead (le bouton Couper du mixeur, rétabli ensuite), tous entre 1 et 3 dB : le riff 2,48 dB sur les mesures 5 à 8 (filtre encore fermé, avec la basse seule), 1,19, 1,18 et 1,18 dB pendant que son filtre s’ouvre d’une octave (600 Hz à 1,2 kHz, sans baisse de volume), 0,5 dB dès la mesure 49, où il accompagne la voix ; la voix 2,35, 1,67 et 1,75 dB sur les trois passages de B (1,92 dB sur le La♭5 de la mesure 43), puis 1,88, 1,61, 1,58 et 1,96 dB au retour. Aucun export n’a donné un écart de 0,1 dB : les coupures sont bien passées. Le premier tour, à −8 dB partout et la nappe à −12 dB, lisait la voix à 5,6 dB sur 25 à 32 et à 2,8 dB sur 33 à 48 : deux couloirs de volume en paliers (−11,5, −9,5 puis −8 dB) et la nappe à −9 dB pendant B ont corrigé en un tour, lu en vingt secondes au panneau. Crête globale −0,30 dBFS, −17,0 dBFS RMS, facteur de crête 16,7 dB ; le retour à la mesure 49 est 0,7 dB au-dessus de B et 2 dB au-dessus du premier A ; le mono perd 0,15 dB, rien ne s’annule',
    },
    {
      en: '#1162 confirmed again: the voice in solo at the centre, Reverb at 20 %, comes out 1.8 dB louder on the right over bars 41 to 48 (up to 5 dB on a note, and louder on the left on others). It was compensated with a pan at L25, for lack of better, which brought the two sides to 0.2 dB over the piece (0.4 dB to the right before, 0.7 dB in the return). The meter does not separate left from right. Still true: the Oscillator has no noise source and no detune between two oscillators; stretching a clip with the mouse announces nothing; F2 and double-click do nothing on a key marker; the start of a cut placement is said in beats of its content',
      fr: '#1162 confirmée de nouveau : la voix en solo, au centre, Reverb à 20 %, sort 1,8 dB plus fort à droite sur les mesures 41 à 48 (jusqu’à 5 dB sur une note, et plus fort à gauche sur d’autres). Elle a été compensée par un panoramique à L25, faute de mieux, ce qui a ramené les deux côtés à 0,2 dB sur le morceau (0,4 dB à droite avant, 0,7 dB au retour). Le vumètre ne sépare pas la gauche de la droite. Toujours vrai : l’Oscillator n’a ni source de bruit ni désaccord entre deux oscillateurs ; étirer un clip à la souris n’annonce rien ; F2 et le double-clic ne font rien sur un repère de tonalité ; le départ d’un placement coupé est dit en temps du contenu',
    },
  ],
  gaps: [
    {
      en: 'Space does not start playback after Ctrl+G from a track’s row (#1223, filed that day): click a track, Ctrl+G 35, Enter, Space, and nothing happens, the position stays at 35.1.000 with no announcement; one click on the row and Space starts it. The same after F2 then Enter and after Ctrl+K then Escape. “Go to a bar then listen” is the commonest gesture, and the “?” list says “Everywhere: play and stop, Space”. The likely cause is the focus given back to the row after a keystroke counting as a keyboard focus, so the rule of #332 leaves Space to the button. The ▶ button works.',
      fr: 'Espace ne lance pas la lecture après Ctrl+G depuis la ligne d’une piste (#1223, ouverte ce jour-là) : clic sur une piste, Ctrl+G 35, Entrée, Espace, et rien ne se passe, la position reste à 35.1.000 sans annonce ; un clic sur la ligne, puis Espace, et la lecture part. Pareil après F2 puis Entrée et après Ctrl+K puis Échap. « Aller à une mesure puis écouter » est le geste le plus courant, et la liste « ? » dit « Partout : lecture et arrêt, Espace ». La cause probable est le focus rendu à la ligne après une frappe, compté comme un focus au clavier, si bien que la règle de #332 laisse Espace au bouton. Le bouton ▶ marche.',
    },
    {
      en: 'A reverb that leans (#1162) forces a centred lead to be compensated with a pan found by trial: an export in solo, a left-right reading tool, one try. And the lead check still needs one volume lane per lead as soon as a section changes density (here the voice nearly alone in the first pass of B): doable in one round thanks to the Level panel. There is no dotted value in the length of notes: in 6/8 a dotted quarter is typed as an eighth and two commas, harmless with step entry, heavy with the mouse.',
      fr: 'Une Reverb qui penche (#1162) oblige à compenser un lead centré par un panoramique trouvé à tâtons : un export en solo, un outil de lecture gauche-droite, un essai. Et le contrôle des leads demande encore un couloir de volume par lead dès qu’une section change de densité (ici la voix presque seule au premier passage de B) : faisable en un tour grâce au panneau Niveau. Il n’y a pas de valeur pointée dans la longueur des notes : en 6/8 une noire pointée se tape une croche et deux virgules, sans gravité avec la saisie pas à pas, lourd à la souris.',
    },
    {
      en: 'Three comforts went to #253: the announcement of a clip dragged with the mouse leaves out the beat (“Moved to bar 36” for 36 beat 4); Alt+K puts a second marker on a bar that already has one without saying anything; the bar number disappears from the ruler where signature, key and marker stack up (bars 25 and 49). Not buildable: a filtered breath under the empty half-bar of bar 48 (no noise source in Faulk), left out of the sheet from the start. Nothing was missing from the sheet itself, the 6/8 section included.',
      fr: 'Trois conforts sont allés dans #253 : l’annonce d’un clip glissé à la souris tait le temps (« Déplacé à la mesure 36 » pour 36 temps 4) ; Alt+K pose un second marqueur sur une mesure qui en a déjà un, sans rien dire ; le numéro de mesure disparaît de la règle là où signature, tonalité et marqueur s’empilent (mesures 25 et 49). Non constructible : un souffle filtré sous la demi-mesure vide de la mesure 48 (aucune source de bruit dans Faulk), écarté dès la fiche. Rien n’a manqué à la fiche elle-même, section en 6/8 comprise.',
    },
    {
      en: 'Not tried: a hardware MIDI device (not possible without a page script), the Boost mode (no helper), the launch grid, live recording and audio tracks. Everything was read as numbers, nothing listened to: the length of the empty half-bar on bar 48, the weight of the return on bar 49, the balance of the voice in B where it is nearly alone, and the width of the pad once folded to mono were left to the ear.',
      fr: 'Non essayé : un périphérique MIDI (impossible sans script de page), le mode Boost (pas de helper), la grille de lancement, l’enregistrement en direct et les pistes audio. Tout a été lu sur des chiffres, rien écouté : la durée de la demi-mesure vide de la mesure 48, le poids du retour à la mesure 49, l’équilibre de la voix en B où elle est presque seule et la largeur de la nappe une fois repliée en mono sont restés à l’oreille.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7834704052',
  tracks: [
    { name: 'Riff', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Basse', color: '#ea9356' },
    { name: 'Nappe', color: '#d99e3f' },
    { name: 'Chant', color: '#c1ab3c' },
  ],
  sections: [
    {
      name: {
        en: 'The riff alone (1): plucked chords over C m7, A♭ maj7, F m7, G m7, one chord per bar, its filter opening',
        fr: 'Le riff seul (1) : des accords pincés sur Do m7, La♭ maj7, Fa m7, Sol m7, un accord par mesure, son filtre s’ouvrant',
      },
      bars: 4,
      parts: 1,
    },
    {
      name: {
        en: 'The bass enters (5), then the drums on the fourth beat of bar 8',
        fr: 'La basse entre (5), puis la batterie sur le quatrième temps de la mesure 8',
      },
      bars: 4,
      parts: 3,
    },
    {
      name: {
        en: 'The full groove, three parts and no more (9); drums and bass stop two beats early on 24.3, the riff crosses alone as its filter closes',
        fr: 'Le groove complet, trois parties et pas plus (9) ; batterie et basse lâchent deux temps avant la barre, à 24.3, le riff passe seul pendant que son filtre se ferme',
      },
      bars: 16,
      parts: 3,
    },
    {
      name: {
        en: 'The swing, first pass (25): 6/8 and E♭ major, a soft pulse, the pad fades in and the voice lays its cell almost alone over E♭ maj7, C m7, A♭ maj7, B♭ sus4, two bars each',
        fr: 'La balancelle, premier passage (25) : 6/8 et Mi♭ majeur, un pouls doux, la nappe arrive par un fondu et la voix pose sa cellule presque seule sur Mi♭ maj7, Do m7, La♭ maj7, Si♭ sus4, deux mesures chacun',
      },
      bars: 8,
      beats: 24,
      parts: 3,
    },
    {
      name: {
        en: 'Second pass (33): the bass comes in, the pulse gets a soft clap, the voice climbs to G5',
        fr: 'Deuxième passage (33) : la basse entre, le pouls gagne un clap doux, la voix monte jusqu’au Sol5',
      },
      bars: 8,
      beats: 24,
      parts: 4,
    },
    {
      name: {
        en: 'Third pass (41): the cycle changes order (A♭ maj7, F m7, C m7, G sus4), the pad’s filter opens, the voice touches its one A♭5 on 43; on 48.4 everything stops but the held D of the voice, alone over half a bar of silence',
        fr: 'Troisième passage (41) : le cycle change d’ordre (La♭ maj7, Fa m7, Do m7, Sol sus4), le filtre de la nappe s’ouvre, la voix touche son unique La♭5 à la 43 ; à 48.4 tout s’arrête sauf le Ré tenu de la voix, seul par-dessus une demi-mesure de vide',
      },
      bars: 8,
      beats: 24,
      parts: 4,
    },
    {
      name: {
        en: 'The return (49): back to 4/4 and C minor, the whole groove at once, the voice’s cell turned into a 3 + 3 + 2 on the beat',
        fr: 'Le retour (49) : retour au 4/4 et à Do mineur, tout le groove d’un coup, la cellule de la voix devenue un 3 + 3 + 2 sur le temps',
      },
      bars: 8,
      parts: 4,
    },
    {
      name: {
        en: 'The pad returns (57) and the voice goes up to G5; the one drum roll of the piece on bar 64',
        fr: 'La nappe revient (57) et la voix monte au Sol5 ; le seul roulement du morceau à la mesure 64',
      },
      bars: 8,
      parts: 6,
    },
    {
      name: {
        en: 'The last groove (65): the first cell of the voice again over the full band',
        fr: 'Le dernier groove (65) : la première cellule de la voix de nouveau sur tout le groupe',
      },
      bars: 4,
      parts: 5,
    },
    {
      name: {
        en: 'The end (69): the riff halves its pace, the drums stop at the end of 70, and the piece rests on C m add9 with the voice on the ninth, the D of bar 48',
        fr: 'La fin (69) : le riff ralentit de moitié, la batterie s’arrête à la fin de 70, et le morceau se pose sur Do m add9 avec la voix sur la neuvième, le Ré de la mesure 48',
      },
      bars: 4,
      parts: 5,
    },
  ],
} satisfies JourneyEntry
