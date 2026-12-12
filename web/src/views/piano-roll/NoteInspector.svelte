<script lang="ts">
  /**
   * The fields of the selected notes (#192), under the piano roll's notes: start, length, pitch and velocity. Not there with no
   * selection (#1086), so that the notes get its height; it sits below them, so its coming and going moves neither their top edge nor their scroll. A field shows the notes' common value, or a dash. What is
   * typed belongs to the notes that were selected when the typing began: leaving the field applies it to them, even when that
   * is a click that selects other notes. Enter applies and goes back to the notes (undo is a text edit inside a field), Escape
   * drops the text and goes back too. The field sends nothing itself: `apply` makes one command of an entry, so one undo.
   */
  import { onDestroy, onMount } from 'svelte'
  import type { Note } from '../../lib/generated/protocol'
  import { isHistoryInput } from '../../lib/keyboard'
  import { useStores } from '../../lib/stores'
  import type { Signature } from '../transport/time'
  import { MIXED, NOTE_FIELDS, inspectorShown, fieldText, parseEntry, sharedValue, type Entry, type EntryRefusal, type NoteField } from './note-inspector'

  /** What became of an entry: applied (or nothing to change), why not, or the notes it was typed for are no longer there. */
  type Outcome = { ok: true; notes: readonly Note[]; limited: boolean; changed: number } | { ok: false; why: EntryRefusal | 'gone' | 'refused' }

  let {
    clip,
    notes,
    signature,
    sounds,
    nameOf,
    apply,
    say,
    onleave,
    height = $bindable(0),
  }: {
    clip: string
    /** The selected notes. */
    notes: readonly Note[]
    signature: Signature
    /** A drum kit's sounds by key; null for a pitched instrument. */
    sounds: ReadonlyMap<number, string> | null
    nameOf: (pitch: number) => string
    apply: (target: { clip: string; notes: readonly Note[] }, field: NoteField, entry: Entry) => Outcome
    /** Says a message in the roll's live region. */
    say: (text: string) => void
    /** A key is done with the field: the keyboard goes back to the notes (to `focus` when given). */
    onleave: (focus?: Note) => void
    /** The row's height while it shows, else 0: the roll adds what it takes beyond its room to the panel's minimum. */
    height?: number
  } = $props()

  const { ui } = useStores()
  const t = ui.t

  let draft = $state.raw<{ field: NoteField; text: string; clip: string; notes: readonly Note[] } | null>(null)
  let invalid = $state<NoteField | null>(null)
  let message = $state<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  onDestroy(() => clearTimeout(timer))

  const label = (field: NoteField) => t(`pianoRoll.inspector.${field}`)
  function shown(field: NoteField, of: readonly Note[] = notes): string {
    if (of.length === 0) return ''
    const value = sharedValue(of, field)
    return value === null ? MIXED : fieldText(field, value, signature, nameOf)
  }
  const texts = $derived<Record<NoteField, string>>({ start: shown('start'), length: shown('length'), pitch: shown('pitch'), velocity: shown('velocity') })

  // Not shown: no height to give.
  $effect(() => {
    if (!inspectorShown(notes.length, draft !== null, message !== null)) height = 0
  })

  // Another clip: what was typed was for the notes of the first.
  $effect(() => {
    if (draft && draft.clip !== clip) draft = null
  })

  function tell(text: string) {
    say(text)
    message = text
    clearTimeout(timer)
    timer = setTimeout(() => (message = null), 4000)
  }

  function onInput(field: NoteField, text: string) {
    invalid = null
    message = null
    draft = draft?.field === field ? { ...draft, text } : { field, text, clip, notes }
  }

  /** Applies what was typed, if anything; false when the text is kept to be corrected (`keep`), else the notes now. */
  function commit(keep: boolean): readonly Note[] | false {
    const d = draft
    if (!d) return notes
    // The text the field showed for those notes is no entry.
    if (d.text.trim() === shown(d.field, d.notes)) {
      draft = null
      return d.notes
    }
    const entry = parseEntry(d.field, d.text, signature, sounds)
    if (entry === null) {
      tell(t(`pianoRoll.inspectorHint.${d.field}`))
      if (!keep) draft = null
      else invalid = d.field
      return false
    }
    draft = null
    const done = apply({ clip: d.clip, notes: d.notes }, d.field, entry)
    if (!done.ok) {
      // Refused by the project: the dispatcher shows why itself.
      if (done.why !== 'refused') tell(t(`pianoRoll.inspectorRefused.${done.why}`))
      if (keep && done.why !== 'refused' && done.why !== 'gone') {
        draft = d
        invalid = d.field
        return false
      }
      return notes
    }
    const value = shown(d.field, done.notes)
    const name = label(d.field)
    const text = value === MIXED ? t('pianoRoll.inspectorChanged', { label: name, n: done.changed }) : t('pianoRoll.inspectorSet', { label: name, value })
    if (done.limited) tell(t('pianoRoll.inspectorLimited', { text }))
    else say(text)
    return done.notes
  }

  function onKeyDown(event: KeyboardEvent) {
    // Save and the history of a text field pass; every other key stays here.
    if (event.ctrlKey || event.metaKey || event.altKey) return
    event.stopPropagation()
    if (event.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      const now = commit(true)
      if (now) onleave(now[0])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      draft = null
      invalid = null
      message = null
      onleave()
    }
  }

  function onBlur(event: FocusEvent) {
    // The window lost the focus, not the field: a half-typed text waits for the return.
    if (document.activeElement === event.currentTarget) return
    invalid = null
    commit(false)
  }

  // A press elsewhere applies the text before anything else sees the press: the blur comes after it, when a gesture on the
  // notes has already taken them as they were (the edit would cancel the drag).
  let group: HTMLElement | undefined = $state()
  onMount(() => {
    const press = (event: PointerEvent) => {
      if (!draft || group?.contains(event.target as Node | null)) return
      invalid = null
      commit(false)
    }
    window.addEventListener('pointerdown', press, true)
    return () => window.removeEventListener('pointerdown', press, true)
  })
</script>

{#if inspectorShown(notes.length, draft !== null, message !== null)}
  <div class="inspector" bind:this={group} role="group" aria-label={t('pianoRoll.inspector')} data-testid="roll-inspector" bind:offsetHeight={height}>
    <span class="title">{t('pianoRoll.inspectorTitle')}</span>
    {#each NOTE_FIELDS as field (field)}
      {@const typing = draft?.field === field}
      {@const mixed = !typing && texts[field] === MIXED}
      <label title={t(`pianoRoll.inspectorHint.${field}`)}>
        <span>{label(field)}</span>
        <input
          type="text"
          class={field}
          autocomplete="off"
          spellcheck="false"
          value={typing ? draft!.text : texts[field]}
          aria-label={mixed ? t('pianoRoll.inspectorMixed', { label: label(field) }) : label(field)}
          aria-invalid={invalid === field}
          readonly={notes.length === 0 && !typing}
          tabindex={notes.length === 0 && !typing ? -1 : 0}
          data-testid="roll-inspector-{field}"
          oninput={(event) => {
            // The browser's own text undo is no entry: it would apply an old text to the notes when the field loses the focus (#1175).
            if (isHistoryInput(event) && !typing) event.currentTarget.value = texts[field]
            else onInput(field, event.currentTarget.value)
          }}
          onfocus={(event) => event.currentTarget.select()}
          onkeydown={onKeyDown}
          onblur={onBlur}
        />
      </label>
    {/each}
    {#if message}<span class="said" data-testid="roll-inspector-said">{message}</span>{/if}
  </div>
{/if}

<style>
  /* A row of the roll's board, between the notes and the velocity lane; none when no note is selected (it is not rendered). */
  .inspector {
    grid-column: 1 / -1;
    grid-row: 2;
    box-sizing: border-box;
    padding: var(--fk-space-1) var(--fk-space-3);
    border-top: 1px solid var(--fk-line);
    background: var(--fk-surface);
    font-size: 12px;
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--fk-space-1) var(--fk-space-2);
    color: var(--fk-text-muted);
  }
  .title {
    font-weight: 600;
  }
  label {
    display: flex;
    align-items: center;
    gap: var(--fk-space-1);
  }
  input {
    box-sizing: border-box;
    height: 24px;
    padding: 0 var(--fk-space-1);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-work);
    background: var(--fk-surface-2);
    color: var(--fk-text);
    font: inherit;
    font-family: var(--fk-font-mono);
    text-align: center;
  }
  /* Fixed widths: a value or a selection never wraps the row. */
  .start {
    width: 84px;
  }
  .length {
    width: 68px;
  }
  /* A drum kit's longest sound name. */
  .pitch {
    width: 88px;
  }
  .velocity {
    width: 40px;
  }
  input:read-only {
    opacity: 0.45;
  }
  input[aria-invalid='true'] {
    outline: 2px solid var(--fk-danger);
  }
  /* Out of the flow, over the notes: it must not move the grid while it shows. */
  .said {
    position: absolute;
    bottom: calc(100% + 2px);
    left: 0;
    z-index: 3;
    max-width: min(360px, 90vw);
    padding: 2px var(--fk-space-2);
    border: 1px solid var(--fk-line);
    border-radius: 4px;
    background: var(--fk-surface);
    color: var(--fk-text);
    pointer-events: none;
  }
</style>
