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
    <p data-fk-caption aria-hidden="true"></p>
  </section><p id="elsewhere">x</p>`
  return {
    form: document.querySelector('ol')!,
    caption: document.querySelector('[data-fk-caption]')!,
    items: [...document.querySelectorAll<HTMLElement>('li')],
  }
}

const pointer = (type: string, pointerType: string) => Object.assign(new Event(type), { pointerType })
/** A tap: the touch's pointerdown, then its click. */
const tap = (li: HTMLElement) => {
  li.dispatchEvent(pointer('pointerdown', 'touch'))
  li.dispatchEvent(pointer('click', 'touch'))
}
/** Focus as the browser gives it: `:focus-visible` matches for the keyboard, not after a click or a tap. */
const focus = (li: HTMLElement, visible: boolean) => {
  li.matches = ((selector: string) => selector === ':focus-visible' && visible) as typeof li.matches
  li.dispatchEvent(new FocusEvent('focus'))
}

describe('form caption', () => {
  let s: ReturnType<typeof strip>
  beforeEach(() => {
    s = strip()
    undo = bindCaption(s.form)
  })
  afterEach(() => undo())

  it('is shown, empty, and the sections can take focus', () => {
    expect(s.caption.textContent).toBe('')
    expect(s.items.every((li) => li.tabIndex === 0)).toBe(true)
  })

  it('follows the playing section', async () => {
    s.items[1].setAttribute('aria-current', 'true')
    await Promise.resolve()
    expect(s.caption.textContent).toBe('The false ending · 8 bars')
    s.items[1].removeAttribute('aria-current')
    s.items[2].setAttribute('aria-current', 'true')
    await Promise.resolve()
    expect(s.caption.textContent).toBe('Outro · 2 bars')
    s.items[2].removeAttribute('aria-current')
    await Promise.resolve()
    expect(s.caption.textContent).toBe('')
  })

  it('shows the hovered section over the playing one, then goes back', async () => {
    s.items[0].setAttribute('aria-current', 'true')
    await Promise.resolve()
    s.items[1].dispatchEvent(pointer('pointerenter', 'mouse'))
    expect(s.caption.textContent).toBe('The false ending · 8 bars')
    s.items[1].dispatchEvent(pointer('pointerleave', 'mouse'))
    expect(s.caption.textContent).toBe('Intro · 4 bars')
  })

  it('shows the focused section and lets go on blur', () => {
    focus(s.items[2], true)
    expect(s.caption.textContent).toBe('Outro · 2 bars')
    s.items[2].dispatchEvent(new FocusEvent('blur'))
    expect(s.caption.textContent).toBe('')
  })

  it('a click or a tap that focuses a section does not make it outlast the pointer', () => {
    s.items[0].setAttribute('aria-current', 'true')
    s.items[1].dispatchEvent(pointer('pointerenter', 'mouse'))
    s.items[1].dispatchEvent(pointer('pointerdown', 'mouse'))
    focus(s.items[1], false)
    s.items[1].dispatchEvent(pointer('click', 'mouse'))
    s.items[1].dispatchEvent(pointer('pointerleave', 'mouse'))
    return Promise.resolve().then(() => expect(s.caption.textContent).toBe('Intro · 4 bars'))
  })

  it('pins a tapped section until a tap elsewhere; a touch hover does nothing', () => {
    s.items[0].dispatchEvent(pointer('pointerenter', 'touch'))
    expect(s.caption.textContent).toBe('')
    s.items[0].dispatchEvent(pointer('pointerleave', 'touch'))
    tap(s.items[1])
    expect(s.caption.textContent).toBe('The false ending · 8 bars')
    // The touch's own pointerleave after the tap must not clear the pin.
    s.items[1].dispatchEvent(pointer('pointerleave', 'touch'))
    expect(s.caption.textContent).toBe('The false ending · 8 bars')
    tap(s.items[2])
    expect(s.caption.textContent).toBe('Outro · 2 bars')
    document.getElementById('elsewhere')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(s.caption.textContent).toBe('')
  })

  it('a mouse click pins nothing: leaving the section lets go', () => {
    s.items[1].dispatchEvent(pointer('pointerenter', 'mouse'))
    s.items[1].dispatchEvent(pointer('click', 'mouse'))
    s.items[1].dispatchEvent(pointer('pointerleave', 'mouse'))
    expect(s.caption.textContent).toBe('')
  })

  it('a hover that ends does not drop the keyboard focus on another section', () => {
    focus(s.items[2], true)
    s.items[1].dispatchEvent(pointer('pointerenter', 'mouse'))
    expect(s.caption.textContent).toBe('The false ending · 8 bars')
    s.items[1].dispatchEvent(pointer('pointerleave', 'mouse'))
    expect(s.caption.textContent).toBe('Outro · 2 bars')
  })

  it("a tap's pin goes when its section loses focus", () => {
    tap(s.items[1])
    expect(s.caption.textContent).toBe('The false ending · 8 bars')
    s.items[1].dispatchEvent(new FocusEvent('blur'))
    expect(s.caption.textContent).toBe('')
  })

  it('undoes everything', () => {
    tap(s.items[0])
    undo()
    expect(s.caption.textContent).toBe('')
    expect(s.items.some((li) => li.hasAttribute('tabindex') || li.hasAttribute('data-pointed'))).toBe(false)
    tap(s.items[1])
    expect(s.caption.textContent).toBe('')
  })
})
