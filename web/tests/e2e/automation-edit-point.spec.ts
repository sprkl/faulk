import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1075: correcting the value of an automation point in one gesture, in a real browser with the real worklet, engine and project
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
  en: {
    field: 'Value of the point',
    many: 'Value of the 4 selected points',
    invalid: /^Not recognised\. Write a value \(6\.0 dB\)\. To shift the point, use ↑ and ↓ \(Shift for a big step\)\.$/,
    limited: 'Limited to 6.0 dB',
    set: 'Point set to −4.5 dB',
    setMany: '4 points set to',
    hint: '↑ and ↓ shift the point by 0.5 dB, Shift for 3 dB',
    fine: '-4.5',
  },
  fr: {
    field: 'Valeur du point',
    many: 'Valeur des 4 points sélectionnés',
    invalid: /^Non reconnu\. Écris une valeur \(6\.0 dB\)\. Pour décaler le point, utilise ↑ et ↓ \(Maj pour un grand pas\)\.$/,
    limited: 'Limité à 6.0 dB',
    set: 'Point mis à −4.5 dB',
    setMany: '4 points mis à',
    hint: '↑ et ↓ décalent le point de 0,5 dB, Maj pour 3 dB',
    fine: '-4,5',
  },
} as const

for (const lang of ['en', 'fr'] as const) {
  test(`automation: a point's value corrected in one gesture, a value or a shift (#1075, ${lang})`, async ({ page }) => {
    test.setTimeout(180_000)
    const seen = watch(page)
    const warnings: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'warning') warnings.push(message.text())
    })
    const text = TEXT[lang]
    await open(page, lang)
    test.skip((await hooks(page)) !== 'function', 'the dispatcher hook exists in the dev server only')
    await volumeLane(page)
    const said = page.getByTestId('arr-said')

    // Enter on a point: the field opens on its value in the unit of the parameter, named; a signed number is a value on a volume.
    await point(page, BAR).focus()
    await page.keyboard.press('Enter')
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toHaveValue('−6.0 dB')
    await expect(field(page)).toHaveAccessibleName(new RegExp(text.field))
    await field(page).fill(text.fine)
    await field(page).press('Enter')
    await expect(field(page)).toHaveCount(0)
    expect(await values(page)).toEqual([0, -4.5, -12, -18])
    await expect(said).toHaveText(new RegExp(`^${text.set}`))
    // The point keeps the keyboard, ready for the next correction.
    await expect(point(page, BAR)).toBeFocused()
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual([0, -6, -12, -18])

    // A negative number is the value, not a shift (#1088), with or without its unit.
    await point(page, BAR).focus()
    await page.keyboard.press('Enter')
    await field(page).fill('-9')
    await field(page).press('Enter')
    expect(await values(page)).toEqual([0, -9, -12, -18])
    await point(page, BAR).focus()
    await page.keyboard.press('Enter')
    await field(page).fill('-3 dB')
    await field(page).press('Enter')
    expect(await values(page)).toEqual([0, -3, -12, -18])

    // Escape leaves the point as it was.
    await point(page, 2 * BAR).focus()
    await page.keyboard.press('Enter')
    await field(page).fill('+5')
    await field(page).press('Escape')
    await expect(field(page)).toHaveCount(0)
    expect(await values(page)).toEqual([0, -3, -12, -18])
    await expect(point(page, 2 * BAR)).toBeFocused()

    // A value past the range is brought back to the bound, and the editor says so.
    await point(page, 0).focus()
    await page.keyboard.press('Enter')
    await field(page).fill('+20')
    await field(page).press('Enter')
    await expect(page.getByTestId('value-note')).toHaveText(text.limited)
    expect(await values(page)).toEqual([6, -3, -12, -18])

    // A wrong entry stays in the field, with how to write it; a readable one then goes through.
    await point(page, 0).focus()
    await page.keyboard.press('Enter')
    await field(page).fill('loud')
    await field(page).press('Enter')
    await expect(field(page)).toHaveValue('loud')
    await expect(page.getByTestId('value-error')).toHaveText(text.invalid)
    await field(page).fill('+')
    await field(page).press('Enter')
    await expect(page.getByTestId('value-error')).toBeVisible()
    await field(page).fill('+1.2.3')
    await field(page).press('Enter')
    await expect(page.getByTestId('value-error')).toBeVisible()
    expect(await values(page)).toEqual([6, -3, -12, -18])
    await field(page).fill('0')
    await field(page).press('Enter')
    await expect(field(page)).toHaveCount(0)
    expect(await values(page)).toEqual([0, -3, -12, -18])

    // A double click on a point opens the same field.
    const box = (await stage(page).boundingBox())!
    const ppt = Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
    const cell = (await point(page, 0).boundingBox())!
    await page.mouse.dblclick(box.x + 0 * ppt, cell.y + cell.height / 2)
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toHaveValue('0.0 dB')
    await field(page).fill('+2')
    await field(page).press('Enter')
    expect(await values(page)).toEqual([2, -3, -12, -18])

    // The four points selected (Ctrl+A on the lane): Enter opens one field for all of them, a value sets each, one undo gives them back.
    await run(page, { type: 'automation.points.update', lane: await laneId(page), points: [{ tick: 0, value: 0, shape: 'step' }] })
    const lane = page.getByTestId('arr-lane').first()
    const laneBox = (await lane.boundingBox())!
    await page.mouse.move(box.x + 2 * BAR * ppt, laneBox.y + laneBox.height / 2)
    await stage(page).getByTestId('timegrid').focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Enter')
    await expect(field(page)).toBeFocused()
    // They differ: the field opens empty, and Enter on it changes nothing.
    await expect(field(page)).toHaveValue('')
    await expect(field(page)).toHaveAccessibleName(new RegExp(text.many))
    await field(page).press('Enter')
    await expect(field(page)).toHaveCount(0)
    expect(await values(page)).toEqual([0, -3, -12, -18])
    // Escape leaves them all as they were.
    await stage(page).getByTestId('timegrid').focus()
    await page.keyboard.press('Enter')
    await field(page).fill('-9')
    await field(page).press('Escape')
    await expect(field(page)).toHaveCount(0)
    expect(await values(page)).toEqual([0, -3, -12, -18])
    // A double click on a point of the selection opens the field of the whole selection.
    const again = (await point(page, 0).boundingBox())!
    await page.mouse.dblclick(box.x, again.y + again.height / 2)
    await expect(field(page)).toHaveAccessibleName(new RegExp(text.many))
    await field(page).fill('-2')
    await field(page).press('Enter')
    await expect(field(page)).toHaveCount(0)
    expect(await values(page)).toEqual([-2, -2, -2, -2])
    await expect(said).toHaveText(new RegExp(`^${text.setMany}`))
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual([0, -3, -12, -18])
    await page.keyboard.press('Control+Shift+z')
    expect(await values(page)).toEqual([-2, -2, -2, -2])
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual([0, -3, -12, -18])

    // A value typed for all of them sets each one to it; a value past the range stops at the bound.
    await stage(page).getByTestId('timegrid').focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Enter')
    await field(page).fill('-10 dB')
    await field(page).press('Enter')
    expect(await values(page)).toEqual([-10, -10, -10, -10])
    await page.keyboard.press('Control+z')
    await stage(page).getByTestId('timegrid').focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Enter')
    await field(page).fill('+7')
    await field(page).press('Enter')
    expect(await values(page)).toEqual([6, 6, 6, 6])
    await expect(page.getByTestId('value-note')).toHaveText(text.limited)
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual([0, -3, -12, -18])

    expect(warnings.filter((w) => /refused/.test(w))).toEqual([])
    expect(seen.errors).toEqual([])
  })

  test(`automation: on a volume, -9 sets the point to -9 dB and the arrow keys shift it (#1088, ${lang})`, async ({ page }) => {
    test.setTimeout(120_000)
    const seen = watch(page)
    await open(page, lang)
    test.skip((await hooks(page)) !== 'function', 'the dispatcher hook exists in the dev server only')
    await volumeLane(page)
    await run(page, { type: 'automation.points.update', lane: await laneId(page), points: [{ tick: BAR, value: -10, shape: 'step' }] })
    expect(await values(page)).toEqual([0, -10, -12, -18])

    await point(page, BAR).focus()
    await page.keyboard.press('Enter')
    // The field says before any error that the arrows shift.
    await expect(page.getByTestId('value-hint')).toHaveText(TEXT[lang].hint)
    await expect(field(page)).toHaveAccessibleDescription(TEXT[lang].hint)
    await field(page).fill('-9')
    await field(page).press('Enter')
    await expect(field(page)).toHaveCount(0)
    expect(await values(page)).toEqual([0, -9, -12, -18])
    await expect(point(page, BAR)).toBeFocused()

    // Up shifts the focused point from where it is: one undo gives the value back, Down then Shift+Down go the other way.
    await page.keyboard.press('ArrowUp')
    const up = (await values(page))[1]!
    expect(up).toBeGreaterThan(-9)
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual([0, -9, -12, -18])
    await page.keyboard.press('ArrowDown')
    const down = (await values(page))[1]!
    expect(down).toBeLessThan(-9)
    await page.keyboard.press('Shift+ArrowDown')
    expect((await values(page))[1]!).toBeLessThan(down - 1)

    // Up on a point of a selection moves every selected point, one undo (#1088).
    await run(page, { type: 'automation.points.update', lane: await laneId(page), points: [{ tick: BAR, value: -12, shape: 'step' }] })
    const before = await values(page)
    const laneBox = (await page.getByTestId('arr-lane').first().boundingBox())!
    await page.mouse.move(laneBox.x + laneBox.width / 2, laneBox.y + laneBox.height / 2)
    await stage(page).getByTestId('timegrid').focus()
    await page.keyboard.press('Control+a')
    await point(page, BAR).focus()
    await page.keyboard.press('ArrowUp')
    const after = await values(page)
    expect(after.length).toBe(4)
    for (const i of [0, 1, 2, 3]) expect(after[i]!).toBeGreaterThan(before[i]!)
    await page.keyboard.press('Control+z')
    expect(await values(page)).toEqual(before)
    expect(seen.errors).toEqual([])
  })
}

// #1088: on a parameter that never goes negative (an attack time), a number with a sign and no unit stays a shift, in milliseconds.
test('automation: on an attack time a signed number shifts the point, one undo gives it back (#1088)', async ({ page }) => {
  test.setTimeout(120_000)
  const seen = watch(page)
  await open(page, 'en')
  test.skip((await hooks(page)) !== 'function', 'the dispatcher hook exists in the dev server only')
  const toggle = page.getByTestId('arr-automation-toggle').first()
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await page.getByTestId('arr-add-lane').first().selectOption({ label: 'Attack' })
  await expect(page.getByTestId('arr-lane')).toHaveCount(1)
  await run(page, { type: 'automation.points.add', lane: await laneId(page), points: [{ tick: BAR, value: 0.25, shape: 'step' }] })
  await expect(page.getByTestId('arr-lane').first()).toHaveAttribute('data-points', '1')
  const at = async () => (await values(page))[0]!

  await point(page, BAR).focus()
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('250 ms')
  await field(page).fill('+50')
  await field(page).press('Enter')
  await expect(field(page)).toHaveCount(0)
  expect(await at()).toBeCloseTo(0.3, 6)
  await expect(page.getByTestId('arr-said')).toHaveText(/^Point set to 300 ms/)
  await page.keyboard.press('Control+z')
  expect(await at()).toBeCloseTo(0.25, 6)

  await point(page, BAR).focus()
  await page.keyboard.press('Enter')
  await field(page).fill('-100')
  await field(page).press('Enter')
  expect(await at()).toBeCloseTo(0.15, 6)
  // A number with no sign is a value, in milliseconds.
  await point(page, BAR).focus()
  await page.keyboard.press('Enter')
  await field(page).fill('120')
  await field(page).press('Enter')
  expect(await at()).toBeCloseTo(0.12, 6)
  expect(seen.errors).toEqual([])
})
