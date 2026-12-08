import { describe, expect, it } from 'vitest'
import {
  barStart,
  duplicatePlacements,
  movePlacements,
  moveToTrack,
  pastePlacements,
  placeFromSlot,
  placeScene,
  repeatPlacement,
  resizePlacement,
  setMarkerColor,
} from './arrangement-commands'

describe('the colour of a marker (#194)', () => {
  it('sets a colour or clears it with null, the field always present', () => {
    expect(setMarkerColor('m', '#4ac495')).toEqual({ type: 'arrangement.marker.set_color', marker: 'm', color: '#4ac495' })
    expect(setMarkerColor('m', null)).toEqual({ type: 'arrangement.marker.set_color', marker: 'm', color: null })
  })
})

describe('sending the grid to the arrangement', () => {
  it('puts a clip on the bar the play position is in', () => {
    expect(barStart(0, 3840)).toBe(0)
    expect(barStart(3839, 3840)).toBe(0)
    expect(barStart(3840, 3840)).toBe(3840)
    expect(barStart(8180, 3840)).toBe(7680)
    expect(barStart(-5, 3840)).toBe(0)
    expect(barStart(100, 0)).toBe(0)
  })

  it('builds the two commands', () => {
    expect(placeFromSlot('c', 3840, false)).toEqual({ type: 'arrangement.place_from_slot', clip: 'c', start: 3840, linked: false })
    expect(placeScene('s', 0, true)).toEqual({ type: 'arrangement.place_scene', scene: 's', start: 0, linked: true })
  })
})

describe('repeating a placement', () => {
  it('names the placement and the tick it is repeated up to', () => {
    expect(repeatPlacement('p', 245760)).toEqual({ type: 'arrangement.repeat', placement: 'p', until: 245760 })
  })
})

describe('moving to another track', () => {
  it('sends the pairs, and the shift in time only when there is one', () => {
    const moves = [{ placement: 'p', track: 't' }]
    expect(moveToTrack(moves)).toEqual({ type: 'arrangement.move_to_track', moves })
    expect(moveToTrack(moves, 0)).toEqual({ type: 'arrangement.move_to_track', moves })
    expect(moveToTrack(moves, 960)).toEqual({ type: 'arrangement.move_to_track', moves, by: 960 })
  })

  it('names what to do with a place that is taken only when it is not the default (#805)', () => {
    const moves = [{ placement: 'p', track: 't' }]
    expect(moveToTrack(moves, 0, 'replace')).toEqual({ type: 'arrangement.move_to_track', moves })
    expect(moveToTrack(moves, 0, 'skip')).toEqual({ type: 'arrangement.move_to_track', moves, if_occupied: 'skip' })
    expect(duplicatePlacements(['p'], false, 960, 'refuse')).toEqual({
      type: 'arrangement.duplicate',
      placements: ['p'],
      linked: false,
      by: 960,
      if_occupied: 'refuse',
    })
    expect(duplicatePlacements(['p'], true)).toEqual({ type: 'arrangement.duplicate', placements: ['p'], linked: true })
    // The paste carries the copy (#1157): the clips' content for an independent paste, none for a linked one.
    const placement = { clip: 'c', start: 0, span: { ticks: { length: 960, offset: 0 } } }
    const clip = { name: 'A', color: null, slot: null, content: { midi: { length: 960, looping: null, notes: [] } } }
    const board = { placements: [{ track: 't', row: 0, placement }], clips: [{ id: 'c', clip }] }
    expect(pastePlacements(board, 960, false)).toEqual({ type: 'arrangement.paste', placements: board.placements, clips: board.clips, at: 960, linked: false })
    expect(pastePlacements(board, 960, true, 't', 'refuse')).toEqual({
      type: 'arrangement.paste',
      placements: board.placements,
      at: 960,
      linked: true,
      track: 't',
      if_occupied: 'refuse',
    })
    expect(movePlacements(['p'], 960)).toEqual({ type: 'arrangement.move', placements: ['p'], by: 960 })
    expect(movePlacements(['p'], 960, 'refuse')).toEqual({ type: 'arrangement.move', placements: ['p'], by: 960, if_occupied: 'refuse' })
    expect(repeatPlacement('p', 7680, 'refuse')).toEqual({ type: 'arrangement.repeat', placement: 'p', until: 7680, if_occupied: 'refuse' })
    expect(placeFromSlot('c', 0, false, 'refuse')).toEqual({ type: 'arrangement.place_from_slot', clip: 'c', start: 0, linked: false, if_occupied: 'refuse' })
    expect(placeScene('s', 0, false, 'refuse')).toEqual({ type: 'arrangement.place_scene', scene: 's', start: 0, linked: false, if_occupied: 'refuse' })
    expect(placeScene('s', 0, false)).toEqual({ type: 'arrangement.place_scene', scene: 's', start: 0, linked: false })
    // A requested common length (#987) goes in the command; none asks for the longest clip's.
    expect(placeScene('s', 0, false, 'replace', 7680)).toEqual({ type: 'arrangement.place_scene', scene: 's', start: 0, linked: false, length: 7680 })
    expect(resizePlacement('p', 'end', 960)).toEqual({ type: 'arrangement.resize', placement: 'p', edge: 'end', to: 960 })
    expect(resizePlacement('p', 'end', 960, 'refuse')).toEqual({ type: 'arrangement.resize', placement: 'p', edge: 'end', to: 960, if_occupied: 'refuse' })
  })
})
