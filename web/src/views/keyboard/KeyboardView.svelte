<script lang="ts">
  /**
   * The on-screen keyboard, a tab of the bottom panel next to the piano roll: two octaves from the
   * computer keyboard's octave, the notes that sound lit, the octave and the target, and the panic button
   * (the `synth.all_notes_off` command). The keys are playable (#1103): a press goes through the same `live.input_note_on` and
   * `live.input_note_off` commands as the computer keyboard and a MIDI input, so a note sounds on the selected track and the armed
   * ones, and every note that sounds lights its key, whatever played it. On a drum kit a key shows the name of its sound, as the
   * instrument's descriptor gives it (a device's own English name, untranslated).
   */
  import PianoStrip from '../../lib/components/PianoStrip.svelte'
  import { instrumentNamedKeys } from '../../lib/project/tracks'
  import { keyHelpParams } from '../../lib/shortcuts'
  import { useStores } from '../../lib/stores'
  import { allNotesOff } from '../../lib/synth-commands'
  import { pitchName } from '../piano-roll/roll'

  const { engine, ui, dispatcher, keys } = useStores()
  const t = ui.t
  /** The sounds the selected track's instrument names (a drum kit), by key; empty for a pitched instrument. */
  const sounds = $derived(new Map((keys.target ? instrumentNamedKeys(keys.target.track) : []).map(({ key, name }) => [key, name])))
  const keyName = (note: number) => (sounds.has(note) ? `${sounds.get(note)} (${pitchName(note)})` : pitchName(note))
  /** A named sound shows its name; otherwise a C shows its note name, so the octave is readable. */
  const keyText = (note: number) => sounds.get(note) ?? (note % 12 === 0 ? pitchName(note) : null)
</script>

<div class="keyboard" data-testid="keyboard-panel">
  <div class="head">
    <span class="value" data-testid="keys-octave">{t('keys.octave', { n: keys.octave })}</span>
    <span class="muted target" data-testid="keys-target">{keys.targetHint}</span>
    <button class="ghost" data-testid="panic" onclick={() => dispatcher.run(allNotesOff())}>{t('panic')}</button>
  </div>
  <PianoStrip
    low={(keys.octave + 1) * 12}
    active={engine.activeNotes}
    name={keyName}
    shown={keyText}
    label={t('keys.piano')}
    onpress={(note, at) => keys.pressScreenKey(note, at)}
    onrelease={(note, at) => keys.releaseScreenKey(note, at)}
  />
  <p class="muted help" data-testid="keys-piano-help">{t('keys.pianoHelp')}</p>
  <p class="muted help" data-testid="keys-help">
    {t('keys.help', keyHelpParams(ui.keyLayout))}{#if !ui.keyLayout}
      {t('shortcut.layoutUnknown')}{/if}
  </p>
</div>

<style>
  .keyboard {
    display: flex;
    flex-direction: column;
    gap: var(--fk-space-3);
    max-width: 960px;
    padding: var(--fk-space-3) var(--fk-space-4);
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--fk-space-3);
  }
  .muted {
    margin: 0;
    color: var(--fk-text-muted);
  }
  .target {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .head button {
    margin-left: auto;
    height: var(--fk-control);
    padding: 0 var(--fk-space-4);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    background: transparent;
    cursor: pointer;
    white-space: nowrap;
  }
  .head button:hover {
    background: var(--fk-surface-2);
  }
</style>
