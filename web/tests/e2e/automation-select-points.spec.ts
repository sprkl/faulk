import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1138: selecting several points of a lane at the keyboard, then shifting, typing and deleting them together. (Setup from #1075: correcting the value of an automation point in one gesture, in a real browser with the real worklet, engine and project
// core. Enter on a point (or a double click) opens the field on its value; on a volume a number is always a value ("-9" is -9 dB,
// #1088) and the arrow keys shift the focused point; Enter applies, Escape leaves the lane as it was; a value past the range is brought back to the bound and
// says so; an unreadable text stays in the field with how to write it; with several points selected a value sets each one
// and one undo gives them all back. Every change is one `automation.points.update`: a refused command would be a console
// warning, which the tests forbid, with every console error. English and French.

const BAR = 3840

interface Lane {
  points: Record<string, { value: number; shape: string }>
}
type View = { project: { tracks: Record<string, { automation: Record<string, Lane> }> } }

const hooks = (page: Page) => page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
const project = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView().project)
/** The values of the first lane of the first track, by tick order. */
async function values(page: Page): Promise<number[]> {
  const lane = Object.values(Object.values((await project(page)).tracks)[0]!.automation)[0]
  if (!lane) return []
  return Object.entries(lane.points)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([, p]) => p.value)
}
const laneId = async (page: Page) => Object.keys(Object.values((await project(page)).tracks)[0]!.automation)[0]!
const point = (page: Page, tick: number) => page.locator(`[data-testid=arr-point][data-tick="${tick}"]`)
const stage = (page: Page) => page.getByTestId('arr-stage')
const field = (page: Page) => page.getByTestId('value-input')

async function open(page: Page, lang: 'en' | 'fr') {
  await page.setViewportSize({ width: 1600, height: 900 })
  if (lang !== 'en') await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.goto('/app')
  await page
    .getByTestId('engine-state')
    .getByRole('button', { name: /Start audio|Démarrer/ })
    .click()
  await engineUp(page)
  await page.getByTestId('nav-arrangement').click()
  await expect(page.getByTestId('arrangement')).toBeVisible()
  await expect.poll(async () => Number(await stage(page).getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
}

/** A volume lane on the first track with four points: 0, -6, -12 and -18 dB, one per bar. */
async function volumeLane(page: Page) {
  const toggle = page.getByTestId('arr-automation-toggle').first()
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await page.getByTestId('arr-add-lane').first().selectOption({ label: 'Volume' })
  await expect(page.getByTestId('arr-lane')).toHaveCount(1)
  const lane = await laneId(page)
  await run(page, {
    type: 'automation.points.add',
    lane,
    points: [0, -6, -12, -18].map((value, i) => ({ tick: i * BAR, value, shape: 'step' })),
  })
  await expect(page.getByTestId('arr-lane').first()).toHaveAttribute('data-points', '4')
}

const TEXT = {
  en: { one: '1 point selected', three: '3 points selected', all: '4 points selected', setMany: '3 points set to', removed: '3 points removed' },
  fr: { one: '1 point sélectionné', three: '3 points sélectionnés', all: '4 points sélectionnés', setMany: '3 points mis à', removed: '3 points retirés' },
} as const

for (const lang of ['en', 'fr'] as const) {
  test(`automation: several points selected at the keyboard and changed together (#1138, ${lang})`, async ({ page }) => {
    test.setTimeout(180_000)
    const seen = watch(page)
    const text = TEXT[lang]
    await open(page, lang)
    test.skip((await hooks(page)) !== 'function', 'the dispatcher hook exists in the dev server only')
    await volumeLane(page)
    const said = page.getByTestId('arr-said')
    const count = page.getByTestId('arr-count')

    // Shift+Right from the second point: two points, then three; the bar says so, with the right plural.
    await point(page, 0).focus()
    await page.keyboard.press('ArrowRight')
    await expect(point(page, BAR)).toBeFocused()
    await expect(count).toContainText(text.one)
    await page.keyboard.press('Shift+ArrowRight')
    await expect(point(page, 2 * BAR)).toBeFocused()
    await expect(count).toContainText(lang === 'en' ? '2 points selected' : '2 points sélectionnés')
    await page.keyboard.press('Shift+ArrowRight')
    await expect(count).toContainText(text.three)
    await expect(said).toHaveText(text.three)
    // Shift+Left shrinks back toward the anchor.
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(count).toContainText(lang === 'en' ? '2 points selected' : '2 points sélectionnés')
    await page.keyboard.press('Shift+End')
    await expect(count).toContainText(text.three)
    await expect(point(page, 3 * BAR)).toBeFocused()

    // Up shifts all three by one step, one undo gives them back.
    const before = await values(page)
    await page.keyboard.press('ArrowUp')
    const after = await values(page)
    expect(after[0]).toBe(before[0])
    for (const i of [1, 2, 3]) expect(after[i]).toBeGreaterThan(before[i]!)
    await expect(said).toHaveText(new RegExp(`^${text.setMany}`))
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual(before)

    // A typed value sets each selected point, one undo.
    await page.keyboard.press('Enter')
    await expect(field(page)).toBeFocused()
    await field(page).fill('-9')
    await field(page).press('Enter')
    expect(await values(page)).toEqual([0, -9, -9, -9])
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual(before)

    // Ctrl+A on a point selects the lane's points, not the clips; Delete removes them in one entry.
    await page.keyboard.press('Escape')
    await point(page, 0).focus()
    await page.keyboard.press('Control+a')
    await expect(count).toContainText(text.all)
    await expect(said).toHaveText(text.all)
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('arr-lane').first()).toHaveAttribute('data-points', '0')
    await expect(said).toHaveText(lang === 'en' ? '4 points removed' : '4 points retirés')
    await page.keyboard.press('Control+z')
    await expect(page.getByTestId('arr-lane').first()).toHaveAttribute('data-points', '4')
    expect(await values(page)).toEqual(before)
    expect(seen.errors).toEqual([])
  })
}
