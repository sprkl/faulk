import { expect, test } from '@playwright/test'
import { engineUp, watch } from './support'

// #1175: Ctrl+Z with the focus in a select (or any control that is not a text field) is Faulk's Undo, never the browser's
// text undo, which used to put an old value back in the Tempo field and commit it silently when the field lost the focus.

test('undo and redo from a select go through the history, and the tempo field stays out of it', async ({ page }) => {
  test.setTimeout(120_000)
  const { errors } = watch(page)
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  const tempo = page.getByTestId('transport-tempo')
  const entries = page.getByTestId('history-entry')

  // A clip in the piano roll, so that its lists are on the page.
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(page.getByTestId('piano-roll')).toHaveAttribute('data-note-count', '0')

  await tempo.fill('90')
  await tempo.press('Enter')
  await tempo.fill('116')
  await tempo.press('Enter')
  await expect(tempo).toHaveValue('116')
  await page.getByTestId('panel-history').click()
  await expect(entries.first()).toHaveAttribute('data-undone', 'false')
  const total = await entries.count()

  // The snap list of the arrangement takes the focus.
  await page.getByTestId('nav-arrangement').click()
  const snap = page.getByTestId('arr-snap')
  await snap.focus()
  await page.keyboard.press('Control+z')
  // Faulk's undo: the newest entry is marked undone, the tempo is back to 90, the field has not taken the focus.
  await page.getByTestId('panel-history').click()
  await expect(entries.first()).toHaveAttribute('data-undone', 'true')
  await expect(entries).toHaveCount(total)
  await expect(tempo).toHaveValue('90')
  await expect(tempo).not.toBeFocused()

  await page.getByTestId('nav-arrangement').click()
  await page.getByTestId('arr-snap').focus()
  await page.keyboard.press('Control+Shift+z')
  await page.getByTestId('panel-history').click()
  await expect(entries.first()).toHaveAttribute('data-undone', 'false')
  await expect(tempo).toHaveValue('116')
  await expect(entries).toHaveCount(total)

  // Every list the page shows (the transport's and the arrangement's) does the same.
  await page.getByTestId('nav-arrangement').click()
  const lists = page.locator('select:visible')
  const count = await lists.count()
  expect(count).toBeGreaterThan(1)
  for (let i = 0; i < count; i++) {
    await lists.nth(i).focus()
    await page.keyboard.press('Control+z')
    await expect(entries.first()).toHaveAttribute('data-undone', 'true')
    await expect(tempo).toHaveValue('90')
    await lists.nth(i).focus()
    await page.keyboard.press('Control+Shift+z')
    await expect(entries.first()).toHaveAttribute('data-undone', 'false')
    await expect(tempo).toHaveValue('116')
  }
  await expect(entries).toHaveCount(total)

  // The piano roll's lists too (snap, draw length, quantize grid).
  await page.getByTestId('panel-piano-roll').click()
  const rollLists = page.locator('[data-testid=piano-roll] select:visible, [data-testid=roll-snap]:visible, [data-testid=roll-draw-length]:visible')
  const rollCount = await rollLists.count()
  expect(rollCount).toBeGreaterThan(0)
  for (let i = 0; i < rollCount; i++) {
    await rollLists.nth(i).focus()
    await page.keyboard.press('Control+z')
    await expect(tempo).toHaveValue('90')
    await rollLists.nth(i).focus()
    await page.keyboard.press('Control+Shift+z')
    await expect(tempo).toHaveValue('116')
  }
  await page.getByTestId('panel-history').click()
  await expect(entries).toHaveCount(total)
  expect(errors).toEqual([])
})

test('a text undo the browser did in the tempo field is not committed as a new command on blur', async ({ page }) => {
  test.setTimeout(120_000)
  const { errors } = watch(page)
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  const tempo = page.getByTestId('transport-tempo')
  const entries = page.getByTestId('history-entry')
  await tempo.fill('90')
  await tempo.press('Enter')
  await tempo.fill('116')
  await tempo.press('Enter')
  await page.getByTestId('panel-history').click()
  const total = await entries.count()
  // The browser's text undo with the page's focus elsewhere: the field takes the old text and the focus.
  await page.getByTestId('nav-arrangement').click()
  await page.getByTestId('arr-snap').focus()
  await page.evaluate(() => {
    ;(window as unknown as { __inputTypes: string[] }).__inputTypes = []
    document
      .querySelector('[data-testid=transport-tempo]')!
      .addEventListener('input', (e) => (window as unknown as { __inputTypes: string[] }).__inputTypes.push((e as InputEvent).inputType))
    document.execCommand('undo')
  })
  // The page told this undo from a typed edit by its input type.
  expect(await page.evaluate(() => (window as unknown as { __inputTypes: string[] }).__inputTypes)).toEqual(['historyUndo'])
  await page.getByTestId('nav-arrangement').click()
  await expect(tempo).toHaveValue('116')
  await page.getByTestId('panel-history').click()
  await expect(entries).toHaveCount(total)
  expect(errors).toEqual([])
})

test('the browser undo inside the focused tempo field is not committed on blur either', async ({ page }) => {
  test.setTimeout(120_000)
  const { errors } = watch(page)
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  const tempo = page.getByTestId('transport-tempo')
  const entries = page.getByTestId('history-entry')
  await tempo.fill('90')
  await tempo.press('Enter')
  await page.getByTestId('panel-history').click()
  const total = await entries.count()
  // Typed, applied with Enter, then the field's own text undo (a text field being edited keeps it), then a click elsewhere.
  await tempo.focus()
  await page.keyboard.press('Control+z')
  await page.getByTestId('nav-arrangement').click()
  await expect(tempo).toHaveValue('90')
  await page.getByTestId('panel-history').click()
  await expect(entries).toHaveCount(total)
  expect(errors).toEqual([])
})

test('a text undo the browser did in the time signature numerator is not committed on blur', async ({ page }) => {
  test.setTimeout(120_000)
  const { errors } = watch(page)
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  const numerator = page.getByTestId('transport-numerator')
  const entries = page.getByTestId('history-entry')
  await numerator.fill('3')
  await numerator.press('Enter')
  await page.getByTestId('panel-history').click()
  const total = await entries.count()
  await page.getByTestId('nav-arrangement').click()
  await page.getByTestId('arr-snap').focus()
  await page.evaluate(() => {
    ;(window as unknown as { __inputTypes: string[] }).__inputTypes = []
    document
      .querySelector('[data-testid=transport-numerator]')!
      .addEventListener('input', (e) => (window as unknown as { __inputTypes: string[] }).__inputTypes.push((e as InputEvent).inputType))
    document.execCommand('undo')
  })
  // The undo did happen, in that field, and the page told it from typing.
  expect(await page.evaluate(() => (window as unknown as { __inputTypes: string[] }).__inputTypes)).toEqual(['historyUndo'])
  await page.getByTestId('nav-arrangement').click()
  await expect(numerator).toHaveValue('3')
  await page.getByTestId('panel-history').click()
  await expect(entries).toHaveCount(total)
  expect(errors).toEqual([])
})
