<script lang="ts">
  /**
   * Two octaves of piano from `low`, lighting the notes that play, and playable (#1103): a press, or Space and Enter on a focused
   * key, holds its note as long as it lasts; dragging over the keys glides from one to the next. The strip sends the notes
   * through `onpress` and `onrelease` (the page runs the `live.*` commands) and ends the held note at any end of the gesture:
   * release outside a key, cancel, loss of focus or of the window, removal of the strip.
   */
  import { onDestroy } from 'svelte'
  import { PianoGesture } from '../piano-gesture'

  let {
    low,
    active,
    name,
    shown,
    label,
    onpress,
    onrelease,
  }: {
    low: number
    active: number[]
    /** The accessible name of a key (its note, and the sound it plays on a drum kit). */
    name: (note: number) => string
    /** The text written on a key, or null: a drum sound's name, a C's note name. */
    shown: (note: number) => string | null
    /** The name of the whole strip, for assistive technology. */
    label: string
    onpress: (note: number, timeStamp: number) => void
    onrelease: (note: number, timeStamp: number) => void
  } = $props()

  const BLACK = new Set([1, 3, 6, 8, 10])
  const KEYS = 25
  const notes = $derived(Array.from({ length: KEYS }, (_, i) => low + i).filter((n) => n <= 127))
  const whites = $derived(notes.filter((n) => !BLACK.has(n % 12)))
  const blacks = $derived(notes.filter((n) => BLACK.has(n % 12)).map((note) => ({ note, after: whites.filter((w) => w < note).length })))

  let root: HTMLDivElement | undefined = $state()
  /** The key the Tab key lands on: one stop for the whole strip, the arrows move inside it. */
  let tabNote = $state<number | null>(null)
  const stop = $derived(tabNote !== null && notes.includes(tabNote) ? tabNote : (notes[0] ?? 0))

  // The time of the event that started or ended the gesture, so a take places the note where it was played (#499).
  let stamp = 0
  const pointer = new PianoGesture(
    (note) => onpress(note, stamp),
    (note) => onrelease(note, stamp),
  )
  const keyboard = new PianoGesture(
    (note) => onpress(note, stamp),
    (note) => onrelease(note, stamp),
  )
  let pointerId: number | null = null

  const noteOf = (target: EventTarget | null): number | null => {
    const key = (target as Element | null)?.closest?.('[data-note]')
    const value = key ? Number(key.getAttribute('data-note')) : NaN
    return Number.isInteger(value) ? value : null
  }

  function releaseAll(timeStamp = stamp) {
    stamp = timeStamp
    pointer.release()
    keyboard.release()
    pointerId = null
  }

  function down(event: PointerEvent) {
    if (event.button !== 0 || pointerId !== null) return
    const note = noteOf(event.target)
    if (note === null) return
    pointerId = event.pointerId
    try {
      root?.setPointerCapture(event.pointerId)
    } catch {
      // A pointer that is already gone (a synthetic event): the window's own release below still ends the note.
    }
    stamp = event.timeStamp
    pointer.moveTo(note)
    tabNote = note
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== pointerId) return
    stamp = event.timeStamp
    const under = root?.getRootNode() as Document | ShadowRoot | undefined
    pointer.moveTo(noteOf(under?.elementFromPoint?.(event.clientX, event.clientY) ?? event.target))
  }
  function up(event: PointerEvent) {
    if (event.pointerId !== pointerId) return
    releaseAll(event.timeStamp)
  }

  function keyDown(event: KeyboardEvent) {
    const note = noteOf(event.target)
    if (note === null || event.ctrlKey || event.metaKey || event.altKey) return
    const at = notes.indexOf(note)
    let next: number
    switch (event.code) {
      case 'Space':
      case 'Enter':
        // The key is a push button: Space and Enter hold its note until they are released, and they scroll nothing.
        event.preventDefault()
        // A key the mouse focused leaves Space to the transport on the page: here it plays the key, and only that.
        event.stopPropagation()
        if (event.repeat) return
        stamp = event.timeStamp
        keyboard.moveTo(note)
        return
      case 'ArrowRight':
      case 'ArrowUp':
        next = Math.min(notes.length - 1, at + 1)
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        next = Math.max(0, at - 1)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = notes.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    // Moving to another key ends the note the previous one held.
    stamp = event.timeStamp
    keyboard.release()
    tabNote = notes[next]!
    root?.querySelector<HTMLElement>(`[data-note="${notes[next]}"]`)?.focus()
  }
  function keyUp(event: KeyboardEvent) {
    if (event.code !== 'Space' && event.code !== 'Enter') return
    stamp = event.timeStamp
    keyboard.release()
  }

  onDestroy(() => releaseAll())
</script>

<!-- A press that ends outside the page or the window, a tab that hides, a window that loses the focus: none leaves a note down. -->
<svelte:window onblur={() => releaseAll()} onpointerup={up} onpointercancel={up} />
<svelte:document onvisibilitychange={() => document.hidden && releaseAll()} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="piano"
  role="group"
  aria-label={label}
  data-testid="piano"
  bind:this={root}
  onpointerdown={down}
  onpointermove={move}
  onpointercancel={up}
  onlostpointercapture={up}
  onkeydown={keyDown}
  onkeyup={keyUp}
  onfocusout={() => keyboard.release()}
>
  {#each whites as note (note)}
    <button
      type="button"
      class="white"
      class:on={active.includes(note)}
      class:named={shown(note) !== null}
      data-note={note}
      data-testid={`piano-key-${note}`}
      data-on={active.includes(note)}
      aria-label={name(note)}
      title={name(note)}
      aria-pressed={active.includes(note)}
      tabindex={note === stop ? 0 : -1}
    >
      {#if shown(note) !== null}<span class="text">{shown(note)}</span>{/if}
    </button>
  {/each}
  {#each blacks as { note, after } (note)}
    <button
      type="button"
      class="black"
      class:on={active.includes(note)}
      data-note={note}
      data-testid={`piano-key-${note}`}
      data-on={active.includes(note)}
      aria-label={name(note)}
      title={name(note)}
      aria-pressed={active.includes(note)}
      tabindex={note === stop ? 0 : -1}
      style:left={`${((after / whites.length) * 100).toFixed(4)}%`}
      style:width={`${((0.6 / whites.length) * 100).toFixed(4)}%`}
    >
      {#if shown(note) !== null}<span class="text">{shown(note)}</span>{/if}
    </button>
  {/each}
</div>

<style>
  .piano {
    position: relative;
    display: flex;
    height: 112px;
    /* A drag on a touch screen glides over the keys instead of scrolling the page. */
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  button {
    margin: 0;
    padding: 0;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    overflow: hidden;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .text {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    max-height: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: var(--fk-space-1) 0;
    pointer-events: none;
  }
  .white {
    position: relative;
    flex: 1;
    min-width: 0;
    background: var(--fk-key-white);
    color: var(--fk-key-white-ink);
    border: 1px solid var(--fk-key-edge);
    border-radius: 0 0 var(--fk-radius-work) var(--fk-radius-work);
  }
  .white + .white {
    margin-left: -1px;
  }
  .black {
    position: absolute;
    top: 0;
    height: 66%;
    transform: translateX(-50%);
    background: var(--fk-key-black);
    color: var(--fk-key-black-ink);
    border: 1px solid var(--fk-key-edge);
    border-radius: 0 0 var(--fk-radius-work) var(--fk-radius-work);
    z-index: 1;
  }
  .white.on {
    background: var(--fk-key-lit);
    color: var(--fk-key-lit-ink);
  }
  .black.on {
    background: var(--fk-key-lit-black);
    color: var(--fk-key-lit-black-ink);
  }
  button:focus-visible {
    outline: 2px solid var(--fk-accent-fg);
    outline-offset: 1px;
    z-index: 2;
  }
</style>
