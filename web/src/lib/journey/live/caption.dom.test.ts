import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bindCaption } from './caption'

let undo: () => void

function strip(): { form: HTMLElement; caption: HTMLElement; items: HTMLElement[] } {
  document.body.innerHTML = `<section>
    <ol data-fk-form="cover-x">
      <li><span class="name">Intro</span><span class="count">4 bars</span></li>
      <li><span class="name">The false ending</span><span class="count">8 bars</span></li>
      <li><span class="name">Outro</span><span class="count">2 bars</span></li>
    </ol>
    <p data-fk-caption aria-hidden="true"><span>Intro · 4 bars</span><span>The false ending · 8 bars</span><span>Outro · 2 bars</span></p>
  </section><p id="elsewhere">x</p>`
  return {
    form: document.querySelector('ol')!,
    caption: document.querySelector('[data-fk-caption]')!,
    items: [...document.querySelectorAll<HTMLElement>('li')],
  }
}

/** What the caption shows: the text of the one child marked on, or nothing. */
const shown = (caption: HTMLElement) => [...caption.querySelectorAll('[data-on]')].map((t) => t.textContent).join('|')

const pointer = (type: string, pointerType: string) => Object.assign(new Event(type), { pointerType })
/** A tap: the touch's pointerdown, then its click. */
const tap = (li: HTMLElement) => {
  li.dispatchEvent(pointer('pointerdown', 'touch'))
  li.dispatchEvent(pointer('click', 'touch'))
}
/** Focus from the keyboard (none before it), or from a click: its pointerdown comes first. */
const focus = (li: HTMLElement, from: 'keyboard' | 'mouse') => {
  if (from === 'mouse') li.dispatchEvent(pointer('pointerdown', 'mouse'))
  li.dispatchEvent(new FocusEvent('focus'))
}

describe('form caption', () => {
  let s: ReturnType<typeof strip>
  beforeEach(() => {
    s = strip()
    undo = bindCaption(s.form)
  })
  afterEach(() => undo())

  it('shows nothing at rest, and the sections can take focus', () => {
    expect(shown(s.caption)).toBe('')
    expect(s.items.every((li) => li.tabIndex === 0)).toBe(true)
  })

  it('does nothing when the texts do not match the sections', () => {
    undo()
    s.caption.lastElementChild!.remove()
    undo = bindCaption(s.form)
    expect(s.items[0].hasAttribute('tabindex')).toBe(false)
  })

  it('follows the playing section', async () => {
    s.items[1].setAttribute('aria-current', 'true')
    await Promise.resolve()
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
    s.items[1].removeAttribute('aria-current')
    s.items[2].setAttribute('aria-current', 'true')
    await Promise.resolve()
    expect(shown(s.caption)).toBe('Outro · 2 bars')
    s.items[2].removeAttribute('aria-current')
    await Promise.resolve()
    expect(shown(s.caption)).toBe('')
  })

  it('shows the hovered section over the playing one, then goes back', async () => {
    s.items[0].setAttribute('aria-current', 'true')
    await Promise.resolve()
    s.items[1].dispatchEvent(pointer('pointerenter', 'mouse'))
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
    s.items[1].dispatchEvent(pointer('pointerleave', 'mouse'))
    expect(shown(s.caption)).toBe('Intro · 4 bars')
  })

  it('shows the section the keyboard is on and lets go on blur', () => {
    focus(s.items[2], 'keyboard')
    expect(shown(s.caption)).toBe('Outro · 2 bars')
    s.items[2].dispatchEvent(new FocusEvent('blur'))
    expect(shown(s.caption)).toBe('')
  })

  it('a click that focuses a section does not make it outlast the pointer', async () => {
    s.items[0].setAttribute('aria-current', 'true')
    s.items[1].dispatchEvent(pointer('pointerenter', 'mouse'))
    focus(s.items[1], 'mouse')
    s.items[1].dispatchEvent(pointer('click', 'mouse'))
    s.items[1].dispatchEvent(pointer('pointerleave', 'mouse'))
    await Promise.resolve()
    expect(shown(s.caption)).toBe('Intro · 4 bars')
  })

  it('the keyboard after a click on the same section points it again', () => {
    focus(s.items[1], 'mouse')
    s.items[1].dispatchEvent(pointer('click', 'mouse'))
    s.items[1].dispatchEvent(new FocusEvent('blur'))
    focus(s.items[1], 'keyboard')
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
  })

  it('a touch that turned into a scroll does not taint a later keyboard focus', () => {
    s.items[1].dispatchEvent(pointer('pointerdown', 'touch'))
    s.items[1].dispatchEvent(pointer('pointercancel', 'touch'))
    focus(s.items[1], 'keyboard')
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
  })

  it('keyboard focus replaces the playing section and blur gives it back', async () => {
    s.items[0].setAttribute('aria-current', 'true')
    await Promise.resolve()
    focus(s.items[2], 'keyboard')
    expect(shown(s.caption)).toBe('Outro · 2 bars')
    s.items[2].dispatchEvent(new FocusEvent('blur'))
    expect(shown(s.caption)).toBe('Intro · 4 bars')
  })

  it('a focus that came back with the window is let go by a press elsewhere', async () => {
    s.items[0].setAttribute('aria-current', 'true')
    focus(s.items[2], 'keyboard')
    expect(shown(s.caption)).toBe('Outro · 2 bars')
    document.getElementById('elsewhere')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await Promise.resolve()
    expect(shown(s.caption)).toBe('Intro · 4 bars')
  })

  it("a pen's tap pins like a finger's", () => {
    s.items[1].dispatchEvent(pointer('pointerdown', 'pen'))
    s.items[1].dispatchEvent(pointer('pointerleave', 'pen'))
    s.items[1].dispatchEvent(pointer('click', 'pen'))
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
  })

  it('a press released elsewhere does not taint a later keyboard focus', async () => {
    s.items[1].dispatchEvent(pointer('pointerdown', 'mouse'))
    document.dispatchEvent(pointer('pointerup', 'mouse'))
    await new Promise((r) => setTimeout(r, 450))
    focus(s.items[1], 'keyboard')
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
  })

  it('the timer of an earlier press does not clear the mark of a later one', async () => {
    document.dispatchEvent(pointer('pointerup', 'touch'))
    // A second tap lands before the first one's timer, and its click comes after it would have fired.
    s.items[2].dispatchEvent(pointer('pointerdown', 'touch'))
    document.dispatchEvent(pointer('pointerdown', 'touch'))
    await new Promise((r) => setTimeout(r, 450))
    s.items[2].dispatchEvent(pointer('click', 'touch'))
    expect(shown(s.caption)).toBe('Outro · 2 bars')
  })

  it('pins a tapped section until a tap elsewhere; a touch hover does nothing', () => {
    s.items[0].dispatchEvent(pointer('pointerenter', 'touch'))
    expect(shown(s.caption)).toBe('')
    s.items[0].dispatchEvent(pointer('pointerleave', 'touch'))
    tap(s.items[1])
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
    // The touch's own pointerleave after the tap must not clear the pin.
    s.items[1].dispatchEvent(pointer('pointerleave', 'touch'))
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
    tap(s.items[2])
    expect(shown(s.caption)).toBe('Outro · 2 bars')
    document.getElementById('elsewhere')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(shown(s.caption)).toBe('')
  })

  it('a mouse click pins nothing: leaving the section lets go', () => {
    s.items[1].dispatchEvent(pointer('pointerenter', 'mouse'))
    s.items[1].dispatchEvent(pointer('pointerdown', 'mouse'))
    s.items[1].dispatchEvent(pointer('click', 'mouse'))
    s.items[1].dispatchEvent(pointer('pointerleave', 'mouse'))
    expect(shown(s.caption)).toBe('')
  })

  it('a hover that ends does not drop the keyboard focus on another section', () => {
    focus(s.items[2], 'keyboard')
    s.items[1].dispatchEvent(pointer('pointerenter', 'mouse'))
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
    s.items[1].dispatchEvent(pointer('pointerleave', 'mouse'))
    expect(shown(s.caption)).toBe('Outro · 2 bars')
  })

  it("a tap's pin goes when its section loses focus", () => {
    tap(s.items[1])
    expect(shown(s.caption)).toBe('The false ending · 8 bars')
    s.items[1].dispatchEvent(new FocusEvent('blur'))
    expect(shown(s.caption)).toBe('')
  })

  it('undoes everything', () => {
    tap(s.items[0])
    undo()
    expect(shown(s.caption)).toBe('')
    expect(s.items.some((li) => li.hasAttribute('tabindex') || li.hasAttribute('data-pointed'))).toBe(false)
    tap(s.items[1])
    expect(shown(s.caption)).toBe('')
  })
})
