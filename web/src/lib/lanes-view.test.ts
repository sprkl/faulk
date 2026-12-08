import { describe, expect, it } from 'vitest'
import { foldAllLanes, isLanesCommand, layoutLanesAdopter, ownerKey, ownerOf, replayOldLanes, reopenLanes, setLanesOpen, type LanesHost } from './lanes-view'
import type { Command } from './generated/protocol'

const KNOWN = new Set(['a', 'b', 'c', 'master'])

describe('the owners of the lanes', () => {
  it('are named by a string and come back', () => {
    expect(ownerKey('master')).toBe('master')
    expect(ownerKey({ track: 'a' })).toBe('a')
    expect(ownerOf('master')).toBe('master')
    expect(ownerOf('a')).toEqual({ track: 'a' })
    expect(setLanesOpen('master', true)).toEqual({ type: 'view.set_lanes_open', owner: 'master', open: true })
    expect(setLanesOpen('a', false)).toEqual({ type: 'view.set_lanes_open', owner: { track: 'a' }, open: false })
  })

  it('are the only commands the page runs without an engine', () => {
    for (const c of [setLanesOpen('a', true), foldAllLanes(), reopenLanes()]) expect(isLanesCommand(c)).toBe(true)
    expect(isLanesCommand({ type: 'history.undo' })).toBe(false)
  })
})

describe('replaying the lanes a layout held', () => {
  it('opens the closed owners, folds all, then opens the others', () => {
    const plan = replayOldLanes({ open: ['a', 'b', 'master'], closed: ['c', 'b'] }, KNOWN)
    expect(plan).toEqual([setLanesOpen('c', true), setLanesOpen('b', true), foldAllLanes(), setLanesOpen('a', true), setLanesOpen('master', true)])
  })

  it('skips owners the project lost, values that are not ids and a layout that holds nothing', () => {
    expect(replayOldLanes({ open: ['gone', 3, 'a', 'a'], closed: 'a' }, KNOWN)).toEqual([setLanesOpen('a', true)])
    expect(replayOldLanes({ closed: ['gone'] }, KNOWN)).toEqual([])
    expect(replayOldLanes({}, KNOWN)).toEqual([])
  })
})

describe('adopting the lanes of the layout', () => {
  function host(over: Partial<LanesHost> & { memory?: Record<string, unknown> }) {
    const ran: Command[] = []
    let memory = over.memory
    const h: LanesHost = {
      project: 'p1',
      known: KNOWN,
      held: false,
      recall: () => memory,
      replace: (next) => (memory = next),
      run: (c) => (ran.push(c), true),
      ...over,
    }
    return { h, ran, memory: () => memory }
  }

  it('replays them once, and leaves the rest of the memory', () => {
    const adopt = layoutLanesAdopter()
    const x = host({ memory: { scrollY: 40, open: ['a'], closed: [] } })
    adopt(x.h)
    expect(x.ran).toEqual([setLanesOpen('a', true)])
    expect(x.memory()).toEqual({ scrollY: 40 })
    // Called again for the same project: nothing more, even if the layout got the keys back.
    const again = host({ memory: { open: ['b'] } })
    adopt(again.h)
    expect(again.ran).toEqual([])
  })

  it('lets the session win, and still clears the layout', () => {
    const x = host({ held: true, memory: { open: ['a'], closed: ['b'], mode: 'draw' } })
    layoutLanesAdopter()(x.h)
    expect(x.ran).toEqual([])
    expect(x.memory()).toEqual({ mode: 'draw' })
  })

  it('keeps the layout when a command is refused, and tries again at the next call', () => {
    const adopt = layoutLanesAdopter()
    let accept = false
    const x = host({ memory: { open: ['a'], scrollY: 3 }, run: () => accept })
    adopt(x.h)
    expect(x.memory()).toEqual({ open: ['a'], scrollY: 3 })
    accept = true
    adopt(x.h)
    expect(x.memory()).toEqual({ scrollY: 3 })
  })

  it('does nothing for a layout without lanes, and acts again for another project', () => {
    const adopt = layoutLanesAdopter()
    const none = host({ memory: { scrollY: 1 } })
    adopt(none.h)
    expect(none.ran).toEqual([])
    const noMemory = host({ memory: undefined })
    adopt({ ...noMemory.h, project: 'p2' })
    expect(noMemory.ran).toEqual([])
    const other = host({ project: 'p3', memory: { open: ['master'] } })
    adopt(other.h)
    expect(other.ran).toEqual([setLanesOpen('master', true)])
  })
})
