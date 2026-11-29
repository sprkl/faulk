// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEVICES } from '../generated/protocol'
import { choiceParams, type DeviceDescriptor, type ParamDescriptor } from '../devices'
import { storesContext, type Stores } from '../stores'
import { UiStore } from '../stores/ui.svelte'
import ParamControl from './ParamControl.svelte'

// The real dispatcher pulls in the wasm modules of the engine and the project, which a knob never touches.
vi.mock('../stores/dispatcher', () => ({ Dispatcher: class {} }))

/** A device knob through its descriptor: the default value comes from it, and the magnet holds it exactly. */
const device = {
  kind: 'faulk.fake_fx',
  kind_id: 99,
  version: 1,
  name: 'Fake FX',
  role: 'effect',
  memory_bytes: 0,
  midi_output: null,
  params: [],
} as unknown as DeviceDescriptor
const log = {
  id: 1,
  key: 'time',
  description: 'Time.',
  unit: 'seconds',
  min: 0.01,
  max: 2,
  default: 0.3,
  scale: 'log',
  step: 0,
  smoothing_seconds: 0,
  values: [],
} as unknown as ParamDescriptor

let host: HTMLDivElement
let app: ReturnType<typeof mount> | null
let changes: number[]
let ui: UiStore
let began: number
let ended: number

function setup(value: number) {
  ui = new UiStore('arrangement', 'devices')
  const stores = { ui, dispatcher: {} } as unknown as Stores
  app = mount(ParamControl as never, {
    target: host,
    props: { device, param: log, value, onchange: (v: number) => changes.push(v), onbegin: () => began++, onend: () => ended++ },
    context: storesContext(stores),
  })
  flushSync()
  const slider = host.querySelector('[role="slider"]') as HTMLElement
  slider.setPointerCapture = () => {}
  return slider
}

const pointer = (type: string, init: PointerEventInit) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, ...init })

beforeEach(() => {
  changes = []
  began = 0
  ended = 0
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(async () => {
  if (app) await unmount(app)
  app = null
  host.remove()
})

describe('a device knob', () => {
  it('sits on the default value exactly when a drag goes through it (a log parameter included)', () => {
    const slider = setup(0.05)
    slider.dispatchEvent(pointer('pointerdown', { clientX: 100, clientY: 100 }))
    slider.dispatchEvent(pointer('pointermove', { clientX: 104, clientY: 100 }))
    // The knob's travel is 160 px: sweep to the right and collect what it sends.
    for (let px = 0; px < 120; px++) slider.dispatchEvent(pointer('pointermove', { clientX: 104 + px, clientY: 100 }))
    slider.dispatchEvent(pointer('pointerup', {}))
    expect(changes).toContain(0.3)
    // The magnet holds it for several moves, and the sweep goes past it.
    expect(changes.filter((v) => v === 0.3).length).toBeGreaterThanOrEqual(5)
    expect(Math.max(...changes)).toBeGreaterThan(0.3)
    expect(began).toBe(1)
    expect(ended).toBe(1)
  })

  it('resets to the descriptor default as one change, and sends nothing when it is there', () => {
    const slider = setup(0.9)
    slider.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(changes).toEqual([0.3])
    void unmount(app!)
    changes = []
    const atDefault = setup(0.3)
    atDefault.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(changes).toEqual([])
    expect(began).toBe(0)
  })

  it('announces its value and shows the default in the menu', () => {
    const slider = setup(0.9)
    expect(slider.getAttribute('aria-valuetext')).toBe('900 ms')
    slider.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }))
    flushSync()
    const item = ui.contextMenu!.items[0]!
    expect(item.detail).toBe('300 ms')
    item.run()
    expect(changes).toEqual([0.3])
  })
})

describe('a device choice group', () => {
  /** Every choice parameter of every device the protocol exports, enumerated: none may rely on the tooltip alone to say what it sets (#974). */
  const all = DEVICES.flatMap((d) => choiceParams(d as DeviceDescriptor).map((p) => ({ d: d as DeviceDescriptor, p })))

  it('is enumerated from the protocol and finds the groups of the issue', () => {
    const keys = all.map(({ d, p }) => `${d.kind}.${p.key}`)
    expect(all.length).toBeGreaterThan(10)
    expect(keys).toContain('faulk.cascade.latch')
    expect(keys).toContain('faulk.sluice.invert')
  })

  for (const lang of ['en', 'fr'] as const) {
    it(`shows its parameter's name above it, the one the screen readers get (${lang})`, async () => {
      const missing: string[] = []
      for (const { d, p } of all) {
        ui = new UiStore('arrangement', 'devices')
        ui.lang = lang
        const stores = { ui, dispatcher: {} } as unknown as Stores
        const target = document.createElement('div')
        host.append(target)
        const m = mount(ParamControl as never, {
          target,
          props: { device: d, param: p, value: p.default, onchange: () => {} },
          context: storesContext(stores),
        })
        flushSync()
        const group = target.querySelector('[role="radiogroup"]')!
        const name = group.getAttribute('aria-label')
        const shown = target.querySelector('[data-testid="param-' + p.key + '"] > .label')?.textContent?.trim()
        if (!name || shown !== name || name === p.key) missing.push(`${lang} ${d.kind}.${p.key}: label "${shown}" vs aria "${name}"`)
        await unmount(m)
      }
      expect(missing).toEqual([])
    })
  }

  it('keeps its name off the screen when the owner shows it already (a Contour band switch)', async () => {
    const sluice = all.find(({ d, p }) => d.kind === 'faulk.sluice' && p.key === 'invert')!
    ui = new UiStore('arrangement', 'devices')
    const stores = { ui, dispatcher: {} } as unknown as Stores
    const m = mount(ParamControl as never, {
      target: host,
      props: { device: sluice.d, param: sluice.p, value: sluice.p.default, named: false, onchange: () => {} },
      context: storesContext(stores),
    })
    flushSync()
    expect(host.querySelector('.label')).toBeNull()
    expect(host.querySelector('[role="radiogroup"]')!.getAttribute('aria-label')).toBeTruthy()
    await unmount(m)
  })

  it('puts the automation mark on the buttons, not on the name above them', async () => {
    const cascade = all.find(({ d, p }) => d.kind === 'faulk.cascade' && p.key === 'latch')!
    ui = new UiStore('arrangement', 'devices')
    const stores = { ui, dispatcher: {} } as unknown as Stores
    const m = mount(ParamControl as never, {
      target: host,
      props: { device: cascade.d, param: cascade.p, value: cascade.p.default, automated: 'Automated', onchange: () => {} },
      context: storesContext(stores),
    })
    flushSync()
    const glyph = host.querySelector('[data-testid="automated-glyph"]')!
    expect(glyph.parentElement!.querySelector('[role="radiogroup"]')).not.toBeNull()
    expect(glyph.parentElement!.querySelector('.label')).toBeNull()
    await unmount(m)
  })
})
