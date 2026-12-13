import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1138: selecting several points of an automation lane at the keyboard (Shift+arrows, Shift+Home and End, Ctrl+A on a point), then
// shifting them with the arrows, typing one value for all and deleting them, each as one history entry, with the count said in the
// status bar and the live region. Ctrl+A on a point never selects the clips. A refused command would be a console warning and a
// console error fails the test. English and French.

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
  en: { one: '1 point selected', three: '3 points selected', all: '4 points selected', shifted: '3 points raised by 0.5 dB', removed: '3 points removed' },
  fr: {
    one: '1 point sélectionné',
    three: '3 points sélectionnés',
    all: '4 points sélectionnés',
    shifted: '3 points montés de 0,5 dB',
    removed: '3 points retirés',
  },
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
    // Two clips, one of them selected: Ctrl+A on a point must not pick the other (#1138).
    const track = Object.keys((await project(page)).tracks)[0]!
    await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 8 * BAR } })
    await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 12 * BAR } })
    await expect(count).toContainText('2 clips')
    await page.locator('[data-testid=arr-item]').first().click({ force: true })
    await expect(count).toContainText(lang === 'en' ? '1 selected' : '1 sélectionnés')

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
    // Shift+Home goes to the first point: the range runs from the anchor (the second point) to it.
    await page.keyboard.press('Shift+Home')
    await expect(point(page, 0)).toBeFocused()
    await expect(count).toContainText(lang === 'en' ? '2 points selected' : '2 points sélectionnés')
    await page.keyboard.press('Shift+End')
    await expect(count).toContainText(text.three)
    await expect(point(page, 3 * BAR)).toBeFocused()

    // Up shifts all three by one step, one undo gives them back.
    const before = await values(page)
    await page.keyboard.press('ArrowUp')
    const after = await values(page)
    expect(after[0]).toBe(before[0])
    // On a decibel lane every selected point moves by the same 0.5 dB; the selected points say so in their name.
    for (const i of [1, 2, 3]) expect(after[i]! - before[i]!).toBeCloseTo(0.5, 1)
    await expect(point(page, 2 * BAR)).toHaveAttribute('aria-label', lang === 'en' ? /, selected$/ : /, sélectionné$/)
    await expect(point(page, 0)).not.toHaveAttribute('aria-label', /, (selected|sélectionné)$/)
    await expect(said).toHaveText(text.shifted)
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual(before)
    // Shift+Down lowers all three by 3 dB.
    await page.keyboard.press('Shift+ArrowDown')
    const lowered = await values(page)
    for (const i of [1, 2, 3]) expect(lowered[i]! - before[i]!).toBeCloseTo(-3, 1)
    await expect(said).toHaveText(lang === 'en' ? '3 points lowered by 3 dB' : '3 points descendus de 3 dB')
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
    // Not the clips: the one selected clip is still the only one.
    await expect(count).toHaveText(lang === 'en' ? '2 clips · 1 selected · 4 points selected' : '2 clips · 1 sélectionnés · 4 points sélectionnés')
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('arr-lane').first()).toHaveAttribute('data-points', '0')
    await expect(said).toHaveText(lang === 'en' ? '4 points removed' : '4 points retirés')
    await page.keyboard.press('Control+z')
    await expect(page.getByTestId('arr-lane').first()).toHaveAttribute('data-points', '4')
    expect(await values(page)).toEqual(before)
    expect(seen.errors).toEqual([])
  })
}
