// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import PianoStrip from './PianoStrip.svelte'

/** The on-screen piano's gestures (#1103): what a press, a drag, a key press and every way of losing them send. */
let host: HTMLDivElement
let log: string[]
let app: ReturnType<typeof mount> | null
let active: number[]

function setup(over: { low?: number; shown?: (n: number) => string | null } = {}) {
  app = mount(PianoStrip, {
    target: host,
    props: {
      low: over.low ?? 60,
      active,
      name: (n: number) => `n${n}`,
      shown: over.shown ?? (() => null),
      label: 'Piano',
      onpress: (n: number, at: number) => log.push(`on ${n}@${at}`),
      onrelease: (n: number, at: number) => log.push(`off ${n}@${at}`),
    },
  })
  flushSync()
  return host.querySelector('[data-testid="piano"]') as HTMLElement
}
const key = (note: number) => host.querySelector(`[data-note="${note}"]`) as HTMLElement
/** A pointer event; its `timeStamp` is the browser's, so a test that checks it sets it by hand. */
const pointer = (type: string, init: PointerEventInit & { timeStamp?: number } = {}) => {
  const { timeStamp, ...rest } = init
  const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, ...rest })
  if (timeStamp !== undefined) Object.defineProperty(event, 'timeStamp', { value: timeStamp })
  return event
}
/** The key under the pointer, as `elementFromPoint` answers (jsdom has no layout). */
function under(note: number | null) {
  ;(document as unknown as { elementFromPoint: () => Element | null }).elementFromPoint = () => (note === null ? document.body : key(note))
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  log = []
  active = []
  app = null
  Element.prototype.setPointerCapture = () => {}
})
afterEach(() => {
  if (app) void unmount(app)
  host.remove()
})

describe('the keys', () => {
  it('are buttons that say their note, in pitch order, with one Tab stop', () => {
    setup()
    const keys = [...host.querySelectorAll('button')]
    expect(keys).toHaveLength(25)
    expect(keys.map((k) => k.getAttribute('aria-label'))).toContain('n61')
    expect(host.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Piano')
    expect(keys.filter((k) => k.tabIndex === 0)).toHaveLength(1)
    expect(key(60).tabIndex).toBe(0)
  })

  it('write the text they are given, and light up the notes that play, whoever plays them', () => {
    active = [60, 61]
    setup({ shown: (n) => (n === 60 ? 'Kick' : null) })
    expect(key(60).textContent).toContain('Kick')
    expect(key(62).textContent?.trim()).toBe('')
    expect(key(60).getAttribute('aria-pressed')).toBe('true')
    expect(key(60).dataset.on).toBe('true')
    expect(key(61).dataset.on).toBe('true')
    expect(key(62).dataset.on).toBe('false')
  })
})

describe('a pointer', () => {
  it('holds the note from the press to the release, even a release outside the keys', () => {
    setup()
    key(60).dispatchEvent(pointer('pointerdown', { timeStamp: 5 }))
    expect(log).toEqual(['on 60@5'])
    // The pointer is captured: the release comes on the strip, wherever the pointer is.
    host.querySelector('[data-testid="piano"]')!.dispatchEvent(pointer('pointerup', { timeStamp: 9 }))
    expect(log).toEqual(['on 60@5', 'off 60@9'])
  })

  it('glides over three keys, each note ended before the next, and ends the last at the release', () => {
    const piano = setup()
    key(60).dispatchEvent(pointer('pointerdown'))
    under(62)
    piano.dispatchEvent(pointer('pointermove'))
    under(64)
    piano.dispatchEvent(pointer('pointermove'))
    piano.dispatchEvent(pointer('pointermove'))
    piano.dispatchEvent(pointer('pointerup'))
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 60', 'off 60', 'on 62', 'off 62', 'on 64', 'off 64'])
  })

  it('ends the note when the pointer leaves the keys, and the press can start again after', () => {
    const piano = setup()
    key(60).dispatchEvent(pointer('pointerdown'))
    under(null)
    piano.dispatchEvent(pointer('pointermove'))
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 60', 'off 60'])
    piano.dispatchEvent(pointer('pointerup'))
    key(61).dispatchEvent(pointer('pointerdown'))
    piano.dispatchEvent(pointer('pointerup'))
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 60', 'off 60', 'on 61', 'off 61'])
  })

  it('is ended by a cancel, by the loss of the capture, by the window losing the focus and by a hidden tab', () => {
    const piano = setup()
    const ends: (() => void)[] = [
      () => piano.dispatchEvent(pointer('pointercancel')),
      () => piano.dispatchEvent(pointer('lostpointercapture')),
      () => window.dispatchEvent(new Event('blur')),
      () => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
        Object.defineProperty(document, 'hidden', { configurable: true, value: false })
      },
    ]
    for (const end of ends) {
      log.length = 0
      key(60).dispatchEvent(pointer('pointerdown'))
      end()
      expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 60', 'off 60'])
    }
  })

  it('ends the note on a release anywhere in the window, when the strip never gets it (capture refused)', () => {
    setup()
    key(60).dispatchEvent(pointer('pointerdown'))
    document.body.dispatchEvent(pointer('pointerup', { timeStamp: 7 }))
    expect(log).toEqual([expect.stringMatching(/^on 60@/), 'off 60@7'])
  })

  it('ends the note when the strip goes away while the button is down', () => {
    setup()
    key(64).dispatchEvent(pointer('pointerdown'))
    void unmount(app!)
    app = null
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 64', 'off 64'])
  })

  it('ignores another button and a second pointer, and sends one off for each on', () => {
    const piano = setup()
    key(60).dispatchEvent(pointer('pointerdown', { button: 2 }))
    expect(log).toEqual([])
    key(60).dispatchEvent(pointer('pointerdown', { pointerId: 1 }))
    key(62).dispatchEvent(pointer('pointerdown', { pointerId: 2 }))
    piano.dispatchEvent(pointer('pointerup', { pointerId: 2 }))
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 60'])
    piano.dispatchEvent(pointer('pointerup', { pointerId: 1 }))
    window.dispatchEvent(new Event('blur'))
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 60', 'off 60'])
  })
})

describe('the keyboard on a focused key', () => {
  const press = (target: Element, type: 'keydown' | 'keyup', code: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, code, ...init })
    target.dispatchEvent(event)
    return event
  }

  it('plays with Space and Enter for as long as they are held, and takes the key from the page', () => {
    setup()
    const event = press(key(62), 'keydown', 'Space')
    expect(event.defaultPrevented).toBe(true)
    press(key(62), 'keydown', 'Space', { repeat: true })
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 62'])
    press(key(62), 'keyup', 'Space')
    press(key(62), 'keydown', 'Enter')
    press(key(62), 'keyup', 'Enter')
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 62', 'off 62', 'on 62', 'off 62'])
  })

  it('keeps Space for the key: the event goes no further than the strip, so the transport on the page does not toggle', () => {
    setup()
    let reached = false
    document.body.addEventListener('keydown', () => (reached = true), { once: true })
    press(key(62), 'keydown', 'Space')
    expect(reached).toBe(false)
    press(key(62), 'keyup', 'Space')
  })

  it('ends the note when the focus leaves the key', () => {
    setup()
    press(key(62), 'keydown', 'Space')
    key(62).dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(log.map((l) => l.replace(/@.*/, ''))).toEqual(['on 62', 'off 62'])
  })

  it('moves between the keys with the arrows, Home and End, keeping a single Tab stop', () => {
    setup()
    key(60).focus()
    press(key(60), 'keydown', 'ArrowRight')
    expect(document.activeElement).toBe(key(61))
    flushSync()
    expect(key(61).tabIndex).toBe(0)
    expect(key(60).tabIndex).toBe(-1)
    press(key(61), 'keydown', 'End')
    expect(document.activeElement).toBe(key(84))
    press(key(84), 'keydown', 'ArrowRight')
    expect(document.activeElement).toBe(key(84))
    press(key(84), 'keydown', 'Home')
    expect(document.activeElement).toBe(key(60))
    expect(log).toEqual([])
  })

  it('leaves a chord to the page', () => {
    setup()
    expect(press(key(60), 'keydown', 'Space', { ctrlKey: true }).defaultPrevented).toBe(false)
    expect(log).toEqual([])
  })
})
