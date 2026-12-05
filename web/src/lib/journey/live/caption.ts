/**
 * The form strip's caption (`Entry.svelte`): the strip's labels are truncated to the width of their
 * section, so one line under it reads out the whole name and the bar count of the section being
 * pointed at (the mouse over it, the keyboard on it, a tap on it) or else the one playing
 * (`aria-current`, set by `index.ts`), or nothing. The caption is `aria-hidden`: the list already
 * holds the names for a screen reader.
 *
 * DOM contract: `ol[data-fk-form]` whose `li` are the sections, and a `[data-fk-caption]` in the same
 * section with one child per `li`, in the same order, holding that section's text. The children are
 * stacked in one grid cell and all but the one marked `data-on` are invisible, so the caption is
 * as tall as its longest text at any width, with or without this script.
 */

/** Wires one strip to its caption; returns what undoes it. */
export function bindCaption(form: HTMLElement): () => void {
  const caption = form.parentElement?.querySelector<HTMLElement>('[data-fk-caption]')
  const items = [...form.querySelectorAll<HTMLElement>(':scope > li')]
  const texts = caption ? [...caption.children] : []
  if (!caption || items.length === 0 || texts.length !== items.length) return () => {}

  // Three ways to point, each with its own slot so that letting go of one never drops another:
  // the mouse over a section, a tap that pinned it, the keyboard on it.
  const slot: { hover?: HTMLElement; pin?: HTMLElement; focus?: HTMLElement } = {}
  const render = () => {
    const pointed = slot.hover ?? slot.pin ?? slot.focus
    const shown = pointed ?? items.find((li) => li.hasAttribute('aria-current'))
    items.forEach((li, i) => {
      texts[i].toggleAttribute('data-on', li === shown)
      li.toggleAttribute('data-pointed', li === pointed)
    })
  }
  const point = (way: keyof typeof slot, li: HTMLElement | undefined) => {
    slot[way] = li
    render()
  }

  // What the last pointerdown was: a click or a tap focuses a section too, and that focus must not
  // outlast the pointer (only the keyboard's does). Read here, not from `click` or `:focus-visible`,
  // which some browsers lack or send as another event.
  let down: { li: HTMLElement; touch: boolean } | undefined

  const off: Array<() => void> = []
  const on = (target: EventTarget, type: string, handler: (e: Event) => void) => {
    target.addEventListener(type, handler)
    off.push(() => target.removeEventListener(type, handler))
  }
  for (const li of items) {
    li.tabIndex = 0
    // A mouse (or pen) hovers; a touch has no hover, its tap is the click below.
    on(li, 'pointerenter', (e) => {
      if ((e as PointerEvent).pointerType !== 'touch') point('hover', li)
    })
    on(li, 'pointerleave', (e) => {
      if ((e as PointerEvent).pointerType !== 'touch' && slot.hover === li) point('hover', undefined)
    })
    on(li, 'pointerdown', (e) => {
      // A pen taps like a finger (and hovers like a mouse): only the mouse's click pins nothing.
      down = { li, touch: (e as PointerEvent).pointerType !== 'mouse' }
    })
    // A touch that became a scroll never clicks: its pointerdown must not taint a later keyboard focus.
    on(li, 'pointercancel', () => {
      down = undefined
    })
    on(li, 'focus', () => {
      const byPointer = down?.li === li
      if (!byPointer) point('focus', li)
      // The click still reads `down` (a tap pins); a mouse's is spent with this focus.
      if (byPointer && !down?.touch) down = undefined
    })
    on(li, 'blur', () => {
      if (slot.focus === li) point('focus', undefined)
      // The tap's pin goes with the focus it gave, unless the tap moved on to another section.
      if (slot.pin === li) point('pin', undefined)
    })
    // A tap scrolls or it clicks: only the click pins the section, so scrolling is left alone.
    // (A mouse already points by hovering: its click pins nothing, so leaving lets go.)
    on(li, 'click', () => {
      if (down?.li === li && down.touch) point('pin', li)
      down = undefined
    })
  }
  // A press released away from the section (a drag) never clicks nor focuses it: its mark is spent after the delay a click may take.
  // (A new press cancels the timer of the one before, which would clear its mark.)
  let spend: ReturnType<typeof setTimeout> | undefined
  on(document, 'pointerdown', () => clearTimeout(spend))
  on(document, 'pointerup', () => {
    clearTimeout(spend)
    spend = setTimeout(() => {
      down = undefined
    }, 400)
  })
  off.push(() => clearTimeout(spend))
  // A press anywhere else lets go of a pinned or focused section: the reader has moved on, and a focus that came
  // back with the window (no pointerdown before it) is no keyboard focus to keep.
  on(document, 'pointerdown', (e) => {
    if (e.target instanceof Node && form.contains(e.target)) return
    slot.pin = slot.focus = undefined
    render()
  })

  const watch = new MutationObserver(render)
  watch.observe(form, { attributes: true, attributeFilter: ['aria-current'], subtree: true })
  render()
  return () => {
    watch.disconnect()
    for (const f of off) f()
    for (const li of items) {
      li.removeAttribute('tabindex')
      li.removeAttribute('data-pointed')
    }
    for (const t of texts) t.removeAttribute('data-on')
  }
}
