import { describe, expect, it } from 'vitest'
import { DEVICES, PARAM_IDS } from './generated/protocol'
import {
  CHOICE_ORDER,
  choiceParams,
  choices,
  descriptorOf,
  formatValue,
  knobParams,
  labelKey,
  orderedChoices,
  positionOf,
  SHOWN_IN_MODE,
  shownParams,
  SYNTH,
  valueAt,
} from './devices'
import { messages } from './i18n/app'
import { DEFAULT_PARAMS } from './params'

describe('the order of a choice’s buttons (#1163)', () => {
  it('lists every value of each ordered choice once, and names no value its descriptor lacks', () => {
    for (const [kind, rules] of Object.entries(CHOICE_ORDER)) {
      const d = descriptorOf(kind)
      for (const [key, order] of Object.entries(rules)) {
        const p = d.params.find((q) => q.key === key)
        expect(p, `${kind}.${key}`).toBeDefined()
        expect([...order].sort()).toEqual([...p!.values].sort())
        expect(orderedChoices(d, p!).map((c) => c.key)).toEqual(order)
      }
    }
  })

  it('shows one bar after the whole note while its stored value stays the last index', () => {
    for (const [kind, key] of [
      ['faulk.filter', 'lfo_division'],
      ['faulk.ripple', 'lfo_division'],
      ['faulk.bloom', 'division'],
    ] as const) {
      const d = descriptorOf(kind)
      const p = d.params.find((q) => q.key === key)!
      const shown = orderedChoices(d, p)
      expect(shown.slice(9, 14), kind).toEqual([
        { value: 9, key: 'whole' },
        { value: 13, key: 'bar' },
        { value: 10, key: 'two_bars' },
        { value: 11, key: 'four_bars' },
        { value: 12, key: 'eight_bars' },
      ])
      expect(p.values[13]).toBe('bar')
      // Labelled in both languages.
      expect(messages.en[labelKey(d, 'bar') as keyof typeof messages.en]).toBe('1 bar')
      expect(messages.fr[labelKey(d, 'bar') as keyof typeof messages.fr]).toBe('1 mesure')
    }
  })

  it('keeps the descriptor order of every other choice', () => {
    for (const d of DEVICES) {
      for (const p of choiceParams(d)) {
        if (CHOICE_ORDER[d.kind]?.[p.key]) continue
        expect(orderedChoices(d, p)).toEqual(choices(p))
      }
    }
  })
})

describe('device panels from the descriptors', () => {
  it('builds the synth panel from its descriptor', () => {
    expect(SYNTH.name).toBe('Oscillator')
    expect(knobParams(SYNTH).map((p) => p.key)).toEqual(['attack', 'decay', 'sustain', 'release', 'gain'])
    expect(choiceParams(SYNTH).map((p) => p.key)).toEqual(['waveform'])
    expect(choices(choiceParams(SYNTH)[0])).toEqual([
      { value: 0, key: 'sine' },
      { value: 1, key: 'saw' },
      { value: 2, key: 'square' },
      { value: 3, key: 'triangle' },
    ])
  })

  it('round-trips every knob between its bounds', () => {
    for (const d of DEVICES) {
      for (const p of knobParams(d)) {
        for (const position of [0, 0.25, 0.5, 0.75, 1]) {
          // A position that falls between two steps of a stepped knob lands on the nearest step, at most half a step
          // away (#691: Scatter's 1 to 24 choices); a position on a step, and any position of a continuous knob, comes
          // back exactly.
          const steps = p.step > 0 && p.scale !== 'log' ? (position * (p.max - p.min)) / p.step : 0
          const between = Math.abs(steps - Math.round(steps)) > 1e-9
          const slack = between ? p.step / 2 / (p.max - p.min) : 0
          expect(Math.abs(positionOf(p, valueAt(p, position)) - position), p.key).toBeLessThanOrEqual(slack + 5e-7)
        }
        expect(valueAt(p, 0)).toBeCloseTo(p.min)
        expect(valueAt(p, 1)).toBeCloseTo(p.max)
        expect(positionOf(p, p.max * 10 + 10)).toBe(1)
        expect(positionOf(p, p.min - 10)).toBe(0)
      }
    }
  })

  it('maps a log parameter logarithmically', () => {
    const attack = SYNTH.params.find((p) => p.scale === 'log')!
    expect(valueAt(attack, 0.5)).toBeCloseTo(Math.sqrt(attack.min * attack.max))
  })

  it('formats values by unit', () => {
    const [attack, sustain] = [knobParams(SYNTH)[0], knobParams(SYNTH)[2]]
    expect(formatValue(attack, 0.005)).toBe('5 ms')
    // Under 10 ms, to a tenth: Ceiling's 1.5 ms look-ahead, the Compressor's 0.1 ms attack.
    expect(formatValue(attack, 0.0015)).toBe('1.5 ms')
    expect(formatValue(attack, 0.0001)).toBe('0.1 ms')
    expect(formatValue(attack, 0.0123)).toBe('12 ms')
    expect(formatValue(attack, 2.5)).toBe('2.50 s')
    expect(formatValue(sustain, 0.7)).toBe('70 %')
    const gain = knobParams(SYNTH)[4]
    expect(gain.unit).toBe('gain')
    expect(formatValue(gain, 1)).toBe('0.0 dB')
    expect(formatValue(gain, 0.8)).toBe('-1.9 dB')
    expect(formatValue(gain, 0)).toBe('−∞ dB')
    // A plain level that stops short of 1 (the echo's feedback) is a percentage too.
    const feedback = descriptorOf('faulk.echo').params.find((p) => p.key === 'feedback')!
    expect(formatValue(feedback, 0.4)).toBe('40 %')
  })

  it('places the engine defaults inside the knob ranges', () => {
    for (const p of knobParams(SYNTH)) {
      expect(p.default, p.key).toBe(DEFAULT_PARAMS[p.key])
      const at = positionOf(p, p.default)
      expect(at).toBeGreaterThan(0)
      expect(at).toBeLessThan(1)
    }
  })

  it('can set every parameter of the synth through device.set_param', () => {
    for (const p of SYNTH.params) expect(Object.keys(PARAM_IDS), p.key).toContain(p.key)
    expect(Object.keys(PARAM_IDS).length).toBe(SYNTH.params.length)
  })

  it('has a label in every language for every parameter and value of every device', () => {
    for (const d of DEVICES) {
      const keys = d.params.flatMap((p) => [p.key, ...p.values]).map((k) => labelKey(d, k))
      for (const lang of ['en', 'fr'] as const) {
        const catalogue = messages[lang] as Record<string, string>
        for (const key of keys) expect(catalogue[key]?.trim(), `${lang} ${key}`).toBeTruthy()
      }
    }
  })
})

describe('parameters shown in one mode only (#472)', () => {
  it('names only devices, parameters and values that the descriptors have', () => {
    for (const [kind, rules] of Object.entries(SHOWN_IN_MODE)) {
      const device = descriptorOf(kind)
      for (const [key, rule] of Object.entries(rules)) {
        expect(
          device.params.map((p) => p.key),
          `${kind}.${key}`,
        ).toContain(key)
        const by = device.params.find((p) => p.key === rule.by)
        expect(by, `${kind}.${key} is decided by ${rule.by}`).toBeDefined()
        for (const value of rule.values) expect(by!.values as readonly string[], `${kind}.${key}`).toContain(value)
      }
    }
  })

  it('shows the Echo delay time when free and its note value when synced, whatever the stored value of the other', () => {
    const echo = descriptorOf('faulk.echo')
    const mode = choices(echo.params.find((p) => p.key === 'mode')!)
    const keys = (value: number | undefined) => shownParams(echo, (key) => (key === 'mode' ? value : undefined)).map((p) => p.key)
    const synced = mode.find((c) => c.key === 'synced')!.value
    const free = mode.find((c) => c.key === 'free')!.value
    expect(keys(synced)).toEqual(['mode', 'division', 'feedback', 'mix', 'time_change'])
    expect(keys(free)).toEqual(['mode', 'time', 'feedback', 'mix', 'time_change'])
    // Without a stored value the descriptor's default decides (Echo starts synced).
    expect(keys(undefined)).toEqual(keys(synced))
    // A device with no rule shows everything.
    const drums = descriptorOf('faulk.drums')
    expect(shownParams(drums, () => undefined)).toEqual(drums.params)
  })

  it('shows the release time of the Compressor in manual release and its sidechain frequency with the high-pass on', () => {
    const comp = descriptorOf('faulk.compressor')
    const value = (key: string, choice: string) => choices(comp.params.find((p) => p.key === key)!).find((c) => c.key === choice)!.value
    const keys = (mode: number | undefined, hpf: number | undefined) =>
      shownParams(comp, (key) => (key === 'release_mode' ? mode : key === 'sidechain_hpf' ? hpf : undefined)).map((p) => p.key)
    const all = comp.params.map((p) => p.key)
    expect(all).toHaveLength(12)
    expect(keys(value('release_mode', 'manual'), value('sidechain_hpf', 'on'))).toEqual(all)
    expect(keys(value('release_mode', 'auto'), value('sidechain_hpf', 'on'))).toEqual(all.filter((k) => k !== 'release'))
    expect(keys(value('release_mode', 'manual'), value('sidechain_hpf', 'off'))).toEqual(all.filter((k) => k !== 'sidechain_freq'))
    // Manual release and no high-pass are the defaults: the MVP's release time stays in view.
    expect(keys(undefined, undefined)).toEqual(all.filter((k) => k !== 'sidechain_freq'))
  })

  it('shows the release time of Ceiling only in manual release', () => {
    const ceiling = descriptorOf('faulk.ceiling')
    const mode = choices(ceiling.params.find((p) => p.key === 'release_mode')!)
    const keys = (value: number | undefined) => shownParams(ceiling, (key) => (key === 'release_mode' ? value : undefined)).map((p) => p.key)
    const all = ['ceiling', 'gain', 'compensate', 'lookahead', 'release_mode', 'release', 'true_peak']
    expect(keys(mode.find((c) => c.key === 'manual')!.value)).toEqual(all)
    expect(keys(mode.find((c) => c.key === 'auto')!.value)).toEqual(all.filter((k) => k !== 'release'))
    // Auto is the default.
    expect(keys(undefined)).toEqual(all.filter((k) => k !== 'release'))
  })

  it('shows a Stack voice’s interval, velocity and chance only while the voice is on (#690)', () => {
    const stack = descriptorOf('faulk.stack')
    // By default voice 1 is on (the fifth), 2 to 6 off.
    const keys = shownParams(stack, () => undefined).map((p) => p.key)
    expect(keys).toContain('voice1_interval')
    expect(keys).not.toContain('voice2_interval')
    expect(keys).toContain('voice3')
    expect(keys).not.toContain('voice3_interval')
    expect(keys).not.toContain('voice6_chance')
    const on = shownParams(stack, (key) => (key === 'voice3' ? 1 : undefined)).map((p) => p.key)
    expect(on).toEqual(expect.arrayContaining(['voice3_interval', 'voice3_velocity', 'voice3_chance']))
    expect(stack.role).toBe('midi_effect')
    expect(stack.name).toBe('Stack')
  })

  it('shows Lattice’s rule with a scale, its root and scale with its own, its cells with the matrix (#692)', () => {
    const lattice = descriptorOf('faulk.lattice')
    const shown = (source: string) => {
      const index = (lattice.params.find((p) => p.key === 'source')!.values as readonly string[]).indexOf(source)
      return shownParams(lattice, (key) => (key === 'source' ? index : undefined)).map((p) => p.key)
    }
    // By default the project's scale: the rule and the transposition, nothing of the device's own scale or the matrix.
    expect(shownParams(lattice, () => undefined).map((p) => p.key)).toEqual(['source', 'rule', 'transpose'])
    expect(shown('project')).toEqual(['source', 'rule', 'transpose'])
    expect(shown('device')).toEqual(['source', 'rule', 'transpose', 'root', 'scale'])
    const matrix = shown('matrix')
    expect(matrix.slice(0, 2)).toEqual(['source', 'transpose'])
    expect(matrix.filter((k) => k.startsWith('map_'))).toHaveLength(12)
    expect(matrix).not.toContain('rule')
    expect(lattice.role).toBe('midi_effect')
    expect(lattice.name).toBe('Lattice')
  })
})

describe('the Filter shows the LFO settings of its mode (#686)', () => {
  it('rate and restart when free, note value when synced; everything else always', () => {
    const filter = descriptorOf('faulk.filter')
    const keys = (sync: number) => shownParams(filter, (key) => (key === 'lfo_sync' ? sync : undefined)).map((p) => p.key)
    expect(keys(0)).toContain('lfo_rate')
    expect(keys(0)).toContain('lfo_restart')
    expect(keys(0)).not.toContain('lfo_division')
    expect(keys(1)).toContain('lfo_division')
    expect(keys(1)).not.toContain('lfo_rate')
    expect(keys(1)).not.toContain('lfo_restart')
    expect(keys(1)).toHaveLength(filter.params.length - 2)
    // In the panel's order: the filter, then the LFO, then the envelope.
    const order = filter.params.map((p) => p.key)
    expect(order.indexOf('mix')).toBeLessThan(order.indexOf('lfo_shape'))
    expect(order.indexOf('lfo_restart')).toBeLessThan(order.indexOf('env_amount'))
  })
})

describe('Ripple shows the settings of its mode and of its LFO (#688)', () => {
  it('stages, centre and spread for the phaser, the delay for the flanger, the LFO as the Filter', () => {
    const ripple = descriptorOf('faulk.ripple')
    const keys = (mode: number, sync: number) => shownParams(ripple, (key) => (key === 'mode' ? mode : key === 'lfo_sync' ? sync : undefined)).map((p) => p.key)
    const phaser = keys(0, 1)
    expect(phaser).toEqual(expect.arrayContaining(['stages', 'centre', 'spread', 'lfo_division']))
    expect(phaser).not.toContain('delay')
    expect(phaser).not.toContain('lfo_rate')
    const flanger = keys(1, 0)
    expect(flanger).toEqual(expect.arrayContaining(['delay', 'lfo_rate', 'lfo_restart']))
    for (const k of ['stages', 'centre', 'spread', 'lfo_division']) expect(flanger).not.toContain(k)
    // Shared by both modes: feedback, polarity, mix and the movement.
    for (const k of ['mode', 'feedback', 'polarity', 'mix', 'lfo_shape', 'lfo_depth', 'env_amount']) {
      expect(phaser).toContain(k)
      expect(flanger).toContain(k)
    }
    expect(phaser).toHaveLength(ripple.params.length - 3)
    expect(flanger).toHaveLength(ripple.params.length - 4)
    expect(ripple.name).toBe('Ripple')
  })
})
