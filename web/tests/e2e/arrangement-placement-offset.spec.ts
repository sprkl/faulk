import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #1212: a MIDI placement that starts inside its content and ends mid-pass says its start, counts the whole passes it plays,
// then the part left (it said one pass too many, and did not name its start). Both languages.

test.describe.configure({ timeout: 120_000 })

const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
type View = { project: { tracks: Record<string, { clips: Record<string, unknown>; placements: Record<string, { start: number }> }> } }
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView())

for (const [lang, start, passes] of [
  ['en', 'starts at beat 2 of its content', 'plays its content 2 times, then part of it again'],
  ['fr', 'commence au temps 2 du contenu', 'joue son contenu 2 fois, puis une partie de plus'],
] as const) {
  test(`a placement cut inside its content names its start and counts whole passes (${lang})`, async ({ page }) => {
    const seen = watch(page)
    await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await page.getByTestId('engine-state').getByRole('button').click()
    await engineUp(page)
    await skipWithoutDevHooks(page)
    const track = Object.keys((await view(page)).project.tracks)[0]!
    await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 0 } })
    await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.clips).length).toBe(1)
    const clip = Object.keys((await view(page)).project.tracks[track]!.clips)[0]!
    await run(page, { type: 'clip.notes.add', clip, notes: [{ start: 0, pitch: 60, length: 480, velocity: 100 }] })
    await page.getByTestId('nav-arrangement').click()
    const placement = Object.keys((await view(page)).project.tracks[track]!.placements)[0]!
    const item = page.locator(`[data-testid=arr-item][data-block="${placement}"]`)
    // Stretched to 4 bars, then its start moved one beat in: the first pass is partial (3 beats), 3 whole bars follow
    // less what the first took, and the placement ends half a bar into the next: 13 440 ticks from beat 2.
    await run(page, { type: 'arrangement.resize', placement, edge: 'end', to: 3840 * 4 })
    await run(page, { type: 'arrangement.resize', placement, edge: 'start', to: 960 })
    await run(page, { type: 'arrangement.resize', placement, edge: 'end', to: 3840 * 3 + 1920 + 960 })
    await expect(item).toHaveAccessibleName(new RegExp(`${start}, ${passes}`))
    expect(seen.errors).toEqual([])
  })
}
