import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// PN-2 (#83): advanced editing of the piano roll in a real browser: quantize with a strength,
// transpose, duplicate, copy, cut and paste, by the toolbar and by the keyboard. Each action is one
// command and one history entry. The notes are read back from the roll's data attributes.

const ROW = 16
const RULER = 28

interface Note {
  start: number
  pitch: number
  length: number
  velocity: number
}

const roll = (page: Page) => page.getByTestId('piano-roll')
const stage = (page: Page) => page.getByTestId('roll-stage')
const notes = async (page: Page): Promise<Note[]> => JSON.parse((await roll(page).getAttribute('data-notes')) ?? '[]')
const starts = async (page: Page) => (await notes(page)).map((n) => n.start)
const pitches = async (page: Page) => (await notes(page)).map((n) => n.pitch)
const num = async (page: Page, testid: string, attribute: string) => Number(await page.getByTestId(testid).getAttribute(attribute))

async function spot(page: Page) {
  const box = (await stage(page).boundingBox())!
  const ppt = await num(page, 'timegrid', 'data-px-per-tick')
  const scrollY = await num(page, 'roll-stage', 'data-scroll-y')
  return { x: (tick: number) => box.x + tick * ppt, y: (pitch: number) => box.y + RULER + (127 - pitch) * ROW - scrollY + ROW / 2 }
}

async function openRoll(page: Page, lang?: 'fr') {
  const seen = watch(page)
  const warnings: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text())
  })
  if (lang) await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.setViewportSize({ width: 1400, height: 960 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect.poll(async () => Number(await page.getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  return { seen, warnings }
}

/** The start `clip.notes.quantize` gives, written again here from the definition (nearest line, halfway later, share rounded away from zero). */
function expected(start: number, grid: number, strength: number, length: number, clip: number) {
  const nearest = Math.floor((start + grid / 2) / grid) * grid
  const scaled = (nearest - start) * strength
  const share = Math.floor((Math.abs(scaled) + 50) / 100)
  return Math.min(Math.max(0, start + (scaled < 0 ? -share : share)), clip - length)
}

const focusGrid = (page: Page) => page.getByTestId('timegrid').focus()

test('piano roll: quantizes with a strength, transposes, duplicates, copies, cuts and pastes, each as one history entry', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen, warnings } = await openRoll(page)
  await page.getByTestId('roll-snap').selectOption('off')

  // Three notes off the grid (snap off: a click draws at the tick under the pointer).
  const g = await spot(page)
  await page.mouse.click(g.x(130), g.y(60))
  await page.mouse.click(g.x(1000), g.y(62))
  await page.mouse.click(g.x(2100), g.y(64))
  const drawn = await notes(page)
  expect(drawn).toHaveLength(3)
  const original = drawn.map((n) => n.start)
  expect(original.every((s) => s % 960 !== 0)).toBe(true)

  // Quantize with no selection takes every note (the last drawn note is selected: Escape clears it); half strength moves each half of the way.
  await focusGrid(page)
  await page.keyboard.press('Escape')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
  await page.getByTestId('roll-quantize-grid').selectOption('quarter')
  await page.getByTestId('roll-quantize-strength').fill('50')
  await page.getByTestId('roll-quantize-strength').blur()
  const stageTop = (await stage(page).boundingBox())!.y
  await page.getByTestId('roll-quantize').click()
  const half = original.map((s, i) => expected(s, 960, 50, drawn[i]!.length, 3840))
  await expect.poll(() => starts(page)).toEqual(half)
  // What the quantize says floats under its field: the toolbar keeps its lines and the grid does not move (#623).
  await expect(page.getByTestId('roll-quantize-said')).toBeVisible()
  expect((await stage(page).boundingBox())!.y).toBe(stageTop)
  // One undo takes the whole quantize back.
  await page.keyboard.press('Control+z')
  await expect.poll(() => starts(page)).toEqual(original)

  // Strength 0 changes nothing and records nothing: the undo below still reaches the previous entry.
  await page.getByTestId('roll-quantize-strength').fill('0')
  await page.getByTestId('roll-quantize-strength').blur()
  await page.getByTestId('roll-quantize').click()
  expect(await starts(page)).toEqual(original)
  await page.getByTestId('roll-quantize-strength').fill('100')
  await page.getByTestId('roll-quantize-strength').blur()
  await page.getByTestId('roll-quantize').click()
  const full = original.map((s, i) => expected(s, 960, 100, drawn[i]!.length, 3840))
  await expect.poll(() => starts(page)).toEqual(full)
  expect(full.every((s) => s % 960 === 0)).toBe(true)

  // Transpose by the keyboard: the grid is focused, all notes selected. Alt+Up is a semitone, Alt+Shift an octave.
  await focusGrid(page)
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '3')
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(() => pitches(page)).toEqual([61, 63, 65])
  await page.keyboard.press('Alt+Shift+ArrowDown')
  await expect.poll(() => pitches(page)).toEqual([49, 51, 53])
  await page.keyboard.press('Control+z')
  await expect.poll(() => pitches(page)).toEqual([61, 63, 65])
  await page.keyboard.press('Control+z')
  await expect.poll(() => pitches(page)).toEqual([60, 62, 64])
  // The buttons do the same (an undo leaves the selection on notes that are gone: select again).
  await focusGrid(page)
  await page.keyboard.press('Control+a')
  await page.getByTestId('roll-transpose-up').click()
  await expect.poll(() => pitches(page)).toEqual([61, 63, 65])
  await page.getByTestId('roll-transpose-down').click()
  await expect.poll(() => pitches(page)).toEqual([60, 62, 64])
  // Past the top of the keyboard nothing is sent: the notes stay.
  await focusGrid(page)
  for (let i = 0; i < 4; i++) await page.keyboard.press('Alt+Shift+ArrowUp')
  await expect.poll(() => pitches(page)).toEqual([108, 110, 112])
  await page.keyboard.press('Alt+Shift+ArrowUp')
  await expect.poll(() => pitches(page)).toEqual([120, 122, 124])
  await page.keyboard.press('Alt+Shift+ArrowUp')
  expect(await pitches(page)).toEqual([120, 122, 124])
  for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z')
  await expect.poll(() => pitches(page)).toEqual([60, 62, 64])

  // Duplicate the selection: the copies follow it, and the clip grows by whole bars when they do not fit, in one entry.
  const before = await notes(page)
  await focusGrid(page)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+d')
  await expect(roll(page)).toHaveAttribute('data-clip-length', '7680')
  await expect(roll(page)).toHaveAttribute('data-note-count', '6')
  // The copies go a whole bar later (the notes are all in the first bar).
  const span = 3840
  expect(await starts(page)).toEqual([...before.map((n) => n.start), ...before.map((n) => n.start + span)].sort((a, b) => a - b))
  await expect(roll(page)).toHaveAttribute('data-selected-count', '3')
  await page.keyboard.press('Control+z')
  await expect(roll(page)).toHaveAttribute('data-clip-length', '3840')
  await expect(roll(page)).toHaveAttribute('data-note-count', '3')
  // A single note is copied a whole bar later too, so the one-bar clip grows; the button does the same as the key.
  await page.getByTestId('roll-tool-select').click()
  await page.mouse.click(g.x(full[0]! + 20), g.y(60))
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  await page.getByTestId('roll-duplicate').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '4')
  await expect(roll(page)).toHaveAttribute('data-clip-length', '7680')
  await page.keyboard.press('Control+z')
  await expect(roll(page)).toHaveAttribute('data-note-count', '3')
  await expect(roll(page)).toHaveAttribute('data-clip-length', '3840')

  // Copy, then paste: the copy lands at the start of the clip (no play position), the selection is the pasted note.
  await page.mouse.click(g.x(full[2]! + 20), g.y(64))
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  await focusGrid(page)
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(() => pitches(page)).toEqual([60, 62, 65])
  await page.keyboard.press('Control+v')
  await expect(roll(page)).toHaveAttribute('data-note-count', '4')
  expect((await notes(page)).some((n) => n.start === 0 && n.pitch === 64)).toBe(true)
  await page.keyboard.press('Control+z')
  await expect(roll(page)).toHaveAttribute('data-note-count', '3')
  // Cut removes the note and keeps it for a paste.
  await page.mouse.click(g.x(full[1]! + 20), g.y(62))
  await focusGrid(page)
  await page.keyboard.press('Control+x')
  await expect(roll(page)).toHaveAttribute('data-note-count', '2')
  await page.keyboard.press('Control+v')
  await expect(roll(page)).toHaveAttribute('data-note-count', '3')
  expect((await notes(page)).some((n) => n.start === 0 && n.pitch === 62)).toBe(true)

  // The keys of the roll never reach the transport: Space still belongs to it, and no note was played by these shortcuts.
  expect(seen.errors).toEqual([])
  expect(warnings).toEqual([])
})

test('piano roll: the editing controls speak French', async ({ page }) => {
  const { seen } = await openRoll(page, 'fr')
  await expect(page.getByTestId('roll-quantize')).toHaveText('Quantifier')
  await expect(page.getByTestId('roll-duplicate')).toHaveText('Dupliquer')
  await expect(page.getByTestId('roll-quantize-grid')).toHaveAccessibleName('Grille de quantification')
  await expect(page.getByTestId('roll-quantize-strength')).toHaveAccessibleName('Force de la quantification en pourcent')
  await expect(page.getByTestId('roll-transpose-up')).toHaveAccessibleName('Transposer d’un demi-ton vers le haut')
  await expect(page.getByTestId('roll-quantize-grid').locator('option').last()).toHaveText('1/16 triolet')
  await expect(page.getByTestId('roll-draw-length')).toHaveAccessibleName('Longueur des notes dessinées')
  await expect(page.getByTestId('roll-draw-length').locator('option:checked')).toHaveText('Magnétisme')
  await expect(page.getByTestId('roll-draw-length').locator('option').last()).toHaveText('4 mesures')
  // #711: the snap's triplets, named as the quantize grid names them, and the Length field's.
  await expect(page.getByTestId('roll-snap').locator('option').last()).toHaveText('1/16 triolet')
  await expect(page.getByTestId('roll-draw-length').locator('option[value="eighth-triplet"]')).toHaveText('Triolet de croches')
  await expect(page.getByTestId('roll-quantize')).toBeDisabled()
  expect(seen.errors).toEqual([])
})

test('piano roll: the editing controls speak English', async ({ page }) => {
  const { seen } = await openRoll(page)
  await expect(page.getByTestId('roll-quantize')).toHaveText('Quantize')
  await expect(page.getByTestId('roll-duplicate')).toHaveText('Duplicate')
  await expect(page.getByTestId('roll-quantize-grid').locator('option').last()).toHaveText('1/16 triplet')
  await expect(page.getByTestId('roll-draw-length')).toHaveAccessibleName('Length of drawn notes')
  await expect(page.getByTestId('roll-draw-length').locator('option:checked')).toHaveText('Snap')
  await expect(page.getByTestId('roll-draw-length').locator('option').last()).toHaveText('4 bars')
  await expect(page.getByTestId('roll-duplicate')).toBeDisabled()
  expect(seen.errors).toEqual([])
})

// #397: the mouse gestures of the roll. At the default zoom the ruler's Auto step is a 32nd; drawing stops at a sixteenth.
test('piano roll: Auto draws on a sixteenth at least, duplicate goes whole bars later, Ctrl+A selects the notes without the page text', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen, warnings } = await openRoll(page)
  await expect(page.getByTestId('roll-snap')).toHaveValue('auto')
  const sixteenth = 240
  const g = await spot(page)

  // A click puts a note on the step, one step long, not a sliver of the finest grid.
  await page.mouse.click(g.x(100), g.y(60))
  expect(await notes(page)).toEqual([{ start: 0, pitch: 60, length: sixteenth, velocity: 100 }])
  // A drag is rounded to the step.
  await page.mouse.move(g.x(1000), g.y(62))
  await page.mouse.down()
  await page.mouse.move(g.x(1300), g.y(62), { steps: 4 })
  await page.mouse.move(g.x(1700), g.y(62), { steps: 4 })
  await page.mouse.up()
  const dragged = (await notes(page)).find((n) => n.pitch === 62)!
  expect(dragged.start % sixteenth).toBe(0)
  expect(dragged.length % sixteenth).toBe(0)
  expect(dragged.length).toBeGreaterThanOrEqual(sixteenth)
  const total = (await notes(page)).length

  // Duplicate: a selection inside the first bar is copied to the second bar, whatever its span.
  await page.getByTestId('roll-tool-select').click()
  await page.mouse.click(g.x(100), g.y(60))
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  await page.getByTestId('roll-duplicate').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', String(total + 1))
  expect(await starts(page)).toContain(3840)
  await expect(roll(page)).toHaveAttribute('data-clip-length', '7680')

  // Ctrl+A with the focus on the toolbar (the "Select" button just clicked), not on the grid: every note is selected
  // and no page text is. Ctrl+D then duplicates the selection from there too.
  await focusGrid(page)
  await page.keyboard.press('Escape')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
  await page.getByTestId('roll-tool-select').click()
  await expect(page.getByTestId('roll-tool-select')).toBeFocused()
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', String(total + 1))
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')
  await page.keyboard.press('Control+d')
  await expect(roll(page)).toHaveAttribute('data-note-count', String(2 * (total + 1)))
  await page.keyboard.press('Control+z')
  await expect(roll(page)).toHaveAttribute('data-note-count', String(total + 1))
  // The same with nothing focused (the page body).
  await focusGrid(page)
  await page.keyboard.press('Escape')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', String(total + 1))
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')

  // In a text field Ctrl+A stays the field's own: the notes are not selected.
  await focusGrid(page)
  await page.keyboard.press('Escape')
  await page.getByTestId('roll-quantize-strength').focus()
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
  expect(seen.errors).toEqual([])
  expect(warnings).toEqual([])
})

test('piano roll: Q quantizes the selection or the whole clip, says how many notes moved, one history entry each, and the button and the menu show the key', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { seen, warnings } = await openRoll(page)
  await page.getByTestId('roll-snap').selectOption('off')
  await page.getByTestId('roll-quantize-grid').selectOption('quarter')
  const g = await spot(page)
  await page.mouse.click(g.x(130), g.y(60))
  await page.mouse.click(g.x(1100), g.y(62))
  await page.mouse.click(g.x(2100), g.y(64))
  const drawn = (await starts(page)).slice().sort((a, b) => a - b)
  expect(drawn).toHaveLength(3)

  // The key is on the button's tooltip.
  await expect(page.getByTestId('roll-quantize')).toHaveAttribute('title', /\(Q\)/)

  // Partial selection: only the chosen note moves, one entry, and the count is shown.
  await focusGrid(page)
  await page.keyboard.press('Escape')
  await page.mouse.click(g.x(1100 + 10), g.y(62))
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  await focusGrid(page)
  await page.keyboard.press('KeyQ')
  await expect.poll(async () => (await starts(page)).slice().sort((a, b) => a - b)).not.toEqual(drawn)
  await expect(page.getByTestId('roll-quantize-said')).toContainText(/1/)
  const after = (await starts(page)).slice().sort((a, b) => a - b)
  expect(after.filter((s) => s % 960 === 0)).toHaveLength(1)
  expect(after).toContain(130)
  expect(after).toContain(2100)

  // Again: the note is on the grid already, nothing is sent, and it says so.
  await page.keyboard.press('KeyQ')
  await expect(page.getByTestId('roll-quantize-said')).toContainText(/Already on the grid|Déjà sur la grille/)
  expect((await starts(page)).slice().sort((a, b) => a - b)).toEqual(after)

  // Undo takes it back whole: one entry.
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await starts(page)).slice().sort((a, b) => a - b)).toEqual(drawn)

  // No selection: every note, and one undo takes all three back (one history entry).
  await page.keyboard.press('Escape')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
  await page.keyboard.press('KeyQ')
  await expect.poll(async () => (await starts(page)).every((s) => s % 960 === 0)).toBe(true)
  await expect(page.getByTestId('roll-quantize-said')).toContainText(/3/)
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await starts(page)).slice().sort((a, b) => a - b)).toEqual(drawn)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(async () => (await starts(page)).every((s) => s % 960 === 0)).toBe(true)

  // The menu: the entry shows the key.
  await page.mouse.click(g.x(2500), g.y(64), { button: 'right' })
  await expect(page.getByTestId('ctx-quantize')).toContainText('Q')
  await page.keyboard.press('Escape')

  // Q with the focus in a field types, it does not quantize: undo first so that notes are off the grid, then press Q in the field.
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await starts(page)).slice().sort((a, b) => a - b)).toEqual(drawn)
  await page.getByTestId('roll-quantize-strength').focus()
  await page.keyboard.press('KeyQ')
  await page.waitForTimeout(300)
  expect((await starts(page)).slice().sort((a, b) => a - b)).toEqual(drawn)
  await expect(page.getByTestId('roll-quantize-said')).toHaveCount(0)

  expect(seen.errors).toEqual([])
  expect(warnings).toEqual([])
})

test('piano roll: on an AZERTY layout the quantize key is labelled with the character on it, in the tooltip, the menu and the shortcut list, and it still works by position', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => {
    const layout = new Map([['KeyQ', 'a']])
    Object.defineProperty(navigator, 'keyboard', {
      configurable: true,
      value: { getLayoutMap: () => Promise.resolve(layout), addEventListener: () => {}, removeEventListener: () => {} },
    })
  })
  const { seen } = await openRoll(page)
  await page.getByTestId('roll-snap').selectOption('off')
  await page.getByTestId('roll-quantize-grid').selectOption('quarter')
  const g = await spot(page)
  await page.mouse.click(g.x(130), g.y(60))
  await expect(page.getByTestId('roll-quantize')).toHaveAttribute('title', /\(A\)$/)
  await expect(page.getByTestId('roll-quantize')).toHaveAttribute('aria-keyshortcuts', 'A')
  await page.mouse.click(g.x(150), g.y(60), { button: 'right' })
  await expect(page.getByTestId('ctx-quantize')).toContainText('A')
  await page.keyboard.press('Escape')
  // The key by position still quantizes.
  await focusGrid(page)
  await page.keyboard.press('KeyQ')
  await expect.poll(async () => starts(page)).toEqual([0])
  // The shortcut list writes it the same way.
  await page.keyboard.press('?')
  const line = page.getByRole('dialog').locator('li', { hasText: /Quantize|Quantifier/ })
  await expect(line.locator('kbd')).toHaveText('A')
  expect(seen.errors).toEqual([])
})

// #529: the shortcut list says what the arrows do, and the transposition it lists works on the selection, one entry per gesture.
test('piano roll: Alt+Up and Alt+Down transpose the selection (Alt+Shift: an octave), plain arrows only move between notes, and the list says so', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { seen } = await openRoll(page)
  const g = await spot(page)
  await page.mouse.click(g.x(100), g.y(60))
  await page.mouse.click(g.x(1000), g.y(64))
  await focusGrid(page)
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '2')

  // Plain Up and Shift+Up do not transpose.
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Shift+ArrowUp')
  await page.waitForTimeout(400)
  expect(await pitches(page)).toEqual([60, 64])

  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(() => pitches(page)).toEqual([61, 65])
  await page.keyboard.press('Alt+Shift+ArrowDown')
  await expect.poll(() => pitches(page)).toEqual([49, 53])
  // One history entry per gesture: one undo takes one gesture back.
  await page.keyboard.press('Control+z')
  await expect.poll(() => pitches(page)).toEqual([61, 65])
  await page.keyboard.press('Control+z')
  await expect.poll(() => pitches(page)).toEqual([60, 64])

  // From a note's cell and from the free cursor too.
  await page.keyboard.press('Control+a')
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect.poll(() => pitches(page)).toEqual([59, 63])
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('roll-cursor')).toBeFocused()
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(() => pitches(page)).toEqual([60, 64])
  // Each of those was one entry: two undos take both back.
  await page.keyboard.press('Control+z')
  await expect.poll(() => pitches(page)).toEqual([59, 63])
  await page.keyboard.press('Control+z')
  await expect.poll(() => pitches(page)).toEqual([60, 64])

  // The list and the gesture agree.
  await page.keyboard.press('?')
  const dialog = page.getByRole('dialog')
  const transpose = dialog.locator('li', { hasText: /Transpose the selected notes by a semitone/ })
  await expect(transpose.locator('kbd')).toHaveText(['Alt', '↑', 'Alt', '↓', 'Alt', 'Shift', '↑', 'Alt', 'Shift', '↓'])
  const step = dialog.locator('li', { hasText: /previous or next note in time/ })
  await expect(step.locator('kbd')).toHaveText(['←', '→', '↑', '↓', 'Shift', '←', 'Shift', '→', 'Shift', '↑', 'Shift', '↓'])
  await expect(dialog.locator('li', { hasText: /Move the selected notes by the drawing step/ }).locator('kbd')).toHaveText(['Alt', '←', 'Alt', '→'])
  expect(seen.errors).toEqual([])
})

// #527: a drawn note takes the draw velocity of the toolbar, whatever velocity the notes touched before had.
test('piano roll: a drawn note takes the draw velocity, not the velocity of the last touched note', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen } = await openRoll(page)
  const draw = page.getByTestId('roll-draw-velocity')
  await expect(draw).toHaveValue('100')
  const g = await spot(page)

  await page.mouse.click(g.x(100), g.y(60))
  await page.getByTestId('roll-tool-select').click()
  await page.mouse.click(g.x(100), g.y(60))
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  // The selection goes down to 1 (Page Down, again and again, to the floor); the draw velocity stays.
  for (let i = 0; i < 12; i++) await page.keyboard.press('PageDown')
  expect((await notes(page)).map((n) => n.velocity)).toEqual([1])
  await expect(draw).toHaveValue('100')

  await page.getByTestId('roll-tool-draw').click()
  await page.mouse.click(g.x(1000), g.y(62))
  expect((await notes(page)).find((n) => n.pitch === 62)!.velocity).toBe(100)

  // The draw velocity is its own setting: typed, kept between 1 and 127, used by the next note.
  await draw.fill('64')
  await draw.blur()
  await page.mouse.click(g.x(2000), g.y(64))
  expect((await notes(page)).find((n) => n.pitch === 64)!.velocity).toBe(64)
  await draw.fill('500')
  await draw.blur()
  await expect(draw).toHaveValue('127')
  expect(seen.errors).toEqual([])
})

// #550: Alt+Left and Alt+Right move the selection from the grid and the free cursor, a refused transposition is said,
// and the draw velocity survives closing the roll.
test('piano roll: Alt+arrows move from the grid and the cursor, an edge refusal is said, the draw velocity is kept', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen } = await openRoll(page)
  const g = await spot(page)
  await page.mouse.click(g.x(1000), g.y(60))
  await focusGrid(page)
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  const before = await starts(page)

  // From the grid: right then left, one entry each.
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(async () => (await starts(page))[0]! - before[0]!).toBeGreaterThan(0)
  await page.keyboard.press('Alt+ArrowLeft')
  await expect.poll(() => starts(page)).toEqual(before)
  // From the free cursor.
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('roll-cursor')).toBeFocused()
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(async () => (await starts(page))[0]! - before[0]!).toBeGreaterThan(0)
  await page.keyboard.press('Alt+ArrowLeft')
  await expect.poll(() => starts(page)).toEqual(before)

  // Up to the keyboard's edge by octaves (60 to 120): the next octave would leave it, so it is refused and said.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Alt+Shift+ArrowUp')
  await expect.poll(() => pitches(page)).toEqual([120])
  const said = page.getByTestId('roll-said')
  const n = Number(await said.getAttribute('data-n'))
  await page.keyboard.press('Alt+Shift+ArrowUp')
  await expect(said).toHaveText(/Cannot move further/)
  expect(Number(await said.getAttribute('data-n'))).toBeGreaterThan(n)
  expect(await pitches(page)).toEqual([120])

  // A key event whose target is the window itself (no node) is ignored, not an error (#550).
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true })))
  await page.waitForTimeout(200)
  expect(seen.errors).toEqual([])

  // The draw velocity comes back when the roll is closed and opened again.
  const draw = page.getByTestId('roll-draw-velocity')
  await draw.fill('64')
  await draw.blur()
  await page.getByTestId('panel-devices').click()
  await page.getByTestId('panel-piano-roll').click()
  await expect(page.getByTestId('roll-draw-velocity')).toHaveValue('64')
  expect(seen.errors).toEqual([])
})

// #623: the Length field gives drawn and written notes their length whatever the snap, and Alt+Shift+Left and Right
// change the length of the focused note or of the selection from a note's cell: by one snap step, never under one step,
// cut at the clip's end with a message; one history entry each.
test('piano roll: the Length field sets the written length whatever the snap, and Alt+Shift+arrows resize from a note, at least a step, cut at the clip end', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { seen } = await openRoll(page)
  await expect(page.getByTestId('roll-length')).toHaveValue('1')
  const g = await spot(page)
  const field = page.getByTestId('roll-draw-length')
  const shape = async () => (await notes(page)).map((n) => [n.start, n.pitch, n.length])
  const said = page.getByTestId('roll-said')
  const focused = page.locator(':focus')

  // A half note at the start of the bar with the snap on a beat, then the snap changes and the field stays.
  await page.getByTestId('roll-snap').selectOption('beat')
  await field.selectOption('half')
  await page.mouse.click(g.x(10), g.y(60))
  await expect.poll(shape).toEqual([[0, 60, 1920]])
  await page.getByTestId('roll-snap').selectOption('quarter-beat')
  await expect(field).toHaveValue('half')
  await page.mouse.click(g.x(1930), g.y(62))
  await expect.poll(shape).toEqual([
    [0, 60, 1920],
    [1920, 62, 1920],
  ])

  // From the first note's cell: one snap step (a sixteenth) longer, said, the label follows, the focus stays; one undo.
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect.poll(shape).toEqual([
    [0, 60, 2160],
    [1920, 62, 1920],
  ])
  await expect(said).toContainText('Length 2.25 beats')
  await expect(focused).toHaveAttribute('aria-label', /^C4, bar 1 beat 1, 2\.25 beats/)
  await page.keyboard.press('Control+z')
  await expect.poll(shape).toEqual([
    [0, 60, 1920],
    [1920, 62, 1920],
  ])

  // Shorter by beats down to one beat, never under it: the next press is refused and said.
  await page.getByTestId('roll-snap').selectOption('beat')
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  await expect.poll(shape).toEqual([
    [0, 60, 960],
    [1920, 62, 1920],
  ])
  await expect(focused).toHaveAttribute('aria-label', /, 1 beat,/)
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  await expect(said).toContainText('Cannot resize further')
  expect((await shape())[0]).toEqual([0, 60, 960])

  // The whole selection longer: the note that ends the clip stays, the other grows, and the cut is said.
  await focusGrid(page)
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '2')
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect.poll(shape).toEqual([
    [0, 60, 1920],
    [1920, 62, 1920],
  ])
  await expect(said).toContainText('cut at the end of the clip')
  await page.keyboard.press('Control+z')
  await expect.poll(shape).toEqual([
    [0, 60, 960],
    [1920, 62, 1920],
  ])
  // The note at the clip's end alone: refused, and said.
  await page.keyboard.press('Escape')
  await page.getByTestId('roll-item').last().focus()
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect(said).toContainText('Cannot lengthen past the end of the clip')

  // Enter on the free cursor writes a note of the field's length.
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('roll-cursor')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await shape()).find((n) => n[1] === 61)).toEqual([0, 61, 1920])

  // A chosen length longer than the room left is cut at the clip's end, and said (#280).
  await field.selectOption('four-bars')
  await page.locator('[data-testid="roll-item"][aria-label^="C4,"]').focus()
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await shape()).find((n) => n[1] === 58)).toEqual([0, 58, 3840])
  await expect(said).toContainText('Note added, A♯3, Length 1 bar, cut at the end of the clip')
  // From the free cursor, Alt+Shift+Left shortens the selection (the note just written) by one step.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('roll-cursor')).toBeFocused()
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  await expect.poll(async () => (await shape()).find((n) => n[1] === 58)).toEqual([0, 58, 2880])
  await expect(page.getByTestId('roll-cursor')).toBeFocused()

  // The field comes back when the roll is closed and opened again.
  await page.getByTestId('panel-devices').click()
  await page.getByTestId('panel-piano-roll').click()
  await expect(page.getByTestId('roll-draw-length')).toHaveValue('four-bars')
  expect(seen.errors).toEqual([])
})

// #710: Repeat lays copies of the selection end to end, up to the end of the bar (Ctrl+Shift+R, the arrangement's chord,
// which then stays out of it), or up to a bar or a bar and a beat typed in "Repeat until…", cut at the clip's end with a
// message; one history entry; the copies are the selection and hold the focus, so Alt+Up transposes them at once.
test('piano roll: Repeat fills the bar end to end from the keyboard, Repeat until cuts at the clip end and says so', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen } = await openRoll(page)
  // The arrangement on screen above the roll: its window listener takes the same chord (#555).
  await page.getByTestId('nav-arrangement').click()
  await expect(page.getByTestId('arr-said')).toBeAttached()
  await expect(roll(page)).toBeVisible()
  await page.getByTestId('roll-snap').selectOption('quarter-beat')
  // The roll's own grid: the arrangement has one too.
  const box = (await stage(page).boundingBox())!
  const ppt = Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const scrollY = await num(page, 'roll-stage', 'data-scroll-y')
  const g = { x: (tick: number) => box.x + tick * ppt, y: (pitch: number) => box.y + RULER + (127 - pitch) * ROW - scrollY + ROW / 2 }
  const shape = async () => (await notes(page)).map((n) => [n.start, n.pitch, n.length])
  const said = page.getByTestId('roll-said')
  const focused = page.locator(':focus')
  // A figure of four sixteenths on beat 1.
  const figure = [
    [0, 60],
    [240, 62],
    [480, 64],
    [720, 67],
  ] as const
  await stage(page).getByTestId('timegrid').focus()
  const written = figure.map(([s, p]) => [s, p, 240])
  for (const [tick, pitch] of figure) await page.mouse.click(g.x(tick + 10), g.y(pitch))
  await expect.poll(shape).toEqual(written)
  await expect(page.getByTestId('roll-repeat')).toHaveText('Repeat')
  await expect(page.getByTestId('roll-repeat')).toHaveAttribute('title', /end to end, up to the end of the bar .*every beat up to half a bar, every bar beyond/)
  await expect(page.getByTestId('roll-duplicate')).toHaveAttribute('title', /one bar later/)

  // From a note's cell, the whole figure selected: Ctrl+Shift+R fills bar 1, said, one history entry.
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '4')
  await page.keyboard.press('Control+Shift+R')
  await expect(roll(page)).toHaveAttribute('data-note-count', '16')
  const filled = [0, 1, 2, 3].flatMap((k) => figure.map(([s, p]) => [s + k * 960, p, 240]))
  expect(await shape()).toEqual(filled)
  await expect(said).toHaveText('Repeated: 12 notes, every 1 beat')
  // The arrangement's own "Repeat until" did not take the same press (it would open, or say to select one clip).
  await expect(page.getByTestId('repeat-dialog')).not.toBeVisible()
  await expect(page.getByTestId('arr-said')).not.toContainText('Select one clip')
  // The copies are the selection, and the focus is on the first one: Alt+Up transposes the copies only.
  await expect(roll(page)).toHaveAttribute('data-selected-count', '12')
  await expect(focused).toHaveAttribute('aria-label', /^C4, bar 1 beat 2,/)
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(shape).toEqual(filled.map(([s, p, l]) => [s, s! >= 960 ? p! + 1 : p, l]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!))
  // Two undos: the transposition, then the whole repeat at once.
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect.poll(shape).toEqual(written)

  // A selection that ends on the clip's end: no room for a copy, said, nothing written.
  await page.mouse.click(g.x(3610), g.y(59))
  await expect.poll(async () => (await notes(page)).length).toBe(5)
  await page.getByTestId('roll-item').last().focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+Shift+R')
  await expect(said).toHaveText('No room for a copy before the end of the clip')
  await expect(roll(page)).toHaveAttribute('data-note-count', '5')
  await page.keyboard.press('Control+z')
  await expect.poll(shape).toEqual(written)

  // "Repeat until…" from the note menu: the field reads a bar or a bar and a beat; past the clip's end the copies are cut.
  const repeatUntil = async () => {
    await page.getByTestId('roll-item').first().focus()
    await page.keyboard.press('Control+a')
    await page.mouse.click(g.x(10), g.y(60), { button: 'right' })
    await page.getByRole('menuitem', { name: 'Repeat until…' }).click()
  }
  await repeatUntil()
  const dialog = page.getByTestId('roll-repeat-dialog')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('roll-repeat-field')).toHaveValue('1')
  await expect(dialog).toContainText('from 1.2')
  await page.getByTestId('roll-repeat-field').fill('1.1')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('roll-repeat-error')).toBeVisible()
  await page.getByTestId('roll-repeat-field').fill('1.3')
  await page.keyboard.press('Enter')
  await expect(dialog).not.toBeVisible()
  await expect.poll(async () => (await notes(page)).length).toBe(12)
  await expect(said).toHaveText('Repeated: 8 notes, every 1 beat')
  await expect(focused).toHaveAttribute('aria-label', /^C4, bar 1 beat 2,/)
  await page.keyboard.press('Control+z')
  await expect.poll(shape).toEqual(written)
  await repeatUntil()
  await page.getByTestId('roll-repeat-field').fill('2')
  await page.keyboard.press('Enter')
  await expect(said).toHaveText('Repeated: 12 notes, every 1 beat, cut at the end of the clip')
  expect(await shape()).toEqual(filled)

  // From a note's cell with nothing selected, that note alone is repeated, as Alt+arrows act on it.
  await page.keyboard.press('Control+z')
  await expect.poll(shape).toEqual(written)
  await stage(page).getByTestId('timegrid').focus()
  await page.keyboard.press('Escape')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Control+Shift+R')
  await expect(said).toHaveText('Repeated: 15 notes, every 0.25 beats')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '15')

  // The toolbar button at the keyboard: the focus goes to the first copy too, so Alt+Up reaches the copies.
  await page.keyboard.press('Control+z')
  await expect.poll(shape).toEqual(written)
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Control+a')
  await page.getByTestId('roll-repeat').focus()
  await page.keyboard.press('Enter')
  await expect(said).toHaveText('Repeated: 12 notes, every 1 beat')
  await expect(focused).toHaveAttribute('aria-label', /^C4, bar 1 beat 2,/)
  expect(seen.errors).toEqual([])
})

// #770: a bar of drums whose last note ends before the bar line repeats every bar, whatever the quantize grid: copied into
// bar 2, said with its period, in English and in French; once bar 2 is full, a second press has no room and says so.
for (const lang of ['en', 'fr'] as const) {
  const words = {
    en: { said: 'Repeated: 10 notes, every 1 bar', noRoom: 'No room for a copy before the end of the clip', until: 'Repeat until…', from: 'from 2.1' },
    fr: {
      said: 'Répété : 10 notes, toutes les 1 mesure',
      noRoom: 'Pas de place pour une copie avant la fin du clip',
      until: 'Répéter jusqu’à…',
      from: 'à partir de 2.1',
    },
  }[lang]
  test(`piano roll: Repeat copies a bar of drums into the next bar and says the period (${lang})`, async ({ page }) => {
    test.setTimeout(120_000)
    const { seen } = await openRoll(page, lang === 'fr' ? 'fr' : undefined)
    await page.getByTestId('roll-longer').click()
    await expect(page.getByTestId('roll-length')).toHaveValue('2')
    await page.getByTestId('roll-snap').selectOption('quarter-beat')
    const g = await spot(page)
    const shape = async () => (await notes(page)).map((n) => [n.start, n.pitch, n.length])
    // Kick (C4) on every beat, snare (D4) on 2 and 4, a hi-hat (E4) on each off-beat: the last one ends at beat 4.75.
    const bar = [
      [0, 60],
      [480, 64],
      [960, 60],
      [960, 62],
      [1440, 64],
      [1920, 60],
      [2400, 64],
      [2880, 60],
      [2880, 62],
      [3360, 64],
    ] as const
    for (const [tick, pitch] of bar) await page.mouse.click(g.x(tick + 10), g.y(pitch))
    await expect.poll(async () => (await notes(page)).length).toBe(10)
    const written = await shape()
    await page.getByTestId('roll-item').first().focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+Shift+R')
    await expect(roll(page)).toHaveAttribute('data-note-count', '20')
    await expect(page.getByTestId('roll-said')).toHaveText(words.said)
    const copied = written.map(([s, p, l]) => [s! + 3840, p, l])
    expect(await shape()).toEqual([...written, ...copied])
    // The copies are the selection: again, they would start at the clip's end.
    await page.keyboard.press('Control+Shift+R')
    await expect(page.getByTestId('roll-said')).toHaveText(words.noRoom)
    await expect(roll(page)).toHaveAttribute('data-note-count', '20')
    // "Repeat until…" keeps that period: up to the end of bar 2, the same ten copies.
    await page.keyboard.press('Control+z')
    await expect.poll(shape).toEqual(written)
    await page.getByTestId('roll-item').first().focus()
    await page.keyboard.press('Control+a')
    await page.mouse.click(g.x(10), g.y(60), { button: 'right' })
    await page.getByRole('menuitem', { name: words.until }).click()
    await expect(page.getByTestId('roll-repeat-dialog')).toContainText(words.from)
    await page.getByTestId('roll-repeat-field').fill('2')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('roll-said')).toHaveText(words.said)
    expect(await shape()).toEqual([...written, ...copied])
    expect(seen.errors).toEqual([])
  })
}

test('piano roll: Repeat speaks French', async ({ page }) => {
  const { seen } = await openRoll(page, 'fr')
  await expect(page.getByTestId('roll-repeat')).toHaveText('Répéter')
  await expect(page.getByTestId('roll-repeat')).toHaveAttribute(
    'title',
    /à la suite, jusqu’à la fin de la mesure .*à chaque temps jusqu’à une demi-mesure, à chaque mesure au-delà/,
  )
  await expect(page.getByTestId('roll-duplicate')).toHaveAttribute('title', /une mesure plus loin/)
  await expect(page.getByTestId('roll-repeat')).toBeDisabled()

  // Without the arrangement on screen, Ctrl+Shift+R in the "Repeat until" field is still cancelled: no reload, the field
  // stays open with what was typed.
  await expect(page.getByTestId('arr-said')).toHaveCount(0)
  const g = await spot(page)
  await page.mouse.click(g.x(10), g.y(60))
  await expect(roll(page)).toHaveAttribute('data-note-count', '1')
  await page.mouse.click(g.x(10), g.y(60), { button: 'right' })
  await page.getByRole('menuitem', { name: 'Répéter jusqu’à…' }).click()
  await expect(page.getByTestId('roll-repeat-dialog')).toContainText('Jusqu’à la fin de la mesure')
  await page.getByTestId('roll-repeat-field').fill('1,3')
  // Whether the browser's own action (a reload) was cancelled, read once the R press has gone through every listener.
  await page.evaluate(() =>
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key.toLowerCase() === 'r') setTimeout(() => ((window as unknown as { __prevented?: boolean }).__prevented = e.defaultPrevented))
      },
      { capture: true },
    ),
  )
  await page.keyboard.press('Control+Shift+R')
  await expect.poll(() => page.evaluate(() => (window as unknown as { __prevented?: boolean }).__prevented)).toBe(true)
  await expect(page.getByTestId('roll-repeat-field')).toHaveValue('1,3')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('roll-said')).toHaveText(/^Répété : (1 note|\d+ notes), (tous les [\d.]+ temps|toutes les \d+ mesures?)/)
  expect(seen.errors).toEqual([])
})

// #771: at the keyboard, a bare arrow moves the focus and keeps the selection, Space or Enter selects the focused note, Shift
// extends; Ctrl+V pastes at the focused cursor or note with the pitches kept, said, and a paste that writes nothing is said;
// Home, End and Ctrl+Left or Right take the cursor to the clip's start, its end and by a bar, whatever the snap; each in the
// shortcut list, in English and in French.
for (const lang of ['en', 'fr'] as const) {
  const words = {
    en: {
      selected: 'Note selected',
      pasted: 'Pasted: 3 notes at bar 2 beat 1',
      none: 'Nothing pasted: these notes are already there',
      empty: 'Nothing to paste: copy notes first',
      bar: 'bar',
      beat: 'beat',
      ends: 'Move the free cursor to the start or the end of the clip',
      byBar: 'Move the free cursor by a bar, whatever the snap',
      select: 'On a note: select it (and hear it)',
      duplicated: 'Duplicated: 3 notes, selected',
    },
    fr: {
      selected: 'Note sélectionnée',
      pasted: 'Collé : 3 notes à la mesure 2 temps 1',
      none: 'Rien n’a été collé : ces notes sont déjà là',
      empty: 'Rien à coller : copie d’abord des notes',
      bar: 'mesure',
      beat: 'temps',
      ends: 'Amener le curseur libre au début ou à la fin du clip',
      byBar: 'Déplacer le curseur libre d’une mesure, quel que soit le magnétisme',
      select: 'Sur une note : la sélectionner (et l’entendre)',
      duplicated: 'Dupliqué : 3 notes, sélectionnées',
    },
  }[lang]
  const at = (bar: number, beat: string) => new RegExp(`${words.bar} ${bar} ${words.beat} ${beat.replace('.', '\\.')}$`)
  test(`piano roll at the keyboard: focus keeps the selection, paste at the cursor, the cursor's jumps (${lang})`, async ({ page }) => {
    test.setTimeout(120_000)
    const { seen } = await openRoll(page, lang === 'fr' ? 'fr' : undefined)
    await page.getByTestId('roll-longer').click()
    await expect(page.getByTestId('roll-length')).toHaveValue('2')
    await page.getByTestId('roll-snap').selectOption('quarter-beat')
    const g = await spot(page)
    const shape = async () => (await notes(page)).map((n) => [n.start, n.pitch, n.length])
    const said = page.getByTestId('roll-said')
    const focused = page.locator('[data-testid=roll-items] :focus')
    const cursor = page.getByTestId('roll-cursor')
    for (const [tick, pitch] of [
      [0, 60],
      [240, 64],
      [480, 67],
    ] as const)
      await page.mouse.click(g.x(tick + 10), g.y(pitch))
    await expect.poll(async () => (await notes(page)).length).toBe(3)
    const written = await shape()

    // Ctrl+V with nothing copied: said.
    await page.getByTestId('roll-item').first().focus()
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(words.empty)

    // All selected, then bare arrows: the focus moves, the selection stays.
    await page.keyboard.press('Control+a')
    await expect(roll(page)).toHaveAttribute('data-selected-count', '3')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(focused).toHaveAttribute('data-note', /^480:67:/)
    await expect(roll(page)).toHaveAttribute('data-selected-count', '3')
    // Space selects the focused note alone, Shift+Left adds the previous one, Enter selects the focused one alone again.
    await page.keyboard.press('Space')
    await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
    await expect(said).toHaveText(words.selected)
    await expect(page.getByTestId('feedback')).toHaveAttribute('data-transport', 'stopped')
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(roll(page)).toHaveAttribute('data-selected-count', '2')
    await page.keyboard.press('Enter')
    await expect(roll(page)).toHaveAttribute('data-selected-count', '1')

    // Copy the three, free the cursor, Ctrl+Right takes it a bar later whatever the snap; Ctrl+V pastes there, pitches kept.
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+c')
    await page.keyboard.press('Escape')
    await expect(cursor).toBeFocused()
    await page.keyboard.press('Home')
    await expect(cursor).toHaveAccessibleName(at(1, '1'))
    await page.keyboard.press('Control+ArrowRight')
    await expect(cursor).toHaveAccessibleName(at(2, '1'))
    await page.keyboard.press('Control+v')
    await expect(roll(page)).toHaveAttribute('data-note-count', '6')
    await expect(said).toHaveText(words.pasted)
    expect(await shape()).toEqual([...written, ...written.map(([st, p, l]) => [st! + 3840, p, l])])
    // The pasted notes are the selection, the focus on the first one: one history entry.
    await expect(roll(page)).toHaveAttribute('data-selected-count', '3')
    await expect(focused).toHaveAttribute('data-note', /^3840:60:/)
    // Again from that note: at its start, where the same notes are: nothing written, said.
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(words.none)
    await expect(roll(page)).toHaveAttribute('data-note-count', '6')
    await page.keyboard.press('Control+z')
    await expect.poll(shape).toEqual(written)

    // Ctrl+D from a note: the copies are the selection, said, and the first one takes the focus, so Alt+Up moves them.
    await page.getByTestId('roll-item').first().focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+d')
    await expect(said).toHaveText(words.duplicated)
    await expect(focused).toHaveAttribute('data-note', /^3840:60:/)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Alt+ArrowUp')
    await expect.poll(shape).toEqual([...written, ...written.map(([st, p, l]) => [st! + 3840, p! + 1, l])])
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+z')
    await expect.poll(shape).toEqual(written)

    // End: the last step of the clip; Ctrl+Left a bar back, twice: stopped at the start.
    await page.getByTestId('roll-item').first().focus()
    await page.keyboard.press('Escape')
    await expect(cursor).toBeFocused()
    await page.keyboard.press('End')
    await expect(cursor).toHaveAccessibleName(at(2, '4.75'))
    await page.keyboard.press('Control+ArrowLeft')
    await expect(cursor).toHaveAccessibleName(at(1, '4.75'))
    await page.keyboard.press('Control+ArrowLeft')
    await expect(cursor).toHaveAccessibleName(at(1, '1'))
    // The snap did not change.
    await expect(page.getByTestId('roll-snap')).toHaveValue('quarter-beat')

    // The shortcut list names each key.
    await page.getByTestId('shortcuts-open').click()
    const list = page.getByTestId('shortcuts-dialog')
    await expect(list).toContainText(words.ends)
    await expect(list).toContainText(words.byBar)
    await expect(list).toContainText(words.select)
    expect(seen.errors).toEqual([])
  })
}

// #711: the snap's triplets. The cursor steps by a third of a beat (bar 1 beat 1.33, 1.67), Enter writes a note of that
// length, Alt+Left and Right move it by that step, a click draws on it, and a sixteenth triplet halves the step.
test('piano roll: a triplet snap steps the cursor, writes, moves and draws on triplet positions', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen } = await openRoll(page)
  const snap = page.getByTestId('roll-snap')
  await expect(snap.locator('option').nth(-2)).toHaveText('1/8 triplet')
  await expect(snap.locator('option').last()).toHaveText('1/16 triplet')
  await snap.selectOption('eighth-triplet')
  const shape = async () => (await notes(page)).map((n) => [n.start, n.pitch, n.length])
  const cursor = page.getByTestId('roll-cursor')
  const focused = page.locator(':focus')

  await focusGrid(page)
  await page.keyboard.press('Tab')
  await expect(cursor).toBeFocused()
  await expect(cursor).toHaveAccessibleName(/bar 1 beat 1$/)
  await page.keyboard.press('ArrowRight')
  await expect(cursor).toHaveAccessibleName(/bar 1 beat 1\.33$/)
  await page.keyboard.press('ArrowRight')
  await expect(cursor).toHaveAccessibleName(/bar 1 beat 1\.67$/)
  const pitch = Number(await cursor.getAttribute('data-pitch'))
  await page.keyboard.press('Enter')
  await expect.poll(shape).toEqual([[640, pitch, 320]])
  await expect(focused).toHaveAttribute('aria-label', /, bar 1 beat 1\.67,/)

  // Alt+Right and Left move it by the triplet step.
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(shape).toEqual([[960, pitch, 320]])
  await page.keyboard.press('Alt+ArrowLeft')
  await page.keyboard.press('Alt+ArrowLeft')
  await expect.poll(shape).toEqual([[320, pitch, 320]])

  // A click draws on the triplet line under the pointer, one triplet long.
  const g = await spot(page)
  await page.mouse.click(g.x(1300), g.y(62))
  await expect.poll(shape).toEqual([
    [320, pitch, 320],
    [1280, 62, 320],
  ])

  // A sixteenth triplet: the cursor steps by a sixth of a beat.
  await snap.selectOption('sixteenth-triplet')
  await page.getByTestId('roll-item').first().focus()
  await page.keyboard.press('Escape')
  await expect(cursor).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(cursor).toHaveAccessibleName(/bar 1 beat 1\.5$/)

  // The Length field has the triplets too (#623): an eighth triplet written on a sixteenth-triplet position.
  const length = page.getByTestId('roll-draw-length')
  await expect(length.locator('option[value="sixteenth-triplet"]')).toHaveText('1/16 triplet')
  await length.selectOption('eighth-triplet')
  await cursor.focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect.poll(shape).toEqual([
    [320, pitch, 320],
    [480, pitch + 1, 320],
    [1280, 62, 320],
  ])
  expect(seen.errors).toEqual([])
})

test('piano roll: the tool and the snap stay across clips, and a click that gives the focus writes no note (#835)', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen, warnings } = await openRoll(page)
  const select = page.getByTestId('roll-tool-select')
  await select.click()
  await page.getByTestId('roll-snap').selectOption('beat')

  // The roll is built again when the panel comes back (as for another clip): it keeps the tool and the snap.
  await page.getByTestId('panel-devices').click()
  await page.getByTestId('panel-piano-roll').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect(page.getByTestId('roll-tool-select')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('roll-tool-draw')).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByTestId('roll-snap')).toHaveValue('beat')

  // With the focus outside the roll, a click in Select writes nothing, and neither does the one in Draw that only gives the focus.
  const g = await spot(page)
  await page.mouse.click(g.x(1000), g.y(62))
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await page.getByTestId('roll-tool-draw').click()
  await page.getByTestId('panel-devices').click()
  await page.getByTestId('panel-piano-roll').click()
  await expect(page.getByTestId('roll-tool-draw')).toHaveAttribute('aria-checked', 'true')
  await page.mouse.click(g.x(1000), g.y(62))
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect(page.getByTestId('timegrid')).toBeFocused()

  // The next click draws, in sight, and says it.
  await page.mouse.click(g.x(1000), g.y(62))
  await expect(roll(page)).toHaveAttribute('data-note-count', '1')
  await expect(page.getByTestId('roll-said')).toHaveText(/^Note added/)
  const [note] = await notes(page)
  expect(note!.pitch).toBe(62)
  expect(warnings).toEqual([])
  expect(seen.errors).toEqual([])
})

test('piano roll: opening a second clip from the arrangement keeps the tool, the snap and the drawn length; the first click only gives the focus (#835)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const seen = watch(page)
  const warnings: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)

  // Two clips in the arrangement, bars 1 and 2, then the arrangement's cells by the keyboard.
  await page.getByTestId('nav-arrangement').click()
  const arr = page.getByTestId('arr-stage')
  await expect.poll(async () => Number(await arr.getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const abox = (await arr.boundingBox())!
  const appt = Number(await arr.getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const lane = abox.y + RULER + 32
  await page.mouse.dblclick(abox.x + 100 * appt, lane)
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-block-count', '1')
  await page.mouse.dblclick(abox.x + (3840 + 100) * appt, lane)
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-block-count', '2')
  // The arrangement has a time grid too: the roll's own is the one inside its stage.
  const rollSpot = async () => {
    const box = (await stage(page).boundingBox())!
    const ppt = Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
    const scrollY = await num(page, 'roll-stage', 'data-scroll-y')
    return { x: (tick: number) => box.x + tick * ppt, y: (pitch: number) => box.y + RULER + (127 - pitch) * ROW - scrollY + ROW / 2 }
  }
  const items = page.getByTestId('arr-item')
  const openItem = async (n: number) => {
    await items.nth(n).focus()
    await page.keyboard.press('Enter')
  }

  // First clip, opened by Enter: a long note in Draw (the length is kept), then Select and a snap.
  await openItem(0)
  await expect(roll(page)).toBeVisible()
  const firstClip = await roll(page).getAttribute('data-clip')
  await page.getByTestId('roll-tool-draw').click()
  await page.getByTestId('roll-snap').selectOption('beat')
  await expect.poll(async () => Number(await stage(page).getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const g = await rollSpot()
  await page.mouse.move(g.x(100), g.y(62))
  await page.mouse.down()
  await page.mouse.move(g.x(1500), g.y(62), { steps: 4 })
  await page.mouse.move(g.x(2900), g.y(62), { steps: 4 })
  await page.mouse.up()
  await expect(roll(page)).toHaveAttribute('data-note-count', '1')
  const drawnLength = (await notes(page))[0]!.length
  expect(drawnLength).toBeGreaterThan(960)
  await page.getByTestId('roll-tool-select').click()

  // Second clip, opened the same way: the tool, the snap and the length are the ones in use.
  await openItem(1)
  await expect(roll(page)).not.toHaveAttribute('data-clip', firstClip!)
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect(page.getByTestId('roll-tool-select')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('roll-snap')).toHaveValue('beat')
  const second = await rollSpot()
  await page.mouse.click(second.x(1000), second.y(62))
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')

  // Back to Draw, then the second clip again from the arrangement: the first click gives the focus and writes nothing.
  await page.getByTestId('roll-tool-draw').click()
  await openItem(1)
  await expect(page.getByTestId('roll-tool-draw')).toHaveAttribute('aria-checked', 'true')
  await page.mouse.click(second.x(1000), second.y(62))
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  // The next click writes one note, in sight, of the length kept, and says so.
  await page.mouse.click(second.x(1000), second.y(62))
  await expect(roll(page)).toHaveAttribute('data-note-count', '1')
  await expect(page.getByTestId('roll-said')).toHaveText(/^Note added/)
  const [written] = await notes(page)
  expect(written!.pitch).toBe(62)
  expect(written!.length).toBe(drawnLength)
  expect(warnings).toEqual([])
  expect(seen.errors).toEqual([])
})

// #1243: after a drag in the velocity lane the focus sits on the bottom panel's body, not in the roll: Ctrl+A still selects the
// notes, never the page's text, and the mouse gestures work even when a text selection exists.
test('piano roll: after a velocity drag Ctrl+A selects the notes, not the page text, and drags work with a text selection', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen, warnings } = await openRoll(page)
  const g = await spot(page)
  const grid = [0, 960, 1920, 2880]
  for (const t of grid) await page.mouse.click(g.x(t + 100), g.y(60 + (t / 960) * 2))
  await expect(roll(page)).toHaveAttribute('data-note-count', '4')
  await focusGrid(page)
  await page.keyboard.press('Escape')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
  const selectedText = () => page.evaluate(() => window.getSelection()?.toString() ?? '')
  const firstVelocity = async () => (await notes(page)).find((n) => n.start === 0)!.velocity
  const lane = (await page.getByTestId('roll-lane').boundingBox())!
  const stemX = g.x(0) + 1
  const dragStem = async (dy: number) => {
    await page.mouse.move(stemX, lane.y + lane.height / 2)
    await page.mouse.down()
    await page.mouse.move(stemX, lane.y + lane.height / 2 + dy, { steps: 6 })
    await page.mouse.up()
  }
  const before = await firstVelocity()

  // Step 2: the drag changes the velocity and the focus leaves the roll for the panel's body.
  await dragStem(12)
  const after = await firstVelocity()
  expect(after).not.toBe(before)

  // Step 3: Ctrl+A selects every note and no text.
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '4')
  expect(await selectedText()).toBe('')

  // The same from the panel's tabs and its body, whatever the focus.
  // The History panel really on screen, its body focused: Ctrl+A selects no text there either.
  await page.getByTestId('panel-history').click()
  await page.getByTestId('bottom-panel-body').focus()
  await page.keyboard.press('Control+a')
  expect(await selectedText()).toBe('')
  // Back on the roll, the notes are cleared; Ctrl+A with the focus on the tab button selects no page text (the tab is not the roll, so no notes either).
  await page.getByTestId('panel-piano-roll').click()
  await page.keyboard.press('Escape')
  await page.getByTestId('timegrid').focus()
  await page.keyboard.press('Escape')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
  await page.getByTestId('panel-piano-roll').focus()
  await page.keyboard.press('Control+a')
  expect(await selectedText()).toBe('')
  await page.getByTestId('bottom-panel-body').focus()
  await page.keyboard.press('Control+a')
  expect(await selectedText()).toBe('')

  // Step 4: even with a text selection in the page, a drag on a stem and on a note works.
  // A text field keeps its own Ctrl+A: its text is selected (and the notes are not touched by it).
  const drawField = page.getByTestId('roll-draw-velocity')
  await drawField.focus()
  await page.keyboard.press('Control+a')
  expect(await selectedText()).not.toBe('')
  await page.getByTestId('bottom-panel-body').focus()
  await page.evaluate(() => window.getSelection()?.selectAllChildren(document.body))
  expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(false)
  await dragStem(-10)
  expect(await firstVelocity()).not.toBe(after)
  // The press dropped the selection.
  expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(true)
  await page.evaluate(() => window.getSelection()?.selectAllChildren(document.body))
  await page.mouse.move(g.x(1060), g.y(62))
  await page.mouse.down()
  await page.mouse.move(g.x(1060), g.y(65), { steps: 5 })
  await page.mouse.up()
  expect((await notes(page)).some((n) => n.start === 960 && n.pitch === 65)).toBe(true)
  expect(seen.errors).toEqual([])
  expect(warnings).toEqual([])
})

// #1243: the app's text is not selectable, except what a user may paste elsewhere (`data-selectable`): a drag selects its text, and
// Ctrl+A still never selects the page, even right after.
test('shell: only data-selectable text can be selected with the mouse, and Ctrl+A never selects the page', async ({ page }) => {
  test.setTimeout(120_000)
  const { seen, warnings } = await openRoll(page)
  await page.evaluate(() => {
    const host = document.querySelector('.shell')!
    for (const [id, extra] of [
      ['probe-plain', ''],
      ['probe-selectable', ' data-selectable'],
    ] as const) {
      const p = document.createElement('p')
      p.id = id
      if (extra) p.setAttribute('data-selectable', '')
      p.textContent = 'Cannot read the folder: NotAllowedError'
      p.style.cssText = 'position:fixed;left:40px;top:' + (id === 'probe-plain' ? 120 : 160) + 'px;z-index:99;margin:0;padding:4px;background:#fff;color:#000'
      host.appendChild(p)
    }
  })
  const selectedText = () => page.evaluate(() => window.getSelection()?.toString() ?? '')
  const drag = async (id: string) => {
    const box = (await page.locator('#' + id).boundingBox())!
    await page.mouse.move(box.x + 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
  }
  await drag('probe-plain')
  expect(await selectedText()).toBe('')
  await drag('probe-selectable')
  expect(await selectedText()).toContain('NotAllowedError')
  // Ctrl+A with a button inside a selectable block focused and no selection left: the page is not selected.
  await page.evaluate(() => {
    window.getSelection()?.removeAllRanges()
    const button = document.createElement('button')
    button.id = 'probe-button'
    button.textContent = 'Retry'
    document.getElementById('probe-selectable')!.appendChild(button)
  })
  await page.locator('#probe-button').focus()
  await page.keyboard.press('Control+a')
  expect(await selectedText()).toBe('')
  // The veto holds even where the browser starts the select-all inside a selectable block: a selectstart there right after
  // Ctrl+A is cancelled, one with no Ctrl+A before it is not.
  await page.waitForTimeout(200)
  const cancelled = await page.evaluate(() => {
    const probe = document.getElementById('probe-selectable')!
    const start = () => {
      const e = new Event('selectstart', { bubbles: true, cancelable: true })
      probe.firstChild!.dispatchEvent(e)
      return e.defaultPrevented
    }
    const alone = start()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true }))
    return { alone, afterCtrlA: start() }
  })
  expect(cancelled).toEqual({ alone: false, afterCtrlA: true })
  expect(seen.errors).toEqual([])
  expect(warnings).toEqual([])
})
