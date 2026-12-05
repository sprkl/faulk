import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #984: the lane of a choice or whole-number parameter only holds. In a real browser with the real worklet, engine and project
// core, on Cascade's Division (a choice) and Octaves (a whole number): the field of a new point takes the label as shown ("1/16",
// "Triplet") or its number, a text it does not read says what the values are, a new point is a step so the lane reads the same
// value to the next point (never "1.52"), and the ramp dialog offers only the step. English and French.

const BAR = 3840

interface Lane {
  target: { device?: { param: string } }
  points: Record<string, { value: number; shape: string }>
}
type View = { project: { tracks: Record<string, { automation: Record<string, Lane>; devices?: Record<string, unknown> }> } }

const hooks = (page: Page) => page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): unknown }).__faulkRun(c), command)
const project = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView().project)
/** The points of the lane on `param` of the first track, as [tick, value, shape]. */
async function lanePoints(page: Page, param: string): Promise<[number, number, string][]> {
  const lane = Object.values(Object.values((await project(page)).tracks)[0]!.automation).find((l) => l.target.device?.param === param)
  if (!lane) return []
  return Object.entries(lane.points)
    .map(([tick, p]): [number, number, string] => [Number(tick), p.value, p.shape])
    .sort((a, b) => a[0] - b[0])
}
async function goTo(page: Page, bar: number) {
  await page.keyboard.press('Control+g')
  await expect(page.getByTestId('goto-field')).toBeFocused()
  await page.getByTestId('goto-field').fill(String(bar))
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('goto-dialog')).not.toBeVisible()
  await expect(page.getByTestId('transport-position')).toContainText(`${bar}.1`)
}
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
  await expect.poll(async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
}

const TEXT = {
  en: { sixteenth: '1/16', triplet: 'Triplet', rate: 'Rate', refused: /^Not recognised\. The values are: 1\/1, 1\/2, 1\/4, 1\/8, 1\/16, 1\/32, 1\/64\./ },
  fr: { sixteenth: '1/16', triplet: 'Triolet', rate: 'Division', refused: /^Non reconnu\. Les valeurs sont : 1\/1, 1\/2, 1\/4, 1\/8, 1\/16, 1\/32, 1\/64\./ },
} as const

for (const lang of ['en', 'fr'] as const) {
  test(`automation: a choice or whole-number lane holds, takes the label typed and says what it takes (#984, ${lang})`, async ({ page }) => {
    test.setTimeout(180_000)
    const seen = watch(page)
    const warnings: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'warning') warnings.push(message.text())
    })
    const text = TEXT[lang]
    await open(page, lang)
    test.skip((await hooks(page)) !== 'function', 'the dispatcher hook exists in the dev server only')

    // Cascade on the first track, and a lane on its rate (a choice) and on its octaves (a whole number).
    const trackId = Object.keys((await project(page)).tracks)[0]!
    const inserted = (await run(page, { type: 'device.insert', track: trackId, kind: 'faulk.cascade', index: 0 })) as { device?: string } | undefined
    const device = inserted?.device ?? Object.keys(Object.values((await project(page)).tracks)[0]!.devices ?? {}).pop()!
    for (const param of ['rate', 'octaves']) await run(page, { type: 'automation.lane.create', track: trackId, target: { device: { device, param } } })
    const toggle = page.getByTestId('arr-automation-toggle').first()
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
    await expect(page.getByTestId('arr-lane')).toHaveCount(2)
    const rateHead = page.getByTestId('arr-lane').filter({ hasText: text.rate }).first()

    // A first point at bar 1 by its number, a second at bar 3 by its label as shown.
    await rateHead.getByTestId('arr-lane-point').focus()
    await page.keyboard.press('i')
    await expect(field(page)).toBeFocused()
    await field(page).fill('3')
    await field(page).press('Enter')
    await expect(field(page)).toHaveCount(0)
    expect(await lanePoints(page, 'rate')).toEqual([[0, 3, 'step']])
    await rateHead.getByTestId('arr-lane-point').focus()
    await goTo(page, 3)
    await rateHead.getByTestId('arr-lane-point').focus()
    await page.keyboard.press('i')
    await field(page).fill('9x')
    await field(page).press('Enter')
    // The refusal says why and lists the values; the field stays open.
    await expect(page.getByTestId('value-error')).toHaveText(text.refused)
    await expect(field(page)).toHaveValue('9x')
    await field(page).fill(text.sixteenth)
    await field(page).press('Enter')
    await expect(field(page)).toHaveCount(0)
    // Whatever the curve the field would have taken, the point is a step.
    expect(await lanePoints(page, 'rate')).toEqual([
      [0, 3, 'step'],
      [2 * BAR, 4, 'step'],
    ])
    // The label of the other value, in any case.
    await rateHead.getByTestId('arr-lane-point').focus()
    await goTo(page, 5)
    await rateHead.getByTestId('arr-lane-point').focus()
    await page.keyboard.press('i')
    await field(page).fill(text.sixteenth.toUpperCase())
    await field(page).press('Enter')
    expect(await lanePoints(page, 'rate')).toHaveLength(3)

    // The command makes the same lane for an agent: a curve asked on a choice is stored as a step.
    const lane = Object.entries(Object.values((await project(page)).tracks)[0]!.automation).find(([, l]) => l.target.device?.param === 'octaves')![0]
    await run(page, {
      type: 'automation.points.add',
      lane,
      points: [
        { tick: 0, value: 1, shape: 'linear' },
        { tick: 2 * BAR, value: 2, shape: 'ease_in' },
      ],
    })
    expect(await lanePoints(page, 'octaves')).toEqual([
      [0, 1, 'step'],
      [2 * BAR, 2, 'step'],
    ])

    // The playhead between the two points of each lane: the device panel shows an option (one button of the group checked, the
    // octave count whole), never a value in between.
    await goTo(page, 2)
    const bottom = page.getByTestId('bottom-panel')
    if ((await bottom.getAttribute('data-panel')) !== 'devices')
      await page
        .getByTestId('nav-devices')
        .click({ timeout: 5000 })
        .catch(() => {})
    const group = page.getByTestId('param-rate').getByRole('radio', { checked: true })
    await expect(group).toHaveCount(1)
    await expect(page.getByTestId('param-octaves').getByRole('slider')).toHaveAttribute('aria-valuetext', '1')
    // The ramp dialog offers only the step on these lanes.
    const octaveHead = page.getByTestId('arr-lane').filter({ hasNotText: text.rate }).first()
    await octaveHead.getByTestId('arr-lane-point').focus()
    await page.keyboard.press('r')
    await expect(page.getByTestId('ramp-dialog')).toBeVisible()
    await expect(page.getByTestId('ramp-curve').locator('option')).toHaveCount(1)
    await expect(page.getByTestId('ramp-curve')).toHaveValue('step')
    await page.keyboard.press('Escape')

    expect(warnings.filter((w) => /refused/.test(w))).toEqual([])
    expect(seen.errors).toEqual([])
  })
}
