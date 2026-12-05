import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1097: in step entry, Shift + a letter writes an accented note, "[" and "]" move the writing velocity, Shift + them take the
// previous and the next step length, each said; a chord is heard whole; a drum key with no sound says so. Real worklet and engine.

interface Note {
  start: number
  pitch: number
  length: number
  velocity: number
}

const roll = (page: Page) => page.getByTestId('piano-roll')
const notes = async (page: Page): Promise<Note[]> => JSON.parse((await roll(page).getAttribute('data-notes')) ?? '[]')
const sorted = async (page: Page) => (await notes(page)).sort((a, b) => a.start - b.start || a.pitch - b.pitch)
const said = (page: Page) => page.getByTestId('roll-said')
const real = (errors: string[]) => errors.filter((e) => !/helper|WebSocket|ERR_CONNECTION/i.test(e))

async function stepRoll(page: Page, options: { lang?: 'fr'; drums?: boolean } = {}) {
  const seen = watch(page)
  if (options.lang) await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), options.lang)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  if (options.drums) {
    await page.getByTestId('add-track').click()
    await page.getByRole('menuitem', { name: 'Drums', exact: true }).click()
  }
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await page.getByTestId('roll-step-entry').click()
  await expect(page.getByTestId('roll-cursor')).toBeFocused()
  return seen
}

test('step entry: Shift accents a note, [ and ] move the writing velocity, Shift+[ and Shift+] the step length, and a chord is heard whole', async ({
  page,
}) => {
  const seen = await stepRoll(page)
  const velocity = page.getByTestId('roll-draw-velocity')
  const length = page.getByTestId('roll-draw-length')
  await velocity.fill('60')
  await velocity.press('Enter')
  await page.getByTestId('roll-cursor').focus()

  // A ghost, an accent, a ghost in one pass: the accent is 20 above the writing velocity, at least 100.
  await page.keyboard.press('KeyA')
  await page.keyboard.press('Shift+KeyA')
  await expect(said(page)).toContainText(/accented, velocity 100/)
  await page.keyboard.press('KeyA')
  await expect(roll(page)).toHaveAttribute('data-note-count', '3')
  expect((await sorted(page)).map((n) => n.velocity)).toEqual([60, 100, 60])

  // "]" raises the writing velocity by 10, "[" lowers it; the toolbar's field follows and the value is said.
  await page.keyboard.press('BracketRight')
  await expect(said(page)).toContainText('Writing velocity 70')
  await expect(velocity).toHaveValue('70')
  await page.keyboard.press('KeyA')
  await page.keyboard.press('BracketLeft')
  await page.keyboard.press('BracketLeft')
  await expect(velocity).toHaveValue('50')
  expect((await sorted(page)).map((n) => n.velocity)).toEqual([60, 100, 60, 70])
  // At the limit it says so and stays there.
  for (let i = 0; i < 6; i++) await page.keyboard.press('BracketLeft')
  await expect(velocity).toHaveValue('1')
  await expect(said(page)).toContainText('already at 1')

  // Shift+] takes the next length of the list, Shift+[ the previous one; the toolbar's list follows and the next note has that length.
  const base = (await sorted(page))[0]!.length
  await expect(length).toHaveValue('snap')
  await page.keyboard.press('Shift+BracketRight')
  const first = await length.inputValue()
  expect(first).not.toBe('snap')
  await expect(said(page)).toContainText('Step length')
  await page.keyboard.press('Shift+BracketRight')
  const second = await length.inputValue()
  expect(second).not.toBe(first)
  await page.keyboard.press('Shift+BracketLeft')
  await expect(length).toHaveValue(first)
  await page.keyboard.press('KeyD')
  await expect(roll(page)).toHaveAttribute('data-note-count', '5')
  expect((await sorted(page)).at(-1)!.length).not.toBe(base)

  // Writing again over a step already written, at another velocity, does not stack a second note on it.
  await page.getByTestId('roll-cursor').press('Home')
  await page.keyboard.press('KeyA')
  await expect(said(page)).toContainText('No room')
  await expect(roll(page)).toHaveAttribute('data-note-count', '5')

  // The ends of the list are said, not passed.
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+BracketLeft')
  await expect(said(page)).toContainText('already at its shortest')

  // A chord is heard whole: the letters held together sound together, until the last is let go.
  await page.keyboard.down('KeyG')
  await page.keyboard.down('KeyH')
  await page.keyboard.down('KeyJ')
  await expect(roll(page)).toHaveAttribute('data-sounding', /^\d+,\d+,\d+$/)
  await page.keyboard.up('KeyG')
  await expect(roll(page)).toHaveAttribute('data-sounding', /^\d+,\d+,\d+$/)
  await page.keyboard.up('KeyH')
  await page.keyboard.up('KeyJ')
  await expect(roll(page)).toHaveAttribute('data-sounding', '')
  expect(real(seen.errors)).toEqual([])
})

test('step entry: the keys are in the mode’s tooltip and in the "?" list', async ({ page }) => {
  const seen = await stepRoll(page)
  const hint = (await page.getByTestId('roll-step-entry').getAttribute('title')) ?? ''
  expect(hint).toContain('Shift + a letter')
  expect(hint).toContain('“[” and “]”')
  await page.keyboard.press('Shift+Slash')
  const list = page.getByRole('dialog')
  await expect(list).toContainText('Shift + a letter writes that note accented')
  await expect(list).toContainText('the writing velocity')
  await expect(list).toContainText('note length of the toolbar')
  expect(real(seen.errors)).toEqual([])
})

test('step entry (FR): the accent, the velocity and the length keys speak French', async ({ page }) => {
  const seen = await stepRoll(page, { lang: 'fr' })
  await page.keyboard.press('Shift+KeyA')
  await expect(said(page)).toContainText('accentuée, vélocité 120')
  await page.keyboard.press('BracketLeft')
  await expect(said(page)).toContainText('Vélocité d’écriture 90')
  await page.keyboard.press('Shift+BracketRight')
  await expect(said(page)).toContainText('Longueur du pas')
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+BracketRight')
  await expect(said(page)).toContainText('déjà au maximum')
  expect(await page.getByTestId('roll-step-entry').getAttribute('title')).toContain('Maj + une lettre')
  expect(real(seen.errors)).toEqual([])
})

test('step entry: on a Drums track a key with no sound writes the note and says so', async ({ page }) => {
  const seen = await stepRoll(page, { drums: true })
  await page.keyboard.press('KeyA')
  await expect(said(page)).not.toContainText(/No sound/)
  // Lowering the octave leaves the kit's sounds behind.
  for (let i = 0; i < 6; i++) await page.keyboard.press('KeyZ')
  await page.keyboard.press('KeyS')
  await expect(said(page)).toContainText('No sound on')
  await expect(roll(page)).toHaveAttribute('data-note-count', '2')
  expect(real(seen.errors)).toEqual([])
})
