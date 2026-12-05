/** Exporting the song as a WAV file (issue #297): the menu entry, the dialog, the progress and what it says at the end. */

import { defineFeature } from './feature'

export const audioExport = defineFeature(
  {
    'project.menu.export': 'Export audio…',

    'export.title': 'Export audio',
    'export.fileName': 'File name',
    'export.recentNames': 'Recent names',
    'export.finalName': 'Will be saved as {name}',
    'export.mute.one': '1 track is muted: {names}. The export takes it into account.',
    'export.mute.many': '{count} tracks are muted: {names}. The export takes them into account.',
    'export.solo': 'Solo: {names}. Only these tracks are exported.',
    'export.length': 'The file will last about {duration} (plus the time the effects ring out), around {size} MB.',
    'export.nothingSaved': 'Nothing was saved.',
    'export.rangeCut': 'The song is shorter than the bars of the last export: the last bar was brought back to the end of the song.',
    'export.rangeGone': 'The song is shorter than the bars of the last export: the dialog goes back to the whole song.',
    'export.lowerMaster': 'Lower the master by {db} dB and export again',
    'export.range': 'What to export',
    'export.range.song': 'The song, from the start to the end of the last clip',
    'export.range.loop': 'The loop region',
    'export.range.noLoop': 'The loop region (draw one first: drag on the arrangement’s ruler)',
    'export.range.bars': 'Some bars',
    'export.range.from': 'From bar',
    'export.range.to': 'to bar',
    'export.range.badBars': 'The last bar cannot come before the first one.',
    'export.format': 'Format',
    'export.format.pcm24': 'WAV, 24 bits',
    'export.format.pcm16': 'WAV, 16 bits',
    'export.format.float32': 'WAV, 32-bit float',
    'export.rate': 'Sample rate',
    'export.note':
      'The file is rendered by the same engine that plays your song, faster than real time, so it is exactly what you hear. Effects such as the echo ring out after the last note.',
    'export.noChoice': 'This browser cannot ask where to save: the file goes to your downloads.',
    'export.empty': 'There is nothing to export yet. Put a clip in the arrangement first.',
    'export.start': 'Export',
    'export.cancel': 'Cancel',
    'export.close': 'Close',

    'export.waiting':
      'A level measure or an analysis is rendering, and two renders at once would use too much memory. The export starts when it is done. You can also cancel the export.',
    'export.afterWait': 'The measure is done. Click Export again to choose where to save the file: the browser asks for a fresh click.',
    'export.picking': 'Choose where to save the file…',
    'export.rendering': 'Rendering… {percent} %',
    'export.tail': 'The song is rendered. Letting the effects ring out…',
    'export.done': 'Saved “{name}” ({size} MB, {duration}).',
    'export.downloaded': 'Downloaded “{name}” ({size} MB, {duration}).',
    'export.peak': 'Highest level: {db} dBFS.',
    'export.silent': 'The file is silent.',
    'export.limited':
      'Your mix was pushed into the output limiter (up to {db} dB of gain reduction). The file does not clip, but it was audibly limited. Lower the master volume and export again for a cleaner sound.',
    'export.tailCut': 'An effect was still ringing after 30 seconds, so the file stops there.',
    'export.missing':
      'Faulk could not read these audio files, so their clips are silent in the file: {names}. Check that they are in the project folder, then export again.',

    'export.failed': 'The export failed. Nothing was saved.',
    'export.refused':
      'Faulk cannot export the project as asked. Check that the arrangement has a clip, that the loop region exists and that the bars are inside the song.',
    'export.tooLong': 'This range lasts more than 30 minutes, which is the longest export. Choose fewer bars.',
    'export.tooBig':
      'This browser keeps the whole file in memory until the end, and this one is too big for that (more than 400 MB). Use Chrome or Edge, or choose fewer bars, 16 bits or 44.1 kHz.',
    'export.noAccess': 'The browser did not allow that file. Choose another place.',
    'export.writeFailed': 'The file could not be written. Nothing was saved.',
    'export.inFolder': 'The helper saves the file in the project folder, in “exports”. A file of the same name is kept: the new one gets a number.',
    'export.savedInFolder': 'Saved in the project folder: “{name}” ({size} MB, {duration}).',
    'export.folderChanged': 'The project folder changed during the export. Nothing was saved. Export again.',
    'export.helperBusy': 'The helper is already exporting. Wait for it to finish, then export again.',
    'export.helperLost': 'The connection to the helper was lost during the export. If it was almost done, the file may be in the project folder, in “exports”.',
    'export.helperSilent': 'The helper stopped answering during the export. Nothing was saved. Export again.',
  },
  {
    'project.menu.export': 'Exporter l’audio…',

    'export.title': 'Exporter l’audio',
    'export.fileName': 'Nom du fichier',
    'export.recentNames': 'Noms récents',
    'export.finalName': 'Sera enregistré sous {name}',
    'export.mute.one': '1 piste coupée : {names}. L’export en tient compte.',
    'export.mute.many': '{count} pistes coupées : {names}. L’export en tient compte.',
    'export.solo': 'Solo : {names}. Seules ces pistes sont exportées.',
    'export.length': 'Le fichier durera environ {duration} (plus le temps que les effets mettent à s’éteindre), soit environ {size} Mo.',
    'export.nothingSaved': 'Rien n’a été enregistré.',
    'export.rangeCut': 'Le morceau est plus court que les mesures du dernier export : la dernière mesure a été ramenée à la fin du morceau.',
    'export.rangeGone': 'Le morceau est plus court que les mesures du dernier export : la boîte revient au morceau entier.',
    'export.lowerMaster': 'Baisser le master de {db} dB et exporter à nouveau',
    'export.range': 'Ce qu’il faut exporter',
    'export.range.song': 'Le morceau, du début à la fin du dernier clip',
    'export.range.loop': 'La zone de boucle',
    'export.range.noLoop': 'La zone de boucle (trace-en une d’abord : glisse sur la règle de l’arrangement)',
    'export.range.bars': 'Quelques mesures',
    'export.range.from': 'De la mesure',
    'export.range.to': 'à la mesure',
    'export.range.badBars': 'La dernière mesure ne peut pas venir avant la première.',
    'export.format': 'Format',
    'export.format.pcm24': 'WAV, 24 bits',
    'export.format.pcm16': 'WAV, 16 bits',
    'export.format.float32': 'WAV, 32 bits flottants',
    'export.rate': 'Fréquence d’échantillonnage',
    'export.note':
      'Le fichier est calculé par le même moteur que celui qui joue ton morceau, plus vite que le temps réel : c’est exactement ce que tu entends. Les effets comme l’écho se prolongent après la dernière note.',
    'export.noChoice': 'Ce navigateur ne peut pas demander où enregistrer : le fichier va dans tes téléchargements.',
    'export.empty': 'Il n’y a encore rien à exporter. Place d’abord un clip dans l’arrangement.',
    'export.start': 'Exporter',
    'export.cancel': 'Annuler',
    'export.close': 'Fermer',

    'export.waiting':
      'Une mesure de niveau ou une analyse est en cours, et deux rendus à la fois prendraient trop de mémoire. L’export démarre quand elle est finie. Tu peux aussi annuler l’export.',
    'export.afterWait': 'La mesure est finie. Clique à nouveau sur Exporter pour choisir où enregistrer le fichier : le navigateur demande un clic tout frais.',
    'export.picking': 'Choisis où enregistrer le fichier…',
    'export.rendering': 'Calcul en cours… {percent} %',
    'export.tail': 'Le morceau est calculé. Les effets se terminent…',
    'export.done': '« {name} » est enregistré ({size} Mo, {duration}).',
    'export.downloaded': '« {name} » est téléchargé ({size} Mo, {duration}).',
    'export.peak': 'Niveau le plus haut : {db} dBFS.',
    'export.silent': 'Le fichier est muet.',
    'export.limited':
      'Ton mix a été poussé dans le limiteur de sortie (jusqu’à {db} dB de réduction de gain). Le fichier n’écrête pas, mais il a été limité de façon audible. Baisse le volume général et exporte à nouveau pour un son plus propre.',
    'export.tailCut': 'Un effet résonnait encore après 30 secondes, le fichier s’arrête donc là.',
    'export.missing':
      'Faulk n’a pas pu lire ces fichiers audio, leurs clips sont donc muets dans le fichier : {names}. Vérifie qu’ils sont dans le dossier du projet, puis exporte à nouveau.',

    'export.failed': 'L’export a échoué. Rien n’a été enregistré.',
    'export.refused':
      'Faulk ne peut pas exporter le projet comme demandé. Vérifie que l’arrangement contient un clip, que la zone de boucle existe et que les mesures sont dans le morceau.',
    'export.tooLong': 'Cette plage dure plus de 30 minutes, ce qui est le plus long export possible. Choisis moins de mesures.',
    'export.tooBig':
      'Ce navigateur garde tout le fichier en mémoire jusqu’à la fin, et celui-ci est trop gros pour cela (plus de 400 Mo). Utilise Chrome ou Edge, ou choisis moins de mesures, le 16 bits ou 44,1 kHz.',
    'export.noAccess': 'Le navigateur n’a pas autorisé ce fichier. Choisis un autre endroit.',
    'export.writeFailed': 'Le fichier n’a pas pu être écrit. Rien n’a été enregistré.',
    'export.inFolder':
      'Le helper enregistre le fichier dans le dossier du projet, dans « exports ». Un fichier du même nom est gardé : le nouveau reçoit un numéro.',
    'export.savedInFolder': 'Enregistré dans le dossier du projet : « {name} » ({size} Mo, {duration}).',
    'export.folderChanged': 'Le dossier du projet a changé pendant l’export. Rien n’a été enregistré. Exporte à nouveau.',
    'export.helperBusy': 'Le helper exporte déjà. Attends qu’il ait fini, puis exporte à nouveau.',
    'export.helperLost':
      'La connexion au helper a été perdue pendant l’export. S’il était presque fini, le fichier est peut-être dans le dossier du projet, dans « exports ».',
    'export.helperSilent': 'Le helper a cessé de répondre pendant l’export. Rien n’a été enregistré. Exporte à nouveau.',
  },
)
