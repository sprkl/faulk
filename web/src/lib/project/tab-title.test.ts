import { describe, expect, it } from 'vitest'
import { tabTitle } from './tab-title'

describe('the tab title', () => {
  it('is the brand alone while no project is open', () => {
    expect(tabTitle(null, false)).toBe('Faulk')
    expect(tabTitle('  ', true)).toBe('Faulk')
  })
  it('names the project, and marks it only while changes remain', () => {
    expect(tabTitle('Song', false)).toBe('Song — Faulk')
    expect(tabTitle('Song', true)).toBe('● Song — Faulk')
  })
})
