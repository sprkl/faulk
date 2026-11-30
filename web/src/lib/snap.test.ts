import { describe, expect, it, vi } from 'vitest'
import type { Command } from './generated/protocol'
import { isSetSnap, layoutSnapAdopter, parseSnap, setSnap, type SnapHost } from './snap'

describe('the snapping of a view (#194)', () => {
  it('reads what the view offers, and auto for anything else', () => {
    expect(parseSnap('arrangement', 'half-bar')).toBe('half-bar')
    expect(parseSnap('piano_roll', 'sixteenth-triplet')).toBe('sixteenth-triplet')
    expect(parseSnap('arrangement', 'sixteenth-triplet')).toBe('auto')
    for (const bad of [undefined, null, 'bogus', 3, {}]) expect(parseSnap('piano_roll', bad)).toBe('auto')
  })

  it('is one command, told apart from the others', () => {
    expect(setSnap('piano_roll', 'beat')).toEqual({ type: 'view.set_snap', view: 'piano_roll', snap: 'beat' })
    expect(isSetSnap(setSnap('arrangement', 'off'))).toBe(true)
    expect(isSetSnap({ type: 'history.undo' })).toBe(false)
  })
})

describe('the setting the browser kept before (#194)', () => {
  /** A page: its layout, its session, and one call of the adopter per opening or change. */
  function page(layout: Record<string, unknown>, snap: Partial<SnapHost['snap']> = {}) {
    const kept = new Map(Object.entries(layout))
    const session = { arrangement: 'auto', piano_roll: 'auto', ...snap } as SnapHost['snap']
    const state = { accept: true, project: 'p', adopt: layoutSnapAdopter() }
    const run = vi.fn((command: Command) => {
      if (state.accept && command.type === 'view.set_snap') session[command.view] = command.snap
      return state.accept
    })
    const call = () => state.adopt({ project: state.project, snap: { ...session }, recall: (id) => kept.get(id), forget: (id) => void kept.delete(id), run })
    return { kept, session, state, run, call }
  }

  it('becomes the session’s, once, and leaves the layout when a later opening finds it there', () => {
    const p = page({ 'arrangement-snap': 'bar', 'piano-roll-snap': 'eighth-triplet' })
    p.call()
    expect(p.run.mock.calls).toEqual([[setSnap('arrangement', 'bar')], [setSnap('piano_roll', 'eighth-triplet')]])
    p.call()
    expect(p.run).toHaveBeenCalledTimes(2)
    // Not lost if the session never reached the disk: the layout still has it.
    expect(p.kept.size).toBe(2)
    // The page opened again, the session read from the disk.
    p.state.adopt = layoutSnapAdopter()
    p.call()
    expect(p.run).toHaveBeenCalledTimes(2)
    expect(p.kept.size).toBe(0)
  })

  it('is adopted again when the session never reached the disk', () => {
    const p = page({ 'arrangement-snap': 'bar' })
    p.call()
    p.state.adopt = layoutSnapAdopter()
    p.session.arrangement = 'auto'
    p.call()
    expect(p.run).toHaveBeenCalledTimes(2)
    expect(p.session.arrangement).toBe('bar')
  })

  it('never comes back over a setting changed since, Auto included', () => {
    const p = page({ 'arrangement-snap': 'bar' })
    p.call()
    p.session.arrangement = 'auto'
    p.call()
    expect(p.kept.size).toBe(0)
    p.state.adopt = layoutSnapAdopter()
    p.call()
    expect(p.run).toHaveBeenCalledTimes(1)
    expect(p.session.arrangement).toBe('auto')
  })

  it('takes an Auto set on another host between two openings for none: it cannot be told from a session never written', () => {
    const p = page({ 'arrangement-snap': 'bar' })
    p.call()
    p.state.adopt = layoutSnapAdopter()
    p.session.arrangement = 'auto'
    p.call()
    expect(p.session.arrangement).toBe('bar')
    // Changed here, it is over for good.
    p.session.arrangement = 'auto'
    p.call()
    p.state.adopt = layoutSnapAdopter()
    p.call()
    expect(p.session.arrangement).toBe('auto')
  })

  it('gives way to what the session already has', () => {
    const p = page({ 'arrangement-snap': 'bar', 'piano-roll-snap': 'off' }, { arrangement: 'beat' })
    p.call()
    expect(p.run.mock.calls).toEqual([[setSnap('piano_roll', 'off')]])
    expect(p.session).toEqual({ arrangement: 'beat', piano_roll: 'off' })
    expect([...p.kept.keys()]).toEqual(['piano-roll-snap'])
  })

  it('sends nothing for auto, an unknown value or a value the view does not offer', () => {
    const p = page({ 'arrangement-snap': 'sixteenth-triplet', 'piano-roll-snap': 'auto' })
    p.call()
    expect(p.run).not.toHaveBeenCalled()
    expect(p.kept.size).toBe(0)
  })

  it('stays in the layout when the page could not set it, and is tried again', () => {
    const p = page({ 'arrangement-snap': 'bar' })
    p.state.accept = false
    p.call()
    p.call()
    expect(p.kept.get('arrangement-snap')).toBe('bar')
    p.state.accept = true
    p.call()
    expect(p.session.arrangement).toBe('bar')
  })

  it('starts over with another project', () => {
    const p = page({ 'arrangement-snap': 'bar' })
    p.call()
    p.state.project = 'q'
    p.session.arrangement = 'auto'
    p.kept.set('arrangement-snap', 'beat')
    p.call()
    expect(p.run.mock.calls.at(-1)).toEqual([setSnap('arrangement', 'beat')])
  })
})
