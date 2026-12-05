/**
 * The form strip's caption (`Entry.svelte`): the strip's labels are truncated to the width of their
 * section, so one line under it reads out the whole name and the bar count of the section being
 * pointed at (the mouse over it, the keyboard on it, a tap on it) or else the one playing
 * (`aria-current`, set by `index.ts`), or nothing. The caption is `aria-hidden`: the list already
 * holds the names for a screen reader. Without the script it stays `hidden` and the strip is as it was.
 *
 * DOM contract: `ol[data-fk-form]` whose `li` hold a `.name` and a `.count`, and a
 * `[data-fk-caption]` in the same section.
 */

/** The text of one section: its name and its length, as the strip's two labels read them. */
export function sectionCaption(li: Element): string {
  const name = li.querySelector('.name')?.textContent?.trim() ?? ''
  const count = li.querySelector('.count')?.textContent?.trim() ?? ''
  return [name, count].filter(Boolean).join(' · ')
}

/** Wires one strip to its caption; returns what undoes it. */
export function bindCaption(form: HTMLElement): () => void {
  const caption = form.parentElement?.querySelector<HTMLElement>('[data-fk-caption]')
  const items = [...form.querySelectorAll<HTMLElement>(':scope > li')]
  if (!caption || items.length === 0) return () => {}

  // Three ways to point, each with its own slot so that letting go of one never drops another:
  // the mouse over a section, a tap that pinned it, the keyboard on it.
  const slot: { hover?: HTMLElement; pin?: HTMLElement; focus?: HTMLElement } = {}
  const render = () => {
    const pointed = slot.hover ?? slot.pin ?? slot.focus
    const shown = pointed ?? items.find((li) => li.hasAttribute('aria-current'))
    caption.textContent = shown ? sectionCaption(shown) : ''
    for (const li of items) li.toggleAttribute('data-pointed', li === pointed)
  }
  const point = (way: keyof typeof slot, li: HTMLElement | undefined) => {
    slot[way] = li
    render()
  }

  let touched = false
  const keyboardFocus = (li: HTMLElement) => {
    try {
      return li.matches(':focus-visible')
    } catch {
      return true // No `:focus-visible` to ask: take every focus for the keyboard's.
    }
  }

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
    // Only the keyboard's focus points: a click or a tap focuses the section too, and that must not outlast the pointer.
    on(li, 'focus', () => {
      if (keyboardFocus(li)) point('focus', li)
    })
    on(li, 'blur', () => {
      if (slot.focus === li) point('focus', undefined)
      // The tap's pin goes with the focus it gave, unless the tap moved on to another section.
      if (slot.pin === li) point('pin', undefined)
    })
    // A tap scrolls or it clicks: only the click pins the section, so scrolling is left alone.
    // (A mouse already points by hovering: its click pins nothing, so leaving lets go.)
    // The kind of pointer is read at its pointerdown: some browsers' `click` is a plain MouseEvent.
    on(li, 'pointerdown', (e) => {
      touched = (e as PointerEvent).pointerType === 'touch'
    })
    on(li, 'click', () => {
      if (touched) point('pin', li)
    })
  }
  // A tap anywhere else lets go of a pinned section.
  on(document, 'pointerdown', (e) => {
    if (slot.pin && !(e.target instanceof Node && form.contains(e.target))) point('pin', undefined)
  })

  const watch = new MutationObserver(render)
  watch.observe(form, { attributes: true, attributeFilter: ['aria-current'], subtree: true })
  caption.hidden = false
  render()
  return () => {
    watch.disconnect()
    for (const f of off) f()
    for (const li of items) {
      li.removeAttribute('tabindex')
      li.removeAttribute('data-pointed')
    }
    caption.hidden = true
    caption.textContent = ''
  }
}
