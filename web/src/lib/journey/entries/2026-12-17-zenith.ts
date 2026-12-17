import type { JourneyEntry } from '../types'

export default {
  date: '2026-12-17',
  slug: 'zenith',
  title: 'Zénith',
  commit: '5897dcf',
  genre: {
    en: 'Bright, slightly wistful instrumental in D major at 122 bpm that opens on its summit with no introduction, then watches it recede. A five-note square hook behind a low-pass filter, a plucked arpeggio, a warm pad that ducks on the kick and a round sub bass play from bar 1; the rhythm drops two beats early, the hook is left alone with the pad as its filter closes, the bass comes back on a held D under a bell’s counter-melody, and the second peak replays the same hook over new chords (B minor, then a whole tone higher in E major from bar 49). The bell sings a long phrase, takes the hook over for the last eight bars and settles on a suspended chord that does not resolve',
    fr: 'Instrumental lumineux et un peu nostalgique en Ré majeur à 122 bpm qui s’ouvre sur son sommet, sans introduction, puis le regarde s’éloigner. Un chant carré de cinq notes derrière un passe-bas, un arpège pincé, une nappe chaude pompée par la grosse caisse et un sub rond jouent dès la mesure 1 ; la rythmique lâche deux temps avant la barre, le chant reste seul avec la nappe pendant que son filtre se ferme, la basse revient sur un Ré tenu sous le contre-chant d’une cloche, et le second pic rejoue la même accroche sur d’autres accords (Si mineur, puis un ton plus haut en Mi majeur dès la mesure 49). La cloche chante une longue phrase, reprend l’accroche pour les huit dernières mesures et se pose sur un accord suspendu qui ne se résout pas',
  },
  bpm: 122,
  key: { tonic: 'D', mode: 'major' },
  bars: 80,
  duration: 159.3,
  model: 'Claude Fable',
  skills: ['music-producer'],
  style: 'drifting-cycles',
  brief: {
    en: 'Style profile drifting-cycles; the imposed form is F1, a reverse arc that opens on the peak, 80 bars of 4/4 (#1167). Three constraints: the hook never changes its notes within a key (five notes, heard over three chord frames); the bass holds one pedal for the whole push-back and moves only on the first beat of the second peak; one single drum roll in the whole piece, on bar 48. The brief asked to try #1215 (the label of a placement cut inside its content), to confirm the known limit #1162, to check each lead against the mix with “Measure without” in the Level panel, and to compare the project’s notes with the sheet.',
    fr: 'Profil de style drifting-cycles ; la forme imposée est F1, un arc inversé qui s’ouvre sur le sommet, 80 mesures de 4/4 (#1167). Trois contraintes : l’accroche ne change jamais ses notes dans une tonalité (cinq notes, entendues sur trois images d’accords) ; la basse tient une seule pédale pendant toute la repousse et ne bouge qu’au premier temps du second pic ; un seul roulement de batterie dans tout le morceau, à la mesure 48. Le brief demandait d’essayer #1215 (le libellé d’un placement coupé dans son contenu), de confirmer la limite connue #1162, de contrôler chaque lead dans le mix avec « Mesurer sans » du panneau Niveau et de comparer les notes du projet à la fiche.',
  },
  built: {
    en: 'The forty-first day built through the interface only, and the whole sheet was built: 7 tracks, 26 clips, 32 placements, 305 notes, 7 lanes of 27 points, 13 effects, 7 markers and 1 key change on bar 49. The run took about ten minutes of clock from opening the page to the final export, two of them for the 26 clips. The page was driven by batches of gestures sent to a Chromium started by the agent, the shared browser tools being blocked since 11 December. The saved project’s notes were compared with the sheet before the export and again on the final folder: the 22 melodic clips are identical to their blocks, the 4 drum clips were read back in the list, and the 32 placements follow the arrangement, windows included. The arpeggio is played by Cascade from held chords: the sheet writes the chords, and the arpeggio itself was read on a solo export (an even level over the sixteen sixteenths of a bar). The folder was reopened after “New project”: tracks, placements, markers, key change, devices and the detection source came back as left. The mix took three rounds in the Level panel before the export. An empty clip left in the reserve has no placement. The pack is the project folder as the app saved it.',
    fr: 'Quarante et unième jour construit par l’interface seule, et toute la fiche a été construite : 7 pistes, 26 clips, 32 placements, 305 notes, 7 couloirs de 27 points, 13 effets, 7 marqueurs et 1 changement de tonalité à la mesure 49. Le passage a duré une dizaine de minutes d’horloge, de l’ouverture de la page à l’export final, dont deux pour les 26 clips. La page a été pilotée par lots de gestes envoyés à un Chromium lancé par l’agent, le navigateur partagé étant bloqué depuis le 11 décembre. Les notes du projet enregistré ont été comparées à la fiche avant l’export puis sur le dossier final : les 22 clips mélodiques sont identiques à leur bloc, les 4 clips de batterie ont été relus dans la liste, et les 32 placements suivent l’arrangement, fenêtres comprises. L’arpège est joué par Cascade à partir d’accords tenus : la fiche écrit les accords, et l’arpège lui-même a été relu sur un export de la piste en solo (un niveau égal sur les seize doubles croches d’une mesure). Le dossier a été rouvert après « Nouveau projet » : pistes, placements, marqueurs, changement de tonalité, devices et source de détection sont revenus comme laissés. Le mix a pris trois tours au panneau Niveau avant l’export. Un clip vide reste dans la réserve, sans placement. Le pack est le dossier du projet tel que l’app l’a enregistré.',
  },
  tested: [
    {
      en: '#1215 verified: a four-bar bass clip placed from bar 1 to 16.2 and cut at 6.3 (Ctrl+E) gives a second piece that reads “bar 6 beat 3 to 16 beat 2, linked, starts at beat 7 of the content, plays its content once, then one more part”. The start is right (22 beats before it, 22 mod 16 = 6, so beat 7) and so are the passes (ten beats left, one whole pass, fourteen beats). Cut again at bar 11, the two pieces say “starts at beat 7” and “starts at beat 9 of the content”, both right. Two Undo returned the original placement. The start is still counted in beats from the clip’s beginning, not in bar.beat (a line added to #253)',
      fr: '#1215 vérifiée : un clip de basse de quatre mesures posé de 1 à 16.2 et coupé à 6.3 (Ctrl+E) donne un second morceau qui se lit « mesure 6 temps 3 à 16 temps 2, lié, commence au temps 7 du contenu, joue son contenu une fois, puis une partie de plus ». Le départ est juste (22 temps avant lui, 22 mod 16 = 6, donc temps 7) et les passes aussi (dix temps de reste, une passe entière, quatorze temps). Coupé encore à 11, les deux morceaux disent « commence au temps 7 » et « commence au temps 9 du contenu », justes tous les deux. Deux Annuler ont rendu le placement d’origine. Le départ reste compté en temps depuis le début du clip, pas en mesure.temps (une ligne ajoutée à #253)',
    },
    {
      en: '“Measure without” in the Level panel, one export per lead (the mixer’s mute button, restored afterwards). The hook read 1.30, 1.41, 1.56, 1.69 and 1.82 dB over its five stretches and the bell 1.55, 1.28, 1.39, 1.77, 2.15 and 2.24 dB, all within 1 to 3 dB except the bell on bar 49 (0.79 dB, a held note under the full peak, left). No export gave a difference of 0.1 dB, so the mutes did go through. Three rounds before the export: the first, with no volume lane, read the hook 4.1 dB alone with the pad (bars 17 to 24), the counter-melody 0.7 to 0.9 dB (buried) and the last voice 3.3 dB; four stepped volume lanes brought them within range. The first peak is the loudest, by 0.2 dB (−14.7 against −14.9 dBFS RMS), the master’s Compressor holding both peaks at the same level; global peak −0.30 dBFS, crest factor 15.9 dB',
      fr: '« Mesurer sans » du panneau Niveau, un export par lead (le bouton Couper du mixeur, rétabli ensuite). L’accroche lisait 1,30, 1,41, 1,56, 1,69 et 1,82 dB sur ses cinq plages et la cloche 1,55, 1,28, 1,39, 1,77, 2,15 et 2,24 dB, tous entre 1 et 3 dB sauf la cloche à la mesure 49 (0,79 dB, une note tenue sous le pic complet, laissée). Aucun export n’a donné un écart de 0,1 dB : les coupures sont bien passées. Trois tours avant l’export : le premier, sans couloir de volume, lisait l’accroche à 4,1 dB seule avec la nappe (mesures 17 à 24), le contre-chant à 0,7 à 0,9 dB (enterré) et la dernière voix à 3,3 dB ; quatre couloirs de volume en paliers les ont ramenés dans la plage. Le premier pic est le plus fort, de 0,2 dB (−14,7 contre −14,9 dBFS RMS), le Compressor du master tenant les deux pics au même niveau ; crête globale −0,30 dBFS, facteur de crête 15,9 dB',
    },
    {
      en: '#1162 confirmed again, nothing new to add: the bell in solo at the centre, Reverb at 25 %, comes out 0.8 dB louder on the right over bars 57 to 64 (up to 2.1 dB on a note and 4.1 dB in the tail), and the hook in solo (Reverb at 20 %) swings from −0.8 to +1.4 dB with the note. Over the whole piece the two sides differ by 0.05 dB; the stretch of bars 17 to 24 comes out 1.1 dB louder on the left, the pad being set to L20',
      fr: '#1162 confirmée de nouveau, rien à ajouter : la cloche en solo, au centre, Reverb à 25 %, sort 0,8 dB plus fort à droite sur les mesures 57 à 64 (jusqu’à 2,1 dB sur une note et 4,1 dB dans la queue), et l’accroche en solo (Reverb à 20 %) oscille de −0,8 à +1,4 dB selon la note. Sur le morceau entier les deux côtés diffèrent de 0,05 dB ; la plage des mesures 17 à 24 sort 1,1 dB plus fort à gauche, la nappe étant réglée à L20',
    },
    {
      en: 'The filter of the hook opens by less than an octave, 1.2 to 1.6 kHz (0.4 octave), with no drop in volume; F2 on a key-change marker still does nothing (seen again while naming the seven markers: the arrow stops on the change placed on bar 49, just after the marker). The sidechain works: the pad dips by 7 dB on each beat, read on a solo export',
      fr: 'Le filtre de l’accroche s’ouvre de moins d’une octave, 1,2 à 1,6 kHz (0,4 octave), sans baisse de volume ; F2 sur un repère de changement de tonalité ne fait toujours rien (revu en nommant les sept marqueurs : la flèche s’arrête sur le changement posé à la mesure 49, juste après le marqueur). Le sidechain marche : la nappe plonge de 7 dB sur chaque temps, lu sur un export en solo',
    },
  ],
  gaps: [
    {
      en: 'A range that starts in the middle of a held note does not play it: in the Level panel, in “Measure without” and in the “A few bars” export. The bell holds an E5 from 48.1 to the end of bar 49, and “Measure without” on bar 49 alone reads 0.0 dB where the whole exports read 0.79 dB; a two-bar pad chord is missing the same way on an even bar (bar 26: −16.81 dBFS in the piece, −17.2 in the panel, −17.25 in the export). Live playback started at 26 does the same. Lead checks go through ranges that often start mid-note (#1218, filed that day).',
      fr: 'Une plage qui commence au milieu d’une note tenue ne la joue pas : au panneau Niveau, dans « Mesurer sans » et dans l’export « Quelques mesures ». La cloche tient un Mi5 de 48.1 à la fin de la mesure 49, et « Mesurer sans » sur la seule mesure 49 lit 0,0 dB là où les exports entiers lisent 0,79 dB ; un accord de nappe de deux mesures manque de même à une mesure paire (mesure 26 : −16,81 dBFS dans le morceau, −17,2 au panneau, −17,25 dans l’export). La lecture lancée à 26 fait pareil. Le contrôle d’un lead passe justement par des plages qui commencent souvent au milieu d’une note (#1218, ouverte ce jour-là).',
    },
    {
      en: 'The form “the first peak is the loudest” only comes by trial: with the master’s Compressor, both peaks come out at the same level whatever is removed, and two rounds (drums −2.5 dB, arpeggio −2 dB after the first peak) bought 0.2 dB. Checking the leads still takes one volume lane per lead as soon as a section changes density (four stepped lanes here), and each edit of a point goes through the mixer (“Automate: Volume”), Ctrl+G, “Add a point”, the value: possible, long.',
      fr: 'La forme « le premier pic est le plus fort » ne s’obtient qu’à tâtons : avec le Compressor du master, les deux pics sortent au même niveau quoi qu’on enlève, et deux tours (batterie −2,5 dB, arpège −2 dB après le premier pic) ont donné 0,2 dB d’avance. Le contrôle des leads demande encore un couloir de volume par lead dès qu’une section change de densité (quatre couloirs en paliers ici), et chaque retouche d’un point passe par le mixeur (« Automatiser : Volume »), Ctrl+G, « Ajouter un point », la valeur : faisable, long.',
    },
    {
      en: 'Not buildable: filtered-noise risers (no noise source in Faulk, neither a noise oscillator nor a provided sample), left out from the sheet on; a stacked, detuned lead (the Oscillator has one voice per note, no detune between two oscillators), approached by Bloom on a square. A held note carried across a seam needed a 16-bar clip with one note, since a pattern of the sheet cannot cross a seam. Two comforts went to #253: the start of a cut placement said in bar.beat of its content, and stretching a clip by its edge with the mouse announces nothing.',
      fr: 'Non constructible : les montées de bruit filtré (aucune source de bruit dans Faulk, ni oscillateur de bruit ni échantillon fourni), écartées dès la fiche ; un lead empilé et désaccordé (l’Oscillator n’a qu’une voix par note, pas de désaccord entre deux oscillateurs), approché par Bloom sur un carré. Une note tenue par-dessus une couture a demandé un clip de seize mesures avec une seule note, un motif de la fiche ne traversant pas une couture. Deux conforts sont allés dans #253 : le départ d’un placement coupé dit en mesure.temps du contenu, et étirer un clip par son bord à la souris n’annonce rien.',
    },
    {
      en: 'Not tried: a hardware MIDI device (not possible without a page script), the Boost mode (no helper), anything listened to: the weight of the held E under the full second peak and the suspended last chord were left to the ear.',
      fr: 'Non essayé : un périphérique MIDI (impossible sans script de page), le mode Boost (pas de helper), tout ce qui s’écoute : le poids du Mi tenu sous le second pic complet et le dernier accord suspendu sont restés à l’oreille.',
    },
  ],
  journal: 'https://github.com/sprkl/faulk/issues/362#issuecomment-7799703535',
  tracks: [
    { name: 'Accroche', color: '#f08098' },
    { name: 'Batterie', color: '#f18a76' },
    { name: 'Charley', color: '#ea9356' },
    { name: 'Basse', color: '#d99e3f' },
    { name: 'Nappe', color: '#c1ab3c' },
    { name: 'Arp', color: '#a0b751' },
    { name: 'Cloche', color: '#79bf72' },
  ],
  sections: [
    {
      name: {
        en: 'The first peak, cold open: everything plays from bar 1 (hook, arpeggio, pad, bass, drums, hi-hat) over D maj7, B m7, G maj7, A sus4, one chord per bar; the rhythm stops two beats early on 16.3 and the hook holds its D',
        fr: 'Le premier pic, ouverture à froid : tout joue dès la mesure 1 (accroche, arpège, nappe, basse, batterie, charley) sur Ré maj7, Si m7, Sol maj7, La sus4, un accord par mesure ; la rythmique s’arrête deux temps avant la barre, à 16.3, et l’accroche tient son Ré',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'The hook alone with the pad as their filters close, the pad ducking on nothing: the distance (17)',
        fr: 'L’accroche seule avec la nappe pendant que leurs filtres se ferment : l’éloignement (17)',
      },
      bars: 8,
      parts: 2,
    },
    {
      name: {
        en: 'The push-back on a held D (25): the bass returns as a pedal under G sus2, D maj7, E m7, A sus4, two bars each; the bell’s counter-melody enters, then clap, hi-hat and arpeggio together on 33',
        fr: 'La repousse sur un Ré tenu (25) : la basse revient en pédale sous Sol sus2, Ré maj7, Mi m7, La sus4, deux mesures chacun ; le contre-chant de la cloche entre, puis le clap, le charley et l’arpège ensemble à la 33',
      },
      bars: 16,
      parts: 7,
    },
    {
      name: {
        en: 'The second peak (41): the same hook over B m7, E m7, G maj7, D add9/F♯, the bass moving for the first time in sixteen bars; the cleared bar 48 (kick on the 1, the only drum roll, a held E5 from the bell) and the whole piece a whole tone higher, in E major, from 49',
        fr: 'Le second pic (41) : la même accroche sur Si m7, Mi m7, Sol maj7, Ré add9/Fa♯, la basse bougeant pour la première fois depuis seize mesures ; la mesure éclaircie 48 (grosse caisse sur le 1, le seul roulement, un Mi5 tenu à la cloche) et tout le morceau un ton plus haut, en Mi majeur, dès la 49',
      },
      bars: 16,
      parts: 12,
    },
    {
      name: {
        en: 'The dissolving (57): the hook and the clap leave, the bell sings its one long phrase over a pedal on E; the exits come in a different order from the entries (61, 65, 69) and the pad is left alone on 69',
        fr: 'La dissolution (57) : l’accroche et le clap sortent, la cloche chante sa longue phrase sur une pédale de Mi ; les sorties se font dans un ordre différent des entrées (61, 65, 69) et la nappe reste seule à la 69',
      },
      bars: 16,
      parts: 6,
    },
    {
      name: {
        en: 'The last voice (73): the hook passes to the bell, shrinks to its first cell and rests on a held E, the suspended fourth of B: the chord does not resolve',
        fr: 'La dernière voix (73) : l’accroche passe à la cloche, se réduit à sa première cellule et se pose sur un Mi tenu, la quarte suspendue de Si : l’accord ne se résout pas',
      },
      bars: 8,
      parts: 2,
    },
  ],
} satisfies JourneyEntry
