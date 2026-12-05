import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #1100: a new track is named after its instrument ("Drums", "Drums 2"), an audio track "Audio n", a new clip
// "<track> n", and the clips of a duplicated track follow the copy. The names are written in the project (the command does
// it), and are the same in English and in French (device names are never translated).

test.describe.configure({ timeout: 120_000 })

const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
type View = { project: { tracks: Record<string, { name: string; clips: Record<string, { name: string }> }> } }
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView())
const names = async (page: Page) => Object.values((await view(page)).project.tracks).map((t) => t.name)

for (const lang of ['en', 'fr'] as const) {
  test(`new tracks and clips are named by what they are, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
    await page.goto('/app')
    await page.getByTestId('engine-state').getByRole('button').click()
    await engineUp(page)
    await skipWithoutDevHooks(page)
    const first = await names(page)
    expect(first).toHaveLength(1)

    for (const item of [{ name: 'Drums' }, { name: 'Drums' }]) {
      await page.getByTestId('add-track').click()
      await page.getByRole('menuitem', { name: item.name, exact: true }).click()
    }
    await page.getByTestId('add-track').click()
    await page.getByRole('menuitem', { name: lang === 'en' ? 'Audio track' : /Piste audio/ }).click()
    await expect.poll(() => names(page)).toEqual([...first, 'Drums', 'Drums 2', 'Audio 1'])

    // The track list shows the stored name, in both languages.
    await page.getByTestId('nav-arrangement').click()
    await expect(page.getByTestId('track-header').nth(2)).toContainText('Drums 2')

    // A clip made by any gesture is "<track> n"; the copy of the track takes the clips with its own name.
    const ids = Object.keys((await view(page)).project.tracks)
    const drums = ids[1]!
    await run(page, { type: 'clip.create', track: drums, at: { at: 'arrangement', start: 0 } })
    await run(page, { type: 'clip.create', track: drums, at: { at: 'arrangement', start: 3840 } })
    await run(page, { type: 'track.duplicate', track: drums, name: 'Drums 3' })
    const after = Object.values((await view(page)).project.tracks)
    const clipsOf = (name: string) =>
      Object.values(after.find((t) => t.name === name)!.clips)
        .map((c) => c.name)
        .sort()
    expect(clipsOf('Drums')).toEqual(['Drums 1', 'Drums 2'])
    expect(clipsOf('Drums 3')).toEqual(['Drums 3 1', 'Drums 3 2'])
    expect(errors).toEqual([])
  })
}
