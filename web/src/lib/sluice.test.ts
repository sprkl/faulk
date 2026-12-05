import { describe, expect, it } from 'vitest'
import { DEVICES } from './generated/protocol'
import { gateState, meterShare, SLUICE_LEVEL_READOUT, SLUICE_STATE_READOUT, sourceLevel, thresholdMarks } from './sluice'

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
