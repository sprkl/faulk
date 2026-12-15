import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #201 (first slice): "Measure level" reads the peak and RMS of a range of bars without exporting a file. The range is the
// time selection (Shift+drag on the ruler); the arrangement's "…" menu and Alt+Shift+M run `project.measure_audio`, which
// renders the range offline with the mutes and solos as they are. The panel keeps the readings, so muting a track and
// measuring again gives the lead check: the second reading is quieter and says by how much. Real worklet, engine, export
// Worker and project core; nothing enters the history; the console stays clean.

test.use({ storageState: { cookies: [], origins: [] } })

const RULER = 28
const LANE = 44
const BAR = 3840
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
const done = (page: Page) => page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: unknown[] } }).__faulkHistory().undo.length)
type Block = { id: string; row: number; start: number; clip: string }
const blocks = async (page: Page): Promise<Block[]> => JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]')
const stage = (page: Page) => page.getByTestId('arr-stage')

/** A clip of one bar by a double click on a track's row, at a bar (counted from 0). */
async function clipAt(page: Page, row: number, barIndex: number): Promise<string> {
  const box = (await stage(page).boundingBox())!
  const ppt = Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const before = (await blocks(page)).length
  await page.mouse.dblclick(box.x + (barIndex * BAR + BAR / 2) * ppt, box.y + RULER + row * LANE + LANE / 2)
  await expect.poll(async () => (await blocks(page)).length).toBe(before + 1)
  return (await blocks(page)).find((b) => b.row === row && b.start === barIndex * BAR)!.clip
}

/** Shift+drag on the ruler from one bar boundary to another (counted from 0): a time selection. */
async function selectTime(page: Page, fromBar: number, toBar: number) {
  const box = (await stage(page).boundingBox())!
  const ppt = Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const y = box.y + RULER / 2
  await page.keyboard.down('Shift')
  await page.mouse.move(box.x + fromBar * BAR * ppt + 1, y)
  await page.mouse.down()
  await page.mouse.move(box.x + ((fromBar + toBar) / 2) * BAR * ppt, y, { steps: 4 })
  await page.mouse.move(box.x + toBar * BAR * ppt, y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
}

const notes = (pitch: number) => Array.from({ length: 8 }, (_, i) => ({ start: i * 480, pitch, length: 440, velocity: 110, cents: 0, chance: 100, repeat: 1 }))

const readings = (page: Page) => page.getByTestId('level-reading')
const rmsOf = async (page: Page, index: number) => Number(await readings(page).nth(index).getAttribute('data-rms'))

test('measures the selected bars, then again with a track muted: the panel compares the two', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  await page.getByTestId('add-track').click()
  await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
  await expect(page.getByTestId('track-header')).toHaveCount(2)
  await expect.poll(async () => Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))).toBeGreaterThan(0)

  // Bars 2 and 3 sound on both tracks: the synth plays a line, the drums a kick.
  for (const bar of [1, 2]) {
    await run(page, { type: 'clip.notes.add', clip: await clipAt(page, 0, bar), notes: notes(60) })
    await run(page, { type: 'clip.notes.add', clip: await clipAt(page, 1, bar), notes: notes(36) })
  }
  await selectTime(page, 1, 3)
  const entries = await done(page)

  // From the "…" menu.
  await page.getByTestId('arr-more').click()
  const entry = page.getByTestId('ctx-more-measure')
  await expect(entry).toHaveText('Measure level Alt+Shift+M')
  await entry.click()
  const panel = page.getByTestId('level-panel')
  await expect(panel).toBeVisible()
  await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
  await expect(readings(page).first()).toContainText('Bars 2–3')
  const full = await rmsOf(page, 0)
  expect(full).toBeGreaterThan(-60)
  expect(await done(page)).toBe(entries)

  // The synth muted, measured again with the key: the drums alone are quieter, and the panel says by how much.
  await page.getByTestId('arr-mute').first().click()
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(2, { timeout: 30_000 })
  await expect(readings(page).first()).toContainText('Bars 2–3')
  // Each reading says what it was measured with: the muted track named as its header names it.
  const muted = (await page.getByTestId('track-name').first().textContent())!.trim()
  expect(muted).not.toBe('')
  await expect(readings(page).first()).toContainText(`Muted: ${muted}`)
  await expect(readings(page).nth(1)).toContainText('All tracks')
  const without = await rmsOf(page, 0)
  expect(without).toBeLessThan(full - 0.5)
  const delta = (await readings(page).first().getByTestId('level-delta').textContent())!.trim()
  expect(delta).toMatch(/^−\d+\.\d$/)
  expect(Number(delta.replace('−', '-'))).toBeCloseTo(without - full, 0)
  // The mute is one entry of the history; the measures none.
  expect(await done(page)).toBe(entries + 1)

  // "Measure again" re-reads the newest range with the mute of the moment; Escape closes the panel, keeping nothing open.
  await page.getByTestId('arr-mute').first().click()
  await page.getByTestId('level-again').click()
  await expect(readings(page)).toHaveCount(3, { timeout: 30_000 })
  expect(await rmsOf(page, 0)).toBeCloseTo(full, 1)
  await page.getByTestId('level-again').focus()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()

  console.log(`measure-level: full ${full.toFixed(2)} dBFS RMS, synth muted ${without.toFixed(2)} dBFS RMS, delta ${delta}`)
  expect(errors).toEqual([])
})

// #1087: the range is chosen with the keyboard, the key works from the mixer, and an export asked during a measure waits for it.

/** A song of two tracks (a synth line and a drum kick) in bars 2 and 3, the engine started. */
async function twoTrackSong(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page
    .getByTestId('engine-state')
    .getByRole('button', { name: /Start audio|Démarrer l’audio/ })
    .click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  await page.getByTestId('add-track').click()
  await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
  await expect(page.getByTestId('track-header')).toHaveCount(2)
  await expect.poll(async () => Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))).toBeGreaterThan(0)
  for (const bar of [1, 2]) {
    await run(page, { type: 'clip.notes.add', clip: await clipAt(page, 0, bar), notes: notes(60) })
    await run(page, { type: 'clip.notes.add', clip: await clipAt(page, 1, bar), notes: notes(36) })
  }
}

test('measures a range typed with the keyboard, and the fields follow the song until they are typed over', async ({ page }) => {
  const { errors } = watch(page)
  await twoTrackSong(page)
  // Nothing selected, no loop: the fields start from the whole song (bars 1 to 3).
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
  await expect(readings(page).first()).toContainText('Bars 1–3')
  await expect(page.getByTestId('level-from')).toHaveValue('1')
  await expect(page.getByTestId('level-to')).toHaveValue('3')
  // Typed: bars 3 to 3, measured by Enter in the field.
  await page.getByTestId('level-from').fill('3')
  await page.getByTestId('level-to').fill('3')
  await page.getByTestId('level-to').press('Enter')
  await expect(readings(page)).toHaveCount(2, { timeout: 30_000 })
  await expect(readings(page).first()).toContainText('Bar 3')
  expect(await rmsOf(page, 0)).toBeGreaterThan(-60)
  // Alt+Shift+M from the field measures the typed bars again.
  await page.getByTestId('level-from').focus()
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(3, { timeout: 30_000 })
  await expect(readings(page).first()).toContainText('Bar 3')
  // Bars that are not a range are said, and nothing is measured.
  await page.getByTestId('level-from').fill('5')
  await page.getByTestId('level-to').fill('2')
  await expect(page.getByTestId('level-measure')).toBeDisabled()
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(page.getByTestId('level-status')).toContainText('whole bars')
  await expect(readings(page)).toHaveCount(3)
  // A time selection on the ruler takes the fields back.
  await selectTime(page, 1, 2)
  await expect(page.getByTestId('level-from')).toHaveValue('2')
  await expect(page.getByTestId('level-to')).toHaveValue('2')
  expect(errors).toEqual([])
})

test('Alt+Shift+M measures from the mixer, with the bars typed before and the tracks as muted there', async ({ page }) => {
  const { errors } = watch(page)
  await twoTrackSong(page)
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
  await page.getByTestId('level-from').fill('2')
  await page.getByTestId('level-to').fill('3')
  await page.getByTestId('nav-mixer').click()
  await expect(page.getByTestId('mixer-name').first()).toBeVisible()
  await expect(page.getByTestId('arrangement')).toHaveCount(0)
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(2, { timeout: 30_000 })
  await expect(readings(page).first()).toContainText('Bars 2–3')
  await expect(page.getByTestId('level-from')).toHaveValue('2')
  // #1186: the panel floats over the right of the page, and the mixer leaves that width free: the master strip is not under it.
  const panelBox = (await page.getByTestId('level-panel').boundingBox())!
  const masterBox = (await page.getByTestId('mixer-master').boundingBox())!
  expect(masterBox.x + masterBox.width).toBeLessThanOrEqual(panelBox.x)
  await page.getByTestId('level-close').click()
  const freed = (await page.getByTestId('mixer-master').boundingBox())!
  expect(freed.x).toBeGreaterThan(masterBox.x)
  expect(errors).toEqual([])
})

// #1186: the readings copy as plain text, one line each.
test('copies the readings as text', async ({ page, context }) => {
  const { errors } = watch(page)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await twoTrackSong(page)
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
  await page.getByTestId('level-without').click()
  await expect(readings(page)).toHaveCount(3, { timeout: 30_000 })
  await page.getByTestId('level-copy').click()
  await expect(page.getByTestId('level-status')).toContainText('Copied 3 readings')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  const lines = text.replaceAll(String.fromCharCode(13), '').split(String.fromCharCode(10))
  expect(lines).toHaveLength(3)
  expect(lines[0]).toMatch(/^Bars? .* · Without: .* · peak .* dBFS · RMS .* dBFS · Δ RMS .* dB vs All tracks, Bars? /)
  expect(lines[1]).toMatch(/^Bars? .* · All tracks · peak .* dBFS · RMS .* dBFS/)
  expect(lines[2]).toMatch(/^Bars? .* · All tracks · peak .* dBFS · RMS .* dBFS$/)
  expect(errors).toEqual([])
})

test('an export asked during a measure waits for it, says so, then writes the file', async ({ page }) => {
  const { errors } = watch(page)
  // No save dialog (a download): the click that started the export is not needed again once the measure is done.
  await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }))
  await twoTrackSong(page)
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
  // A long range, so that the measure still runs when the export is asked.
  await page.getByTestId('level-from').fill('1')
  await page.getByTestId('level-to').fill('40')
  await page.getByTestId('level-measure').click()
  await expect(page.getByTestId('level-cancel')).toBeVisible()
  await page.getByTestId('project-menu').click()
  await page.getByTestId('menu-export').click()
  const exportDialog = page.getByTestId('export-dialog')
  await expect(exportDialog).toBeVisible()
  await page.evaluate(() => {
    const w = window as unknown as { __phases: string[] }
    w.__phases = []
    const dialog = document.querySelector('[data-testid="export-dialog"]')!
    const note = () => w.__phases.push(dialog.getAttribute('data-phase') ?? '')
    new MutationObserver(note).observe(dialog, { attributes: true, attributeFilter: ['data-phase'] })
    note()
  })
  const download = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByTestId('export-start').click()
  await expect(exportDialog).toHaveAttribute('data-phase', 'waiting')
  await expect(page.getByTestId('export-status')).toContainText('is rendering')
  // The measure ends, the export goes on by itself.
  await expect(readings(page)).toHaveCount(2, { timeout: 60_000 })
  await expect(exportDialog).toHaveAttribute('data-phase', 'done', { timeout: 60_000 })
  expect((await download).suggestedFilename()).toMatch(/\.wav$/)
  const phases = await page.evaluate(() => (window as unknown as { __phases: string[] }).__phases)
  expect(phases).toContain('waiting')
  expect(phases).not.toContain('failed')
  expect(errors).toEqual([])
})

// #1139: the panel keeps every reading, names what each gap is compared with, and measures "without a track" without touching the mixer.
const WORDS = {
  en: { all: 'All tracks', without: 'Without: ', vs: 'vs All tracks, Bars 2–3', bars: 'Bars 2–3' },
  fr: { all: 'Toutes les pistes', without: 'Sans : ', vs: 'vs Toutes les pistes, Mesures 2–3', bars: 'Mesures 2–3' },
} as const

for (const lang of ['en', 'fr'] as const) {
  test(`keeps all the readings and measures without a track, in ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    if (lang !== 'en') await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
    const words = WORDS[lang]
    await twoTrackSong(page)
    const entries = await done(page)
    await page.keyboard.press('Alt+Shift+KeyM')
    await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
    await page.getByTestId('level-from').fill('2')
    await page.getByTestId('level-to').fill('3')

    // Without the first track: its name from the track list, nothing muted, nothing in the history.
    const lead = (await page.getByTestId('track-name').first().textContent())!.trim()
    await expect(page.getByTestId('level-without-track')).toContainText(lead)
    await page.getByTestId('level-without').click()
    await expect(readings(page)).toHaveCount(3, { timeout: 30_000 })
    const [without, full] = [readings(page).nth(0), readings(page).nth(1)]
    await expect(full).toContainText(words.bars)
    await expect(full).toContainText(words.all)
    await expect(without).toContainText(`${words.without}${lead}`)
    await expect(without.getByTestId('level-reference')).toHaveText(words.vs)
    const gap = Number((await without.getByTestId('level-delta').textContent())!.trim().replace('−', '-'))
    expect(gap).toBeLessThan(-0.5)
    // The shown gap is the difference of the two RMS, rounded to a tenth.
    expect(Math.abs(gap - ((await rmsOf(page, 0)) - (await rmsOf(page, 1))))).toBeLessThan(0.06)
    for (const mute of await page.getByTestId('arr-mute').all()) await expect(mute).toHaveAttribute('aria-pressed', 'false')
    expect(await done(page)).toBe(entries)

    // An all-tracks reading of the same bars is compared with the last all-tracks one, not with the "without" reading.
    await page.getByTestId('level-measure').click()
    await expect(readings(page)).toHaveCount(4, { timeout: 30_000 })
    await expect(readings(page).first().getByTestId('level-reference')).toHaveText(words.vs)
    expect(Number((await readings(page).first().getByTestId('level-delta').textContent())!.trim().replace('−', '-'))).toBeCloseTo(0, 1)

    // Every reading stays: past eight, the list scrolls inside the panel and the fields stay in reach.
    for (let i = 0; i < 6; i++) {
      await page.getByTestId('level-measure').click()
      await expect(readings(page)).toHaveCount(5 + i, { timeout: 30_000 })
    }
    await page.getByTestId('level-without').click()
    await expect(readings(page)).toHaveCount(12, { timeout: 30_000 })
    await expect(page.getByTestId('level-measure')).toBeInViewport()
    // A short window: the panel scrolls as a whole, so the fields and both buttons stay reachable.
    await page.setViewportSize({ width: 1000, height: 420 })
    for (const id of ['level-from', 'level-measure', 'level-without', 'level-clear']) {
      await page.getByTestId(id).scrollIntoViewIfNeeded()
      await expect(page.getByTestId(id)).toBeInViewport()
    }
    const panelBox = (await page.getByTestId('level-panel').boundingBox())!
    expect(panelBox.y).toBeGreaterThanOrEqual(0)
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(420)
    await page.getByTestId('level-clear').click()
    await expect(readings(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

// #1191: the panel floats over the bottom right, and every view leaves its width free: the arrangement's right edge and the piano roll's
// toolbar (with the step entry's "letters" witness) are not under it, and the main area does not overflow (#1178).
test('every view leaves the level panel its width: arrangement, piano roll; below 761 px it overlays', async ({ page }) => {
  const { errors } = watch(page)
  await twoTrackSong(page)
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
  const panelX = async () => (await page.getByTestId('level-panel').boundingBox())!.x
  const overflow = () =>
    page.evaluate(() => {
      const m = document.querySelector('main.main') as HTMLElement
      return [m.scrollWidth - m.clientWidth, m.scrollHeight - m.clientHeight]
    })
  const stageBox = (await stage(page).boundingBox())!
  expect(stageBox.x + stageBox.width).toBeLessThanOrEqual(await panelX())
  expect(await overflow()).toEqual([0, 0])
  // The piano roll with the step entry on: its witness is left of the panel.
  await page.getByTestId('panel-piano-roll').click()
  await expect(page.getByTestId('piano-roll')).toBeVisible()
  const step = page.getByTestId('roll-step-entry')
  if ((await step.getAttribute('aria-pressed')) !== 'true') await step.click()
  const letters = (await page.getByTestId('roll-letters').boundingBox())!
  expect(letters.x + letters.width).toBeLessThanOrEqual(await panelX())
  const bottom = (await page.getByTestId('bottom-panel').boundingBox())!
  expect(bottom.x + bottom.width).toBeLessThanOrEqual(await panelX())
  expect(await overflow()).toEqual([0, 0])
  // Every other view: the main area and the bottom panel end at the panel's left edge.
  for (const id of ['clips', 'devices', 'history', 'keyboard']) {
    await page.getByTestId(`panel-${id}`).click()
    const box = (await page.getByTestId('bottom-panel').boundingBox())!
    expect(box.x + box.width, id).toBeLessThanOrEqual(await panelX())
  }
  await page.getByTestId('nav-grid').click()
  const mainBox = (await page.locator('main.main').boundingBox())!
  expect(mainBox.x + mainBox.width).toBeLessThanOrEqual(await panelX())
  expect(await overflow()).toEqual([0, 0])
  await page.getByTestId('nav-arrangement').click()
  // Closed: the width comes back.
  await page.getByTestId('level-close').click()
  const freed = (await page.getByTestId('bottom-panel').boundingBox())!
  expect(freed.width).toBeGreaterThan(bottom.width)
  // At 760 px (one column) the panel overlays and nothing is reserved (the 480 px rule is the next test).
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(page.getByTestId('level-panel')).toBeVisible()
  await page.setViewportSize({ width: 760, height: 900 })
  await expect(page.getByTestId('level-panel')).toBeVisible()
  const narrow = (await page.locator('main.main').boundingBox())!
  expect(narrow.width).toBeGreaterThan(700)
  expect(errors).toEqual([])
})

// #1201: the panel reserves its width only while the main area keeps at least 480 px; otherwise it overlays. The room is the real one (track list and
// device browser included) and is computed again when the window resizes and when the browser opens or closes. No scrollbar loop (#1178).
test('the level panel reserves its width only while the main area keeps 480 px, else it overlays', async ({ page }) => {
  const { errors } = watch(page)
  await twoTrackSong(page)
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
  const main = page.locator('main.main')
  const mainWidth = async () => (await main.boundingBox())!.width
  const panelX = async () => (await page.getByTestId('level-panel').boundingBox())!.x
  const overflow = () =>
    page.evaluate(() => {
      const m = document.querySelector('main.main') as HTMLElement
      return [m.scrollWidth - m.clientWidth, m.scrollHeight - m.clientHeight]
    })
  const reserved = () => page.locator('main.main').locator('xpath=..').getAttribute('data-level')
  const toggle = page.getByTestId('browser-toggle')
  const endsBeforePanel = async (label: string) => {
    const box = (await main.boundingBox())!
    expect(box.x + box.width, label).toBeLessThanOrEqual(await panelX())
  }
  // 1440 px, browser closed, then open (496 px left beside the panel): both keep 480 px, so the panel reserves its width.
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(reserved).not.toBeNull()
  expect(await mainWidth()).toBeGreaterThanOrEqual(480)
  await endsBeforePanel('1440 closed')
  await toggle.click()
  await expect(page.getByTestId('browser-panel')).toBeVisible()
  await expect.poll(reserved).not.toBeNull()
  expect(await mainWidth()).toBeGreaterThanOrEqual(480)
  await endsBeforePanel('1440 open')
  expect(await overflow()).toEqual([0, 0])
  // 1300 px with the browser open would leave 356 px: the panel overlays and the area keeps its width. Closing the browser reserves again.
  await page.setViewportSize({ width: 1300, height: 900 })
  await expect.poll(reserved).toBeNull()
  expect(await mainWidth()).toBeGreaterThanOrEqual(480)
  expect(await overflow()).toEqual([0, 0])
  await toggle.click()
  await expect(page.getByTestId('browser-panel')).toHaveCount(0)
  await expect.poll(reserved).not.toBeNull()
  expect(await mainWidth()).toBeGreaterThanOrEqual(480)
  await endsBeforePanel('1300 closed')
  // The exact boundary, browser closed: 272 + 376 + 480 = 1128 px reserves, one pixel less overlays; with the browser open it is 1424 px.
  await page.setViewportSize({ width: 1128, height: 900 })
  await expect.poll(reserved).not.toBeNull()
  expect(await mainWidth()).toBeGreaterThanOrEqual(480)
  await page.setViewportSize({ width: 1127, height: 900 })
  await expect.poll(reserved).toBeNull()
  await toggle.click()
  await page.setViewportSize({ width: 1424, height: 900 })
  await expect.poll(reserved).not.toBeNull()
  expect(await mainWidth()).toBeGreaterThanOrEqual(480)
  await page.setViewportSize({ width: 1423, height: 900 })
  await expect.poll(reserved).toBeNull()
  await toggle.click()
  await expect(page.getByTestId('browser-panel')).toHaveCount(0)
  // 1000 and 761 px: 352 and 113 px would be left, so the panel overlays and nothing overflows.
  for (const width of [1000, 761]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(reserved, `${width}px`).toBeNull()
    expect(await overflow(), `${width}px`).toEqual([0, 0])
    await expect(page.getByTestId('level-panel')).toBeVisible()
  }
  // Widening brings the reservation back.
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(reserved).not.toBeNull()
  expect(await mainWidth()).toBeGreaterThanOrEqual(480)
  expect(errors).toEqual([])
})
