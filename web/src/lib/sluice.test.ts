import { describe, expect, it } from 'vitest'
import { DEVICES } from './generated/protocol'
import {
  gateHolding,
  gateState,
  levelText,
  thresholdLabelKeys,
  meterShare,
  SLUICE_LEVEL_READOUT,
  SLUICE_PEAK_READOUT,
  SLUICE_STATE_READOUT,
  sourceLevel,
  thresholdMarks,
} from './sluice'

describe('Sluice state readout (#158)', () => {
  it('decodes open, closed and their reduction', () => {
    expect(gateState(0)).toEqual({ open: true, reductionDb: 0 })
    expect(gateState(3.5)).toEqual({ open: true, reductionDb: 3.5 })
    expect(gateState(-1)).toEqual({ open: false, reductionDb: 0 })
    expect(gateState(-31)).toEqual({ open: false, reductionDb: 30 })
  })

  it('reports nothing for no report or a corrupt value', () => {
    expect(gateState(undefined)).toBeNull()
    expect(gateState(Number.NaN)).toBeNull()
    expect(gateState(Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('uses an id that is not one of the descriptor’s parameters', () => {
    const sluice = DEVICES.find((d) => d.kind === 'faulk.sluice')
    expect(sluice?.name).toBe('Sluice')
    expect(sluice?.sidechain).toBe(true)
    expect(sluice?.params.map((p) => p.id as number)).not.toContain(SLUICE_STATE_READOUT)
  })
})

describe('Sluice source level (#1104)', () => {
  it('uses an id of its own, that is not one of the descriptor’s parameters', () => {
    const sluice = DEVICES.find((d) => d.kind === 'faulk.sluice')
    expect(SLUICE_LEVEL_READOUT).not.toBe(SLUICE_STATE_READOUT)
    expect(sluice?.params.map((p) => p.id as number)).not.toContain(SLUICE_LEVEL_READOUT)
  })

  it('reads the engine’s level as it is, and nothing for no report or a corrupt value', () => {
    expect(sourceLevel(-23.4)).toBe(-23.4)
    expect(sourceLevel(undefined)).toBeNull()
    expect(sourceLevel(Number.NaN)).toBeNull()
    expect(sourceLevel(Number.NEGATIVE_INFINITY)).toBeNull()
  })

  it('draws the level on the thresholds’ scale, clamped', () => {
    expect(meterShare(-80)).toBe(0)
    expect(meterShare(-40)).toBe(0.5)
    expect(meterShare(0)).toBe(1)
    expect(meterShare(-120)).toBe(0)
    expect(meterShare(12)).toBe(1)
    expect(meterShare(Number.NaN)).toBe(0)
  })

  it('marks the closing threshold where the gate uses it: never above the opening one', () => {
    expect(thresholdMarks(-30, -36)).toEqual({ open: -30, close: -36 })
    expect(thresholdMarks(-30, -20)).toEqual({ open: -30, close: -30 })
    expect(thresholdMarks(-30, -30)).toEqual({ open: -30, close: -30 })
  })
})

describe('Sluice level and state agree (#1153)', () => {
  const marks = { open: -30, close: -36 }
  const open = { open: true, reductionDb: 0 }
  const closed = { open: false, reductionDb: 18 }

  it('gives the peak mark an id of its own, that is not one of the descriptor’s parameters', () => {
    const sluice = DEVICES.find((d) => d.kind === 'faulk.sluice')
    expect(new Set([SLUICE_STATE_READOUT, SLUICE_LEVEL_READOUT, SLUICE_PEAK_READOUT]).size).toBe(3)
    expect(sluice?.params.map((p) => p.id as number)).not.toContain(SLUICE_PEAK_READOUT)
  })

  it('says the gate holds when its trigger is still on under the closing threshold', () => {
    // Open under the closing threshold: the hold keeps it open.
    expect(gateHolding(open, -40, marks, false)).toBe(true)
    // Open at or above it, closed anywhere: no hold to say.
    expect(gateHolding(open, -36, marks, false)).toBe(false)
    expect(gateHolding(open, -14, marks, false)).toBe(false)
    expect(gateHolding(closed, -40, marks, false)).toBe(false)
    expect(gateHolding(closed, -33, marks, false)).toBe(false)
  })

  it('reads the hold of the inverted gate, whose trigger turns the sound down', () => {
    expect(gateHolding(closed, -40, marks, true)).toBe(true)
    expect(gateHolding(closed, -20, marks, true)).toBe(false)
    expect(gateHolding(open, -40, marks, true)).toBe(false)
  })

  it('writes the level rounded down, so it never reads a threshold the gate has not reached', () => {
    expect(levelText(-30.04)).toBe('−30.1')
    expect(levelText(-30)).toBe('−30.0')
    expect(levelText(-23.4)).toBe('−23.4')
    expect(levelText(-36)).toBe('−36.0')
    expect(levelText(-0.04)).toBe('−0.1')
    expect(levelText(-100)).toBe('<−100.0')
  })

  it('names the thresholds by what the gate does there, inverted too', () => {
    expect(thresholdLabelKeys(false)).toEqual({ open: 'why.thresholdOpen', close: 'why.thresholdClose' })
    expect(thresholdLabelKeys(true)).toEqual({ open: 'why.thresholdDown', close: 'why.thresholdBack' })
  })

  it('says nothing without a state or a level', () => {
    expect(gateHolding(null, -40, marks, false)).toBe(false)
    expect(gateHolding(open, null, marks, false)).toBe(false)
  })
})
