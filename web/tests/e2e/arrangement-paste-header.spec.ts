import { expect, test, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { engineUp, watch } from './support'

// #1137: Ctrl+V with the keyboard on a track's header pastes at the playhead onto that track (the "?" list says so), and says
// so when there is nothing to paste. A MIDI clip and an audio clip, in both page languages. Real worklet, engine and project core.

test.describe.configure({ timeout: 240_000 })
test.use({ storageState: { cookies: [], origins: [] } })

const FIXTURES = fileURLToPath(new URL('../../../crates/audio-import/tests/fixtures/', import.meta.url))
const RULER = 28
const LANE = 44
const BAR = 3840

type View = { project: { tracks: Record<string, { kind: string; placements: Record<string, { start: number }> }> } }
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView())
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)
const hooks = (page: Page) => page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)
const blocks = async (page: Page): Promise<{ id: string; row: number; start: number }[]> =>
  JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]')
const layout = async (page: Page) =>
  (await blocks(page))
    .map((b) => `${b.row}@${b.start}`)
    .sort()
    .join(' ')

const words = {
  'en-US': { start: /Start audio/, copied: /^Copied: 1 clip,/, pasted: /^Pasted: 1 clip at bar 1/, none: /^Nothing to paste: copy a clip first/ },
  'fr-FR': { start: /Démarrer/, copied: /^Copié : 1 clip,/, pasted: /^Collé : 1 clip à la mesure 1/, none: /^Rien à coller : copie d’abord un clip/ },
} as const

for (const locale of ['en-US', 'fr-FR'] as const) {
  const w = words[locale]

  async function open(browser: import('@playwright/test').Browser, baseURL: string | undefined) {
    const context = await browser.newContext({ locale, baseURL, storageState: { cookies: [], origins: [] } })
    const page = await context.newPage()
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await page.getByTestId('engine-state').getByRole('button', { name: w.start }).click()
    await engineUp(page, 'Web')
    return { page, errors }
  }

  /** A click on a track's header: the track is selected and the keyboard stays on the header. */
  async function clickHeader(page: Page, row: number) {
    const header = page.getByTestId('track-header').nth(row)
    await header.getByTestId('arr-track').click()
    await expect(header).toHaveAttribute('aria-current', 'true')
    await expect(header.getByTestId('arr-track')).toBeFocused()
  }

  test(`(${locale}) Ctrl+V on a track's header pastes a MIDI clip at the playhead onto that track, and says when there is nothing to paste`, async ({
    browser,
  }, info) => {
    const { page, errors } = await open(browser, info.project.use.baseURL)
    test.skip((await hooks(page)) !== 'function', 'the command hooks exist in the dev server only')
    for (let i = 0; i < 2; i++) {
      await page.getByTestId('add-track').click()
      await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
    }
    await expect(page.getByTestId('track-header')).toHaveCount(3)
    await expect.poll(async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
    await page.getByTestId('arr-zoom-out').click()
    await page.getByTestId('arr-zoom-out').click()
    const said = page.getByTestId('arr-said')

    // Nothing was copied: the keyboard on a header says so, instead of nothing.
    await clickHeader(page, 1)
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(w.none)

    // A clip of one bar on track 1, copied.
    const stage = page.getByTestId('arr-stage')
    const box = (await stage.boundingBox())!
    const ppt = Number(await stage.getByTestId('timegrid').getAttribute('data-px-per-tick'))
    await page.mouse.dblclick(box.x + (BAR / 2) * ppt, box.y + RULER + LANE / 2)
    await expect.poll(() => layout(page)).toBe('0@0')
    await page.locator(`[data-testid=arr-item][data-block="${(await blocks(page))[0]!.id}"]`).focus()
    await page.keyboard.press('Control+c')
    await expect(said).toHaveText(w.copied)

    // The header of track 2 has the keyboard: Ctrl+V puts the copy at the playhead (bar 1) on that track.
    await clickHeader(page, 1)
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(w.pasted)
    await expect.poll(() => layout(page)).toBe('0@0 1@0')
    // The pasted clip is selected and has the keyboard, as after a paste from a placement.
    const pasted = (await blocks(page)).find((b) => b.row === 1)!
    await expect(page.locator(`[data-testid=arr-item][data-block="${pasted.id}"]`)).toBeFocused()

    // Another paste on the same place is refused and said, as from the timeline.
    await clickHeader(page, 1)
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(/[“«] ?.+[”»]/)
    await expect.poll(() => layout(page)).toBe('0@0 1@0')

    // Ctrl+Shift+V from a header reaches the linked paste: a linked copy stays on its own track, so another track says why.
    await clickHeader(page, 2)
    await page.keyboard.press('Control+Shift+v')
    await expect(said).toHaveText(/^(Not pasted|Non collé)/)
    await expect.poll(() => layout(page)).toBe('0@0 1@0')
    expect(errors).toEqual([])
  })

  test(`(${locale}) Ctrl+V on a track's header pastes an audio clip at the playhead onto that audio track`, async ({ browser }, info) => {
    const { page, errors } = await open(browser, info.project.use.baseURL)
    test.skip((await hooks(page)) !== 'function', 'the command hooks exist in the dev server only')
    const said = page.getByTestId('arr-said')
    for (let i = 0; i < 2; i++) {
      await page.getByTestId('add-track').click()
      await page
        .getByTestId('add-track-menu')
        .getByRole('menuitem', { name: /Audio track|Piste audio/ })
        .click()
    }
    const audio = Object.entries((await view(page)).project.tracks).filter(([, t]) => t.kind === 'audio')
    expect(audio).toHaveLength(2)
    const [first, second] = [audio[0]![0], audio[1]![0]]
    await run(page, { type: 'view.select_track', track: first })
    await page.getByTestId('panel-clips').click()
    const chooser = page.waitForEvent('filechooser')
    await page.getByTestId('audio-import-button').click()
    await (await chooser).setFiles(`${FIXTURES}sine-s16.wav`)
    await expect(page.getByTestId('pool-clip')).toHaveCount(1)
    await page.getByTestId('pool-place').first().click()
    await expect.poll(async () => Object.keys((await view(page)).project.tracks[first]!.placements).length).toBe(1)
    await expect.poll(async () => (await blocks(page)).length).toBe(1)
    await page.locator(`[data-testid=arr-item][data-block="${(await blocks(page))[0]!.id}"]`).focus()
    await page.keyboard.press('Control+c')
    await expect(said).toHaveText(w.copied)

    // The header of the second audio track has the keyboard.
    const header = page.locator(`[data-testid="track-header"][data-track="${second}"]`)
    await header.getByTestId('arr-track').click()
    await expect(header).toHaveAttribute('aria-current', 'true')
    await expect(header.getByTestId('arr-track')).toBeFocused()
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(w.pasted)
    await expect.poll(async () => Object.values((await view(page)).project.tracks[second]!.placements).map((p) => p.start)).toEqual([0])
    expect(errors).toEqual([])
  })
}
