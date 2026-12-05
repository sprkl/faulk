import { describe, expect, it } from 'vitest'
import type { AutomationTarget, Track } from '../../../lib/generated/protocol'
import type { Lang } from '../../../lib/i18n/lang'
import { DEVICES } from '../../../lib/generated/protocol'
import { deviceText, isChoice, isDiscrete, labelKey } from '../../../lib/devices'
import { refusedValue } from './hint'
import { nextShape, shapeAt } from './keys'
import { axisOf, discreteOf, shownValue, stepsOf, valueAt, type Labels, type LanePoint } from './model'
import { translate } from '../../../lib/i18n'

const labelsIn = (lang: Lang): Labels => ({
  mixer: 'Mixer',
  mixerParam: (p) => (p === 'gain' ? 'Volume' : 'Pan'),
  param: (d, p) => deviceText(lang, labelKey(d, p.key)) ?? p.key,
  choice: (d, key) => deviceText(lang, labelKey(d, key)) ?? key,
})

const cascade = (): Pick<Track, 'devices'> =>
  ({
    devices: { C1: { role: 'midi_effect', source: { builtin: { id: 'faulk.cascade', version: 1 } }, order: 'a0', enabled: true, params: {} } },
  }) as unknown as Pick<Track, 'devices'>

const on = (param: string): AutomationTarget => ({ device: { device: 'C1', param } })
const pts = (...rows: [number, number, LanePoint['shape']?][]): LanePoint[] => rows.map(([tick, value, shape]) => ({ tick, value, shape: shape ?? 'linear' }))

describe('which parameters only hold (#984)', () => {
  it('are the engine rule: the choices, and the whole numbers over a handful of options', () => {
    // The same list as `which_parameters_are_choices_or_integers_is_the_engine_rule` (crates/commands/tests/it/automation.rs):
    // the whole numbers without names; a difference between the two rules shows here or there.
    const whole: string[] = []
    let choices = 0
    for (const d of DEVICES) {
      for (const p of d.params) {
        if (isChoice(p)) {
          choices++
          expect(isDiscrete(p), `${d.kind}.${p.key}`).toBe(true)
        } else if (isDiscrete(p)) whole.push(`${d.kind}.${p.key}`)
      }
    }
    expect(choices).toBeGreaterThan(10)
    expect(whole.sort()).toEqual(['faulk.cascade.octaves', 'faulk.cascade.repeats', 'faulk.scatter.interval'])
  })

  it('are found on a track from the lane target', () => {
    const t = cascade()
    expect(stepsOf(t, on('rate'))).toBe(true)
    expect(stepsOf(t, on('octaves'))).toBe(true)
    expect(stepsOf(t, on('gate'))).toBe(false)
    expect(stepsOf(t, on('velocity'))).toBe(false)
    expect(stepsOf(t, { mixer: { param: 'gain' } })).toBe(false)
    expect(axisOf(t, on('rate'), labelsIn('en'))?.steps).toBe(true)
    expect(axisOf(t, on('gate'), labelsIn('en'))?.steps).toBeUndefined()
  })
})

describe('a lane of a choice or whole number', () => {
  it('reads each point value until the next one, whatever the curve stored', () => {
    for (const shape of ['linear', 'ease_in', 'ease_out', 'smooth', 'step'] as const) {
      const points = pts([0, 3, shape], [3840, 4, 'linear'])
      for (const tick of [0, 960, 1920, 3839]) expect(valueAt(points, tick, on('rate'), undefined, true), `${shape} at ${tick}`).toBe(3)
      expect(valueAt(points, 3840, on('rate'), undefined, true)).toBe(4)
      expect(valueAt(points, 9000, on('rate'), undefined, true)).toBe(4)
    }
    // The same points on a continuous lane move (the contrast: this is what the lane no longer does).
    expect(valueAt(pts([0, 1], [100, 2]), 50, on('gate'))).toBe(1.5)
    // Octaves: never "1.52".
    expect(valueAt(pts([0, 1], [3000, 2]), 1500, on('octaves'), undefined, true)).toBe(1)
  })

  it('gives a new point the step, and the keyboard no other curve', () => {
    expect(shapeAt(pts([0, 1, 'linear']), 500, true)).toBe('step')
    expect(shapeAt(pts([0, 1, 'linear']), 500)).toBe('linear')
    expect(nextShape('step', 1, true)).toBe('step')
  })
})

describe('the value the panel shows for a lane of a choice or whole number', () => {
  it('is an option, even when a file brought a value off the step', () => {
    const octaves = discreteOf(cascade(), on('octaves'))
    expect(octaves).toBeDefined()
    expect(shownValue(octaves, 1.52)).toBe(2)
    expect(shownValue(octaves, 1.4)).toBe(1)
    expect(shownValue(octaves, 9)).toBe(4)
    expect(shownValue(discreteOf(cascade(), on('rate')), 3.5)).toBe(4)
    // A continuous lane is shown as it is.
    expect(discreteOf(cascade(), on('gate'))).toBeUndefined()
    expect(shownValue(undefined, 1.52)).toBe(1.52)
  })
})

describe('a choice whose labels are numbers', () => {
  const ripple = (lang: Lang) =>
    axisOf(
      {
        devices: { R1: { role: 'effect', source: { builtin: { id: 'faulk.ripple', version: 1 } }, order: 'a0', enabled: true, params: {} } },
      } as unknown as Pick<Track, 'devices'>,
      { device: { device: 'R1', param: 'stages' } },
      labelsIn(lang),
    )!

  it('reads a typed number as a label only, never as a rank', () => {
    for (const lang of ['en', 'fr'] as const) {
      const axis = ripple(lang)
      expect(axis.numbered).toBe(true)
      expect(axis.parse('4')).toEqual({ value: 0 })
      expect(axis.parse('12')).toEqual({ value: 3 })
      // 2 is a rank of the third option, and no label: refused.
      expect(axis.parse('2')).toBeNull()
      expect(axis.parse('0')).toBeNull()
      const say = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(lang, key, vars)
      const message = refusedValue(axis, say, '4', true)
      expect(message).toContain('4, 6, 8, 12')
      expect(message).not.toMatch(/\b0 (to|à) 3\b/)
    }
  })
})

describe('the value a person types on a lane of a choice', () => {
  const rate = (lang: Lang) => axisOf(cascade(), on('rate'), labelsIn(lang))!

  it('is the label shown, in the language of the interface, or its number', () => {
    const en = rate('en')
    expect(en.format(4)).toBe('1/16')
    expect(en.parse('1/16')).toEqual({ value: 4 })
    expect(en.parse(' 1/8 ')).toEqual({ value: 3 })
    expect(en.parse('4')).toEqual({ value: 4 })
    expect(en.parse('9')).toEqual({ value: 6, limit: 6 })
    expect(en.parse('1/7')).toBeNull()
    const feel = axisOf(cascade(), on('feel'), labelsIn('en'))!
    expect(feel.parse('triplet')).toEqual({ value: 2 })
    expect(feel.parse('TRIPLET')).toEqual({ value: 2 })
    const fr = axisOf(cascade(), on('feel'), labelsIn('fr'))!
    const label = fr.format(2)
    expect(label).not.toBe('triplet')
    expect(fr.parse(label)).toEqual({ value: 2 })
    expect(fr.parse(label.toUpperCase())).toEqual({ value: 2 })
    // A label of another language is not one of the options.
    expect(fr.parse('Triplet')).toEqual(label.toLowerCase() === 'triplet' ? { value: 2 } : null)
  })

  it('is refused with the values it takes, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      const say = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(lang, key, vars)
      const message = refusedValue(rate(lang), say, '1/8', true)
      for (const label of ['1/1', '1/2', '1/4', '1/8', '1/16', '1/32', '1/64']) expect(message).toContain(label)
      expect(message).toContain('0')
      expect(message).toContain('6')
      expect(refusedValue(rate(lang), say, '1/8', false)).not.toContain('+1')
      const octaves = refusedValue(axisOf(cascade(), on('octaves'), labelsIn(lang))!, say, '2', true)
      expect(octaves).toContain('1')
      expect(octaves).toContain('4')
      expect(refusedValue(axisOf(cascade(), on('gate'), labelsIn(lang))!, say, '50 %', true)).toContain('50 %')
    }
  })
})
