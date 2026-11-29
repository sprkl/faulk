import { describe, expect, it } from 'vitest'
import { UiStore } from './ui.svelte'

// #412: the one-shot request to unfold an owner's automation lanes in the arrangement.
describe('the lanes request', () => {
  it('navigates to the arrangement and is consumed once', () => {
    const ui = new UiStore('arrangement', 'devices')
    ui.showLanes('t1')
    expect(ui.view).toBe('arrangement')
    expect(ui.takeLanesRequest()).toBe('t1')
    expect(ui.takeLanesRequest()).toBeNull()
  })

  it('is replaced by a second request before it is consumed', () => {
    const ui = new UiStore('arrangement', 'devices')
    ui.showLanes('t1')
    ui.showLanes('t2')
    expect(ui.takeLanesRequest()).toBe('t2')
    expect(ui.takeLanesRequest()).toBeNull()
  })

  it('asks for the master with showMasterLanes', () => {
    const ui = new UiStore('arrangement', 'devices')
    ui.showMasterLanes()
    expect(ui.takeLanesRequest()).toBe('master')
  })
})

// #1008: the one-shot request from the grid or the timeline to show a clip's row of the Clips panel.
describe('the audio clip request', () => {
  it('shows the panel, picks the clip for the palette, and is consumed once, the last request winning', () => {
    const ui = new UiStore('arrangement', 'devices')
    ui.showAudioClip('c1')
    ui.showAudioClip('c2')
    expect(ui.panel).toBe('clips')
    expect(ui.pickedAudioClip).toBe('c2')
    expect(ui.takeAudioClipRequest()).toBe('c2')
    expect(ui.takeAudioClipRequest()).toBeNull()
    expect(ui.pickedAudioClip).toBe('c2')
  })
})

// #624: the one-shot request from the Clips panel to select and focus the placements it just made.
describe('the placed request', () => {
  it('is consumed once, and the last request wins', () => {
    const ui = new UiStore('arrangement', 'devices')
    ui.showPlaced(['p1'])
    ui.showPlaced(['p2', 'p3'])
    expect(ui.takePlacedRequest()).toEqual(['p2', 'p3'])
    expect(ui.takePlacedRequest()).toBeNull()
  })

  it('ignores an empty request', () => {
    const ui = new UiStore('arrangement', 'devices')
    ui.showPlaced([])
    expect(ui.takePlacedRequest()).toBeNull()
  })
})
