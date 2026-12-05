import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1102: the piano roll's zoom. The buttons of the time axis, the height of the rows (buttons, Alt+Minus and Alt+Equal, Ctrl+Shift+wheel),
// "Whole clip", "Fit to notes", the zoom kept when the tab is shown again, and the three velocities 60, 80 and 105 told apart by reading
// the canvas's pixels. Real worklet, engine and project core; the notes are made through the dev server's command hook.

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ timeout: 120_000 })

const SHOTS = process.env.FAULK_E2E_SHOTS

const RULER = 28
const DEFAULT_ROWS = 16
const MIN_ROWS = 8
const MAX_ROWS = 32

const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)
const roll = (page: Page) => page.getByTestId('piano-roll')
const stage = (page: Page) => page.getByTestId('roll-stage')
const n = (start: number, pitch: number, length = 960, velocity = 100) => ({ start, pitch, length, velocity, cents: 0, chance: 100, repeat: 1 })

/** Three notes of one chord at velocities 20 apart, on white keys, and a far one for the framing. */
const NOTES = [n(0, 64, 960, 60), n(0, 67, 960, 80), n(0, 71, 960, 105), n(7680, 72, 960, 100)]

async function open(page: Page, { lang = 'en', theme = 'dark', tall = false }: { lang?: 'en' | 'fr'; theme?: 'light' | 'dark'; tall?: boolean } = {}) {
  const seen = watch(page)
  await page.addInitScript(
    ([l, th]) => {
      localStorage.setItem('faulk.lang', l!)
      localStorage.setItem('faulk.theme', th!)
    },
    [lang, theme],
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function', 'the dev server only')
  await page.getByTestId('panel-piano-roll').click()
  // The panel as tall as the page lets it be: the rows of a chord are all in sight, whatever the height of the window.
  if (tall) await page.getByTestId('bottom-panel-maximize').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect.poll(async () => Number(await roll(page).getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const id = (await roll(page).getAttribute('data-clip'))!
  // Eight bars: room for the time axis to zoom out to.
  await run(page, { type: 'clip.set_length', clip: id, length: 3840 * 8, trim: true })
  await run(page, { type: 'clip.notes.add', clip: id, notes: NOTES })
  await expect(roll(page)).toHaveAttribute('data-note-count', String(NOTES.length))
  return seen
}

const rows = async (page: Page) => Number(await stage(page).getAttribute('data-row-height'))
const scrollY = async (page: Page) => Number(await stage(page).getAttribute('data-scroll-y'))
const perTick = async (page: Page) => Number(await roll(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
const scrollTick = async (page: Page) => Number(await roll(page).getByTestId('timegrid').getAttribute('data-scroll-tick'))
const stageSize = async (page: Page) => (await stage(page).boundingBox())!

/** Waits for the grid to draw what was just asked: the draw count moves on. */
async function drawn(page: Page, action: () => Promise<unknown>) {
  const count = () => roll(page).getByTestId('timegrid').getAttribute('data-draw-count').then(Number)
  const before = await count()
  await action()
  await expect.poll(count).toBeGreaterThan(before)
}

/** The whole picture of the grid's canvas as it was drawn, read back in CSS pixels. */
async function pixel(page: Page, x: number, y: number): Promise<[number, number, number]> {
  return page.evaluate(
    ([px, py]) => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="piano-roll"] [data-testid="timegrid"] canvas')!
      const ratio = canvas.width / canvas.getBoundingClientRect().width
      const data = canvas.getContext('2d')!.getImageData(Math.round(px! * ratio), Math.round(py! * ratio), 1, 1).data
      return [data[0]!, data[1]!, data[2]!] as [number, number, number]
    },
    [x, y],
  )
}

/** The y of the top of a pitch's row in the stage, from what the roll says of its view. */
async function rowTop(page: Page, pitch: number) {
  return RULER + (127 - pitch) * (await rows(page)) - (await scrollY(page))
}

test('the buttons zoom the time axis, and Whole clip shows the clip from its start to its end', async ({ page }) => {
  const seen = await open(page)
  const start = await perTick(page)
  await drawn(page, () => page.getByTestId('roll-zoom-in').click())
  const closer = await perTick(page)
  expect(closer / start).toBeCloseTo(1.25, 2)
  await drawn(page, () => page.getByTestId('roll-zoom-out').click())
  expect(await perTick(page)).toBeCloseTo(start, 6)

  // Zoomed out as far as the clip allows: the clip fills the stage, and the button is off.
  for (let i = 0; i < 20 && (await page.getByTestId('roll-zoom-out').isEnabled()); i++) await page.getByTestId('roll-zoom-out').click()
  await expect(page.getByTestId('roll-zoom-out')).toBeDisabled()
  const whole = await perTick(page)
  expect(whole * 3840 * 8).toBeCloseTo((await stageSize(page)).width, 0)

  // Zoomed in, Whole clip is that view again, from tick 0, and the follow of the playhead is off.
  for (let i = 0; i < 4; i++) await page.getByTestId('roll-zoom-in').click()
  expect(await perTick(page)).toBeGreaterThan(whole * 2)
  await page.getByTestId('roll-whole-clip').click()
  await expect.poll(() => perTick(page)).toBeCloseTo(whole, 6)
  expect(await scrollTick(page)).toBe(0)
  await expect(page.getByTestId('roll-follow')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByTestId('roll-said')).toHaveText(/The whole clip is shown/)
  expect(seen.errors).toEqual([])
})

test('the rows change by the buttons, by Alt+Minus and Alt+Equal and by Ctrl+Shift+wheel, between two bounds, and the time axis stays', async ({ page }) => {
  const seen = await open(page)
  expect(await rows(page)).toBe(DEFAULT_ROWS)
  const time = await perTick(page)

  await page.getByTestId('roll-rows-taller').click()
  expect(await rows(page)).toBe(20)
  await expect(page.getByTestId('roll-said')).toContainText('Rows 20 pixels tall')

  // The keys, from the grid's focus: Alt+Equal taller, Alt+Minus shorter.
  await stage(page).click({ position: { x: 300, y: 200 } })
  await page.keyboard.press('Alt+Equal')
  expect(await rows(page)).toBe(25)
  await page.keyboard.press('Alt+Minus')
  await page.keyboard.press('Alt+Minus')
  expect(await rows(page)).toBe(16)

  // The wheel with Ctrl and Shift: the rows, not the time; the row under the pointer stays under it.
  const box = await stageSize(page)
  await page.mouse.move(box.x + 300, box.y + 200)
  const atPointer = async () => 127 - Math.floor((200 - RULER + (await scrollY(page))) / (await rows(page)))
  const before = await atPointer()
  await page.keyboard.down('Control')
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, -200)
  await page.keyboard.up('Shift')
  await page.keyboard.up('Control')
  await expect.poll(() => rows(page)).toBeGreaterThan(16)
  expect(await atPointer()).toBe(before)
  expect(await perTick(page)).toBe(time)
  await page.keyboard.down('Control')
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, 5000)
  await page.keyboard.up('Shift')
  await page.keyboard.up('Control')
  await expect.poll(() => rows(page)).toBe(MIN_ROWS)
  expect(await perTick(page)).toBe(time)

  // The same wheel over the keyboard and over the velocity lane.
  const keysBox = (await page.getByTestId('roll-keys').boundingBox())!
  await page.mouse.move(keysBox.x + 20, keysBox.y + 150)
  const onKeys = await rows(page)
  await page.keyboard.down('Control')
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, -200)
  await page.keyboard.up('Shift')
  await page.keyboard.up('Control')
  await expect.poll(() => rows(page)).toBeGreaterThan(onKeys)
  const laneBox = (await page.getByTestId('roll-lane').boundingBox())!
  await page.mouse.move(laneBox.x + 200, laneBox.y + 20)
  const onLane = await rows(page)
  await page.keyboard.down('Control')
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, 200)
  await page.keyboard.up('Shift')
  await page.keyboard.up('Control')
  await expect.poll(() => rows(page)).toBeLessThan(onLane)
  expect(await perTick(page)).toBe(time)
  await page.mouse.move(box.x + 300, box.y + 200)
  await page.keyboard.down('Control')
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, 5000)
  await page.keyboard.up('Shift')
  await page.keyboard.up('Control')
  await expect.poll(() => rows(page)).toBe(MIN_ROWS)

  // The bounds: the shortest rows turn the button off and the key says so; the tallest likewise.
  await expect(page.getByTestId('roll-rows-shorter')).toBeDisabled()
  await page.keyboard.press('Alt+Minus')
  expect(await rows(page)).toBe(MIN_ROWS)
  await expect(page.getByTestId('roll-said')).toContainText('shortest')
  for (let i = 0; i < 20 && (await page.getByTestId('roll-rows-taller').isEnabled()); i++) await page.getByTestId('roll-rows-taller').click()
  expect(await rows(page)).toBe(MAX_ROWS)
  await expect(page.getByTestId('roll-rows-taller')).toBeDisabled()
  await page.keyboard.press('Alt+Equal')
  expect(await rows(page)).toBe(MAX_ROWS)
  await expect(page.getByTestId('roll-said')).toContainText('tallest')

  // The keyboard's rows follow the height (the data the notes' cells are placed by).
  const cell = page.getByTestId('roll-item').first()
  const height = (await cell.boundingBox())!.height
  expect(height).toBe(MAX_ROWS)
  expect(seen.errors).toEqual([])
})

test('Fit to notes frames the pitches and the time of the notes, and the zoom comes back when the tab is shown again', async ({ page }) => {
  const seen = await open(page)
  // Far from it: the shortest rows, the whole clip.
  for (let i = 0; i < 20 && (await page.getByTestId('roll-rows-shorter').isEnabled()); i++) await page.getByTestId('roll-rows-shorter').click()
  expect(await rows(page)).toBe(MIN_ROWS)
  await page.getByTestId('roll-whole-clip').click()

  await page.getByTestId('roll-fit-notes').click()
  const first = 0
  const last = 7680 + 960
  await expect.poll(async () => (await scrollTick(page)) <= first).toBe(true)
  const width = (await stageSize(page)).width
  expect((await scrollTick(page)) + width / (await perTick(page))).toBeGreaterThanOrEqual(last)
  // The notes fill most of the stage.
  expect(((last - first) * (await perTick(page))) / width).toBeGreaterThan(0.8)
  // Every pitch is in sight, and the rows are taller than the shortest ones the 9 pitches of the notes allow.
  const height = (await stageSize(page)).height
  for (const pitch of [64, 72]) {
    expect(await rowTop(page, pitch), `pitch ${pitch}`).toBeGreaterThanOrEqual(RULER)
    expect((await rowTop(page, pitch)) + (await rows(page)), `pitch ${pitch}`).toBeLessThanOrEqual(height)
  }
  expect(Math.floor((height - RULER) / 11)).toBeGreaterThanOrEqual(await rows(page))
  await expect(page.getByTestId('roll-said')).toContainText('Framed on the notes')
  await expect(page.getByTestId('roll-follow')).toHaveAttribute('aria-pressed', 'false')

  // Another tab and back: the roll is built again with the zoom it had.
  const kept = { rows: await rows(page), px: await perTick(page), tick: await scrollTick(page), y: await scrollY(page) }
  await page.getByTestId('panel-devices').click()
  await expect(roll(page)).toHaveCount(0)
  // The zoom in the tab bar goes with the roll.
  await expect(page.getByTestId('roll-zoom-in')).toHaveCount(0)
  await page.getByTestId('panel-piano-roll').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', String(NOTES.length))
  await expect(page.getByTestId('roll-zoom-in')).toBeVisible()
  await expect.poll(() => rows(page)).toBe(kept.rows)
  expect(await perTick(page)).toBeCloseTo(kept.px, 6)
  expect(await scrollTick(page)).toBeCloseTo(kept.tick, 3)
  expect(await scrollY(page)).toBe(kept.y)
  expect(seen.errors).toEqual([])
})

test('Fit to notes on an empty drum kit frames its sounds', async ({ page }) => {
  const seen = watch(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function', 'the dev server only')
  await page.getByTestId('add-track').click()
  await page.getByRole('menuitem', { name: 'Drums', exact: true }).click()
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect(page.getByTestId('roll-fit-notes')).toBeEnabled()
  // The shortest rows, then Fit: the sounds (36 to 46) are framed with rows taller than the shortest.
  for (let i = 0; i < 20 && (await page.getByTestId('roll-rows-shorter').isEnabled()); i++) await page.getByTestId('roll-rows-shorter').click()
  expect(await rows(page)).toBe(MIN_ROWS)
  await page.getByTestId('roll-fit-notes').click()
  await expect.poll(() => rows(page)).toBeGreaterThan(MIN_ROWS)
  const height = (await stageSize(page)).height
  for (const pitch of [36, 46]) {
    expect(await rowTop(page, pitch), `sound ${pitch}`).toBeGreaterThanOrEqual(RULER)
    expect((await rowTop(page, pitch)) + (await rows(page)), `sound ${pitch}`).toBeLessThanOrEqual(height)
  }
  await expect(page.getByTestId('roll-said')).toContainText('Framed on the notes')
  expect(seen.errors).toEqual([])
})

test('Fit to notes with no note moves nothing and says so', async ({ page }) => {
  await open(page)
  await run(page, {
    type: 'clip.notes.remove',
    clip: (await roll(page).getAttribute('data-clip'))!,
    notes: NOTES,
  })
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  const before = { rows: await rows(page), px: await perTick(page), y: await scrollY(page) }
  await page.getByTestId('roll-fit-notes').click()
  await expect(page.getByTestId('roll-said')).toContainText('No notes to frame')
  expect({ rows: await rows(page), px: await perTick(page), y: await scrollY(page) }).toEqual(before)
})

/** The ink of a note's pixels against the background of its row: how strongly a note at a velocity shows. */
async function strength(page: Page, tick: number, pitch: number) {
  const px = await perTick(page)
  const x = (tick - (await scrollTick(page))) * px + 10
  const top = await rowTop(page, pitch)
  const rowsNow = await rows(page)
  const background = await pixel(page, x + 130, top + rowsNow / 2)
  const away = (c: number[]) => Math.abs(c[0]! - background[0]) + Math.abs(c[1]! - background[1]) + Math.abs(c[2]! - background[2])
  // The column, from under the outline to above it.
  const column: number[] = []
  for (let y = Math.ceil(top) + 2; y <= Math.floor(top) + rowsNow - 2; y++) column.push(away(await pixel(page, x, y)))
  const bottom = column.at(-1)!
  return { bottom, dimmed: column.filter((v) => v < bottom - 6).length }
}

for (const theme of ['dark', 'light'] as const) {
  test(`three velocities 20 apart are read apart from the pixels of the notes, in the ${theme} theme`, async ({ page }) => {
    const seen = await open(page, { theme, tall: true })
    await page.mouse.move(5, 5)
    // Two frames: what the notes' arrival invalidated is drawn.
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    expect(await rows(page)).toBe(DEFAULT_ROWS)
    const [quiet, middle, loud] = [await strength(page, 0, 64), await strength(page, 0, 67), await strength(page, 0, 71)]
    // The louder the note, the stronger its bright part, and the less of its top is dimmed: two cues, each in order.
    expect(middle.bottom - quiet.bottom, 'bright part 60 to 80').toBeGreaterThan(8)
    expect(loud.bottom - middle.bottom, 'bright part 80 to 105').toBeGreaterThan(8)
    expect(quiet.dimmed, 'dimmed rows 60').toBeGreaterThan(middle.dimmed)
    expect(middle.dimmed, 'dimmed rows 80').toBeGreaterThan(loud.dimmed)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/roll-velocities-${theme}.png` })

    // The same order at taller rows, and on selected notes (drawn in the text colour, so the dimmed top is their cue).
    const dimmed = async () => [(await strength(page, 0, 64)).dimmed, (await strength(page, 0, 67)).dimmed, (await strength(page, 0, 71)).dimmed]
    const settle = () => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    // Fit to notes: the chord in sight at the tallest rows the stage allows.
    await page.getByTestId('roll-fit-notes').click()
    await page.mouse.move(5, 5)
    await settle()
    expect(await rows(page)).toBeGreaterThan(DEFAULT_ROWS)
    const taller = await dimmed()
    expect(taller[0], 'taller rows: 60 over 80').toBeGreaterThan(taller[1]!)
    expect(taller[1], 'taller rows: 80 over 105').toBeGreaterThan(taller[2]!)
    await page.getByTestId('roll-items').locator('[tabindex="0"]').focus()
    await page.keyboard.press('Control+a')
    await expect(roll(page)).toHaveAttribute('data-selected-count', '4')
    await page.mouse.move(5, 5)
    await settle()
    const selected = await dimmed()
    expect(selected[0], 'selected: 60 over 80').toBeGreaterThan(selected[1]!)
    expect(selected[1], 'selected: 80 over 105').toBeGreaterThan(selected[2]!)
    expect(seen.errors).toEqual([])
  })
}

const NAMES = {
  en: { time: 'Zoom of the time axis', rows: 'Height of the rows', whole: 'Whole clip', fit: 'Fit to notes', lane: 'Velocity' },
  fr: { time: 'Zoom de l’axe du temps', rows: 'Hauteur des rangées', whole: 'Tout le clip', fit: 'Ajuster aux notes', lane: 'Vélocité' },
} as const

/** The contrast of an element's text colour on the first background behind it that is not transparent. */
const contrast = (page: Page, testid: string) =>
  page.evaluate((id) => {
    const channels = (css: string) => (css.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number)
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const x = v / 255
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    const element = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
    const fg = channels(getComputedStyle(element).color)
    let holder: HTMLElement | null = element
    while (holder && (channels(getComputedStyle(holder).backgroundColor)[3] ?? 1) === 0) holder = holder.parentElement
    const bg = channels(getComputedStyle(holder ?? document.body).backgroundColor)
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return (x! + 0.05) / (y! + 0.05)
  }, testid)

for (const lang of ['en', 'fr'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    test(`the zoom texts are in ${lang === 'en' ? 'English' : 'French'} and read at 4.5:1, in the ${theme} theme`, async ({ page }) => {
      const seen = await open(page, { lang, theme })
      const t = NAMES[lang]
      await expect(page.getByTestId('panel-tools').getByRole('group', { name: t.time })).toBeVisible()
      await expect(roll(page).getByRole('group', { name: t.rows })).toBeVisible()
      await expect(page.getByTestId('roll-whole-clip')).toHaveText(t.whole)
      await expect(page.getByTestId('roll-fit-notes')).toHaveText(t.fit)
      await expect(page.getByTestId('roll-lane-caption')).toContainText(t.lane)
      // The letters of the buttons on their fill, and the lane's caption on its surface.
      for (const id of ['roll-whole-clip', 'roll-fit-notes', 'roll-zoom-in', 'roll-rows-taller'])
        expect(await contrast(page, id), id).toBeGreaterThanOrEqual(4.5)
      expect(await contrast(page, 'roll-lane-caption'), 'the lane caption').toBeGreaterThanOrEqual(4.5)
      expect(await contrast(page, 'roll-lane-rule'), 'the lane rule').toBeGreaterThanOrEqual(4.5)
      // The caption keeps its two lines inside the corner.
      const corner = (await page.getByTestId('roll-lane-caption').boundingBox())!
      const rule = (await page.getByTestId('roll-lane-rule').boundingBox())!
      expect(rule.y + rule.height).toBeLessThanOrEqual(corner.y + corner.height + 1)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/roll-zoom-${lang}-${theme}.png` })
      expect(seen.errors).toEqual([])
    })
  }
}
