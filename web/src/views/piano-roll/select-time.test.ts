import { describe, expect, it } from 'vitest'
import type { Note } from '../../lib/generated/protocol'
import { noteKey } from './roll'
import { cameBack, selectBars, startingAt, startingInBars, type BarPick } from './select-time'

// #1098: selecting notes by time in the piano roll.

const BAR = 1920
const note = (start: number, pitch = 60, length = 240): Note => ({ start, pitch, length, velocity: 100 })
const keysOf = (list: Note[]) => new Set(list.map(noteKey))

// Bar 0: four sixteenths and a long note that rings into bar 1. Bar 1: a chord of three and one more. Bar 3: one note.
const long = note(1800, 55, 600)
const notes = [note(0), note(240), note(480), note(720), long, note(BAR, 60), note(BAR, 64), note(BAR, 67), note(BAR + 480, 62), note(3 * BAR + 10, 70)]

describe('the notes that start in a bar', () => {
  it('counts a note by where it starts, not by where it rings', () => {
    expect(startingInBars(notes, BAR, { first: 0, last: 0 })).toHaveLength(5)
    expect(startingInBars(notes, BAR, { first: 1, last: 1 })).toHaveLength(4)
    expect(startingInBars(notes, BAR, { first: 1, last: 1 })).not.toContain(long)
  })

  it('takes the first tick of the bar and leaves the first tick of the next', () => {
    expect(startingInBars([note(BAR)], BAR, { first: 0, last: 0 })).toEqual([])
    expect(startingInBars([note(BAR)], BAR, { first: 1, last: 1 })).toHaveLength(1)
  })

  it('is empty for a bar without notes', () => {
    expect(startingInBars(notes, BAR, { first: 2, last: 2 })).toEqual([])
  })
})

describe('the chord at an instant', () => {
  it('is every note that starts there, whatever its pitch or length', () => {
    expect(startingAt(notes, BAR).map((n) => n.pitch)).toEqual([60, 64, 67])
    expect(startingAt([note(BAR, 60, 10), note(BAR, 72, 999)], BAR)).toHaveLength(2)
  })

  it('leaves out a note that only rings through it, and is empty where nothing starts', () => {
    expect(startingAt([note(0, 60, 4000)], BAR)).toEqual([])
    expect(startingAt(notes, 1)).toEqual([])
  })
})

describe('the bar of a tick, pressed again', () => {
  const first = selectBars(notes, BAR, 4, 480, new Set(), null)

  it('selects the bar the tick is in', () => {
    expect(first.keys).toHaveLength(5)
    expect(first.pick.span).toEqual({ first: 0, last: 0 })
    expect(selectBars(notes, BAR, 4, BAR + 5, new Set(), null).keys).toHaveLength(4)
  })

  it('adds the next bar each time while the selection is what it left', () => {
    const second = selectBars(notes, BAR, 4, 480, new Set(first.keys), first.pick)
    expect(second.pick.span).toEqual({ first: 0, last: 1 })
    expect(second.keys).toHaveLength(9)
    const third = selectBars(notes, BAR, 4, 480, new Set(second.keys), second.pick)
    expect(third.pick.span).toEqual({ first: 0, last: 2 })
    // The empty bar added nothing, but the next press goes on.
    expect(third.keys).toHaveLength(9)
    expect(selectBars(notes, BAR, 4, 480, new Set(third.keys), third.pick).keys).toHaveLength(10)
  })

  it('starts again when the selection changed by hand in between', () => {
    const edited = selectBars(notes, BAR, 4, 480, new Set([noteKey(notes[0]!)]), first.pick)
    expect(edited.pick.span).toEqual({ first: 0, last: 0 })
  })

  it('starts again from where the focus is when it left the bars selected', () => {
    const second = selectBars(notes, BAR, 4, 480, new Set(first.keys), first.pick)
    const away = selectBars(notes, BAR, 4, 3 * BAR, new Set(second.keys), second.pick)
    expect(away.pick.span).toEqual({ first: 3, last: 3 })
    expect(away.keys).toHaveLength(1)
  })

  it('stops at the clip end: no bar past the last one', () => {
    let pick: BarPick | null = null
    let keys = new Set<string>()
    for (let i = 0; i < 9; i++) {
      const next = selectBars(notes, BAR, 4, 0, keys, pick)
      pick = next.pick
      keys = new Set(next.keys)
    }
    expect(pick!.span).toEqual({ first: 0, last: 3 })
    expect(keys.size).toBe(notes.length)
  })

  it('keeps a tick past the clip in its last bar, and works on a clip of one bar', () => {
    expect(selectBars(notes, BAR, 4, 99 * BAR, new Set(), null).pick.span).toEqual({ first: 3, last: 3 })
    expect(selectBars([note(0)], BAR, 1, 5, new Set(), null).keys).toHaveLength(1)
  })

  it('works in another meter and on a clip without notes', () => {
    const bar = 1440
    expect(selectBars([note(bar + 1)], bar, 2, bar, new Set(), null).keys).toHaveLength(1)
    expect(selectBars([], BAR, 1, 0, new Set(), null).keys).toEqual([])
    expect(keysOf([note(1)]).size).toBe(1)
  })
})

describe('the notes an undo brought back', () => {
  it('are the ones the step restored: the old place of a moved note, a deleted note', () => {
    expect(cameBack([note(0), note(240, 62)], [note(0), note(240, 60)])).toEqual([note(240, 60)])
    expect(cameBack([note(0)], [note(0), note(480)])).toEqual([note(480)])
  })

  it('are none when the step only took notes away or changed nothing', () => {
    expect(cameBack([note(0), note(240)], [note(0)])).toEqual([])
    expect(cameBack([note(0)], [note(0)])).toEqual([])
  })
})
