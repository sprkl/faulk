import { describe, expect, it } from 'vitest'
import { PianoGesture } from './piano-gesture'

function setup() {
  const log: string[] = []
  const gesture = new PianoGesture(
    (n) => log.push(`on ${n}`),
    (n) => log.push(`off ${n}`),
  )
  return { gesture, log }
}

describe('a gesture on the on-screen piano (#1103)', () => {
  it('holds the note from the press to the release', () => {
    const { gesture, log } = setup()
    gesture.moveTo(60)
    expect(gesture.note).toBe(60)
    expect(log).toEqual(['on 60'])
    gesture.release()
    expect(gesture.note).toBeNull()
    expect(log).toEqual(['on 60', 'off 60'])
  })

  it('ends the note once however many times it is released', () => {
    const { gesture, log } = setup()
    gesture.moveTo(60)
    gesture.release()
    gesture.release()
    expect(log).toEqual(['on 60', 'off 60'])
  })

  it('glides: three keys play one after the other, each ended before the next', () => {
    const { gesture, log } = setup()
    gesture.moveTo(60)
    gesture.moveTo(62)
    gesture.moveTo(62)
    gesture.moveTo(64)
    gesture.release()
    expect(log).toEqual(['on 60', 'off 60', 'on 62', 'off 62', 'on 64', 'off 64'])
  })

  it('ends the note when the pointer leaves the keys, and plays again when it comes back', () => {
    const { gesture, log } = setup()
    gesture.moveTo(60)
    gesture.moveTo(null)
    expect(log).toEqual(['on 60', 'off 60'])
    gesture.moveTo(60)
    gesture.release()
    expect(log).toEqual(['on 60', 'off 60', 'on 60', 'off 60'])
  })

  it('has nothing to end when nothing was pressed', () => {
    const { gesture, log } = setup()
    gesture.moveTo(null)
    gesture.release()
    expect(log).toEqual([])
  })
})
