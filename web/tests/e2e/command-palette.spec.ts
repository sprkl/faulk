import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #108: the command palette (Ctrl+K) lists the catalogue's commands, finds them by typing and runs the one chosen through
// the dispatcher: a command without input runs at once, one with input asks for its fields first, and what the project
// refuses is said in the form.

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ timeout: 90_000 })

const palette = (page: Page) => page.getByTestId('palette-dialog')
const search = (page: Page) => page.getByTestId('palette-search')

async function start(page: Page) {
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
}

test.describe('the command palette', () => {
  test('Ctrl+K opens a modal dialog on the search field, Escape closes it and gives the focus back', async ({ page }) => {
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await expect(palette(page)).toBeHidden()
    await page.keyboard.press('Control+k')
    await expect(palette(page)).toBeVisible()
    await expect(palette(page)).toHaveAttribute('aria-modal', 'true')
    await expect(palette(page)).toHaveAccessibleName('Commands')
    await expect(search(page)).toBeFocused()
    // Every command is listed up to the page's size, and the count says how many there are.
    await expect(page.getByTestId('palette-status')).toContainText(/50 of \d+ commands/)
    await page.keyboard.press('Escape')
    await expect(palette(page)).toBeHidden()
    // In a text field the key is left alone.
    await page.getByTestId('transport-tempo').focus()
    await page.keyboard.press('Control+k')
    await expect(palette(page)).toBeHidden()
    expect(errors).toEqual([])
  })

  test('a command without input runs at once from the keyboard', async ({ page }) => {
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('play')
    await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', 'transport.play')
    await page.keyboard.press('Enter')
    await expect(palette(page)).toBeHidden()
    await expect(page.getByTestId('transport-play')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Control+k')
    await search(page).fill('transport stop')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('transport-play')).toHaveAttribute('aria-pressed', 'false')
    expect(errors).toEqual([])
  })

  test('a command with input asks for it, says what is wrong, then runs and can be undone', async ({ page }) => {
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    const before = await page.getByTestId('project-name').innerText()
    await page.keyboard.press('Control+k')
    await search(page).fill('project.rename')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    const form = page.getByTestId('palette-form')
    await expect(form).toBeVisible()
    await expect(form.locator('[data-field]').first()).toBeFocused()
    // The field starts on the current name; emptied, it is said, and nothing ran.
    await expect(form.locator('[data-field]').first()).toHaveValue(before)
    await form.locator('[data-field]').first().fill('')
    await page.getByTestId('palette-run').click()
    await expect(form.getByRole('alert')).toContainText('needs a value')
    await form.locator('[data-field]').first().fill('Palette song')
    await page.keyboard.press('Enter')
    await expect(palette(page)).toBeHidden()
    await expect(page.getByTestId('project-name')).toContainText('Palette song')
    // It went through the dispatcher: the history has it, and Ctrl+Z takes it back.
    await page.keyboard.press('Control+z')
    await expect(page.getByTestId('project-name')).toHaveText(before)
    expect(errors).toEqual([])
  })

  test('a choice field offers the schema options, and Back returns to the list', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('view.set_theme')
    await page.keyboard.press('Enter')
    const select = page.getByTestId('palette-form').locator('select')
    await expect(select.locator('option')).toHaveText(['', 'System', 'Dark', 'Light'])
    await page.getByTestId('palette-back').click()
    await expect(search(page)).toBeFocused()
    await expect(page.getByTestId('palette-list')).toBeVisible()
  })

  test('before the audio starts a command that cannot run says so and the palette stays open', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    // The page is ready for keys once its engine button is drawn (the audio is not started).
    await expect(page.getByTestId('engine-state').getByRole('button')).toBeVisible()
    await page.keyboard.press('Control+k')
    await expect(palette(page)).toBeVisible()
    await search(page).fill('transport.play')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-refused')).toContainText('Start the audio first')
    await expect(palette(page)).toBeVisible()
    // Typing again clears it.
    await search(page).fill('transport.stop')
    await expect(page.getByTestId('palette-refused')).toHaveCount(0)
    // A command that asks for input says it in its form too.
    await search(page).fill('project.rename')
    await page.keyboard.press('Enter')
    await page.getByTestId('palette-form').locator('[data-field]').first().fill('x')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-refused')).toContainText('Start the audio first')
  })

  test('a destructive command warns in its form, and an empty level is never null', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('project.new')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-destructive')).toContainText('replaces the project')
    await page.getByTestId('palette-back').click()
    await search(page).fill('mixer.set_volume')
    await page.keyboard.press('Enter')
    await page.getByTestId('palette-run').click()
    await expect(page.getByTestId('palette-form').getByRole('alert').first()).toContainText('needs a value')
    await expect(palette(page)).toBeVisible()
  })

  test('a query with no match says so', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('zzzzqqqq')
    await expect(page.getByTestId('palette-status')).toHaveText('No command matches.')
    await page.keyboard.press('Enter')
    await expect(palette(page)).toBeVisible()
  })

  test('a command that has a shortcut shows its keys in the list, and the ones without show none (#109)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('history.undo')
    const undo = page.locator('[role="option"][data-command="history.undo"]')
    await expect(undo.getByTestId('palette-keys')).toHaveText('Ctrl+Z')
    await search(page).fill('transport.stop')
    await expect(page.locator('[role="option"][data-command="transport.stop"]')).toBeVisible()
    await expect(page.getByTestId('palette-keys')).toHaveCount(0)
  })
})

const RULER = 28
const LANE = 44
const BAR = 3840
type Block = { id: string; row: number; start: number; length: number; clip: string }
const blocks = async (page: Page): Promise<Block[]> => JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]')

/** A clip of one bar by a double click on the first track's row, at the first bar, then the focus on it. */
async function firstClip(page: Page) {
  await expect.poll(async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))).toBeGreaterThan(0)
  await page.getByTestId('arr-zoom-out').click()
  await page.getByTestId('arr-zoom-out').click()
  const stage = page.getByTestId('arr-stage')
  const box = (await stage.boundingBox())!
  const ppt = Number(await stage.getByTestId('timegrid').getAttribute('data-px-per-tick'))
  await page.mouse.dblclick(box.x + (BAR / 2) * ppt, box.y + RULER + LANE / 2)
  await expect.poll(async () => (await blocks(page)).length).toBe(1)
  const block = (await blocks(page))[0]!
  await page.locator(`[data-testid=arr-item][data-block="${block.id}"]`).focus()
  return block
}

test.describe('the palette for a musician (#926)', () => {
  for (const [lang, query, label, goTo, goToQuery] of [
    ['en', 'lengthen', 'Lengthen to…', 'Go to', 'go to'],
    ['fr', 'allonger', 'Allonger jusqu’à…', 'Aller à', 'aller à'],
  ] as const) {
    test(`in ${lang}: the gestures are found by their names and run like their keys, on the clip that had the focus`, async ({ page }) => {
      const { errors } = watch(page)
      await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/app')
      await start(page)
      await firstClip(page)
      await page.keyboard.press('Control+k')
      await search(page).fill(query)
      const option = page.locator('[role="option"]').first()
      await expect(option).toContainText(label)
      // No agent name on the line, no accent grave in its summary.
      await expect(option.locator('.name')).toHaveCount(0)
      await expect(option).not.toContainText('`')
      await expect(option.getByTestId('palette-keys')).toHaveText('Ctrl+Shift+L')
      await page.keyboard.press('Enter')
      await expect(palette(page)).toBeHidden()
      // The dialog of the shortcut opens, for the clip that was focused before the palette.
      await expect(page.getByTestId('lengthen-dialog')).toBeVisible()
      await page.getByTestId('lengthen-field').fill('5')
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await blocks(page)).map((b) => b.start + b.length)[0]!).toBe(5 * BAR)

      // "Go to" opens its own field.
      await page.keyboard.press('Control+k')
      await search(page).fill(goToQuery)
      await expect(page.locator('[role="option"]').first()).toContainText(goTo)
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog', { name: goTo })).toBeVisible()
      await page.keyboard.press('Escape')
      expect(errors).toEqual([])
    })
  }

  test('Step entry and Whole song run in their views, from another view', async ({ page }) => {
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await firstClip(page)
    const zoom = async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))
    const zoomed = await zoom()
    await page.keyboard.press('Control+k')
    await search(page).fill('whole song')
    await page.keyboard.press('Enter')
    await expect(palette(page)).toBeHidden()
    // The timeline fitted the song: its zoom changed.
    await expect.poll(zoom).not.toBe(zoomed)
    await page.keyboard.press('Control+k')
    await search(page).fill('step entry')
    await expect(page.locator('[role="option"]').first().getByTestId('palette-keys')).toHaveText('Alt+E')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('roll-step-entry')).toHaveAttribute('aria-pressed', 'true')
    expect(errors).toEqual([])
  })

  test('New clip, Add a marker and the shortcut list run from the palette', async ({ page }) => {
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await expect(page.getByTestId('arrangement')).toBeVisible()
    const run = async (query: string) => {
      await page.keyboard.press('Control+k')
      await search(page).fill(query)
      await page.keyboard.press('Enter')
      await expect(palette(page)).toBeHidden()
    }
    await run('new clip at the playhead')
    await expect.poll(async () => (await blocks(page)).length).toBe(1)
    await run('marker at the playhead')
    await expect(page.getByTestId('arr-marker')).toHaveCount(1)
    await run('keyboard shortcuts')
    await expect(page.getByTestId('shortcuts-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })

  for (const [lang, transpose, semitones, uses, resize, end, to] of [
    ['en', 'transpose notes', 'Semitones', 'On the 3 selected notes.', 'resize a placement', 'end', 'To (bar.beat)'],
    ['fr', 'transposer', 'Demi-tons', 'Sur les 3 notes sélectionnées.', 'redimensionner un placement', 'end', 'À (mesure.temps)'],
  ] as const) {
    test(`in ${lang}: transposes the selected notes of the open clip and ends the selected placement at a bar, with no identifier typed (#926)`, async ({
      page,
    }) => {
      test.setTimeout(120_000)
      const { errors } = watch(page)
      await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
      await page.setViewportSize({ width: 1400, height: 900 })
      await page.goto('/app')
      await start(page)
      await page.getByTestId('panel-piano-roll').click()
      await page.getByTestId('roll-create-clip').click()
      const roll = page.getByTestId('piano-roll')
      await expect(roll).toHaveAttribute('data-note-count', '0')
      await expect.poll(async () => Number(await page.getByTestId('roll-stage').getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
      const stage = page.getByTestId('roll-stage')
      const box = (await stage.boundingBox())!
      const ppt = Number(await page.getByTestId('roll-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))
      const scrollY = Number(await stage.getAttribute('data-scroll-y'))
      const at = (tick: number, pitch: number) => [box.x + tick * ppt, box.y + 28 + (127 - pitch) * 16 - scrollY + 8] as const
      for (const [tick, pitch] of [
        [200, 60],
        [1100, 62],
        [2100, 64],
      ] as const)
        await page.mouse.click(...at(tick, pitch))
      const pitches = async () => (JSON.parse((await roll.getAttribute('data-notes')) ?? '[]') as { pitch: number }[]).map((n) => n.pitch)
      await expect.poll(pitches).toEqual([60, 62, 64])
      await page.getByTestId('roll-stage').getByTestId('timegrid').focus()
      await page.keyboard.press('Control+a')
      await expect(roll).toHaveAttribute('data-selected-count', '3')

      await page.keyboard.press('Control+k')
      await search(page).fill(transpose)
      await page.keyboard.press('Enter')
      const form = page.getByTestId('palette-form')
      await expect(form).toBeVisible()
      // The degrees and the semitones are asked (both optional, #1096), labelled in the language of the interface; no identifier, no JSON.
      await expect(form.locator('[data-field]')).toHaveCount(2)
      await expect(form.locator('label').nth(1)).toContainText(semitones)
      await expect(page.getByTestId('palette-uses').filter({ hasText: uses })).toHaveCount(1)
      await form.locator('[data-field]').nth(1).fill('2')
      await page.keyboard.press('Enter')
      await expect(palette(page)).toBeHidden()
      await expect.poll(pitches).toEqual([62, 64, 66])

      // The clip is placed in the timeline: select it there, then end it at bar 5 (a position typed as "Go to").
      const block = (await blocks(page))[0]!
      expect(block.start).toBe(0)
      const arr = (await page.getByTestId('arr-stage').boundingBox())!
      const arrPpt = Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))
      await page.mouse.click(arr.x + (BAR / 2) * arrPpt, arr.y + RULER + LANE / 2)
      await expect(page.locator(`[data-testid=arr-item][data-block="${block.id}"]`)).toHaveAttribute('aria-selected', 'true')
      await page.keyboard.press('Control+k')
      await search(page).fill(resize)
      await page.keyboard.press('Enter')
      await expect(form.locator('[data-testid="palette-needs"]')).toHaveCount(0)
      await expect(form.locator('label').filter({ hasText: to })).toHaveCount(1)
      await form.locator('select[data-field]').first().selectOption(end)
      await form.locator('input[data-field]').fill('5')
      await page.keyboard.press('Enter')
      await expect(palette(page)).toBeHidden()
      await expect.poll(async () => (await blocks(page)).map((b) => b.start + b.length)[0]!).toBe(4 * BAR)
      expect(errors).toEqual([])
    })
  }

  test('in French: the scale and the tonic are the lists of the Scale button and a track is made from lists (#935)', async ({ page }) => {
    const { errors } = watch(page)
    await page.addInitScript(() => localStorage.setItem('faulk.lang', 'fr'))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('tonalité')
    await page.keyboard.press('Enter')
    const form = page.getByTestId('palette-form')
    await expect(form).toBeVisible()
    // Two lists, named like the transport's button; nothing to type.
    await expect(form.locator('input')).toHaveCount(0)
    await expect(form.locator('select[data-field]')).toHaveCount(2)
    const mode = form.locator('#palette-field-mode')
    await expect(mode.locator('option', { hasText: 'Dorien' })).toHaveCount(1)
    await expect(mode.locator('option', { hasText: 'Mineure naturelle' })).toHaveCount(1)
    await form.locator('#palette-field-root').selectOption({ label: 'Ré' })
    await mode.selectOption({ label: 'Dorien' })
    await page.getByTestId('palette-run').click()
    await expect(palette(page)).toBeHidden()
    await expect(page.getByTestId('transport-scale')).toContainText('Ré')
    await expect(page.getByTestId('transport-scale')).toContainText('dor')

    // A track is made from lists too: its kind, its instrument and its colour, nothing left to type, empty is "not given".
    await page.keyboard.press('Control+k')
    await search(page).fill('créer une piste')
    await page.keyboard.press('Enter')
    await expect(form.locator('#palette-field-kind option', { hasText: 'Piste audio' })).toHaveCount(1)
    await expect(form.locator('#palette-field-instrument option', { hasText: 'Oscillator' })).toHaveCount(1)
    await expect(form.locator('#palette-field-color option', { hasText: 'Corail' })).toHaveCount(1)
    await expect(form.getByText('Tape null')).toHaveCount(0)
    await form.locator('#palette-field-kind').selectOption({ label: 'Piste MIDI' })
    await form.locator('#palette-field-color').selectOption({ label: 'Autre (#rrggbb)' })
    await form.locator('#palette-field-color-other').fill('#12ab34')
    await page.getByTestId('palette-run').click()
    await expect(palette(page)).toBeHidden()
    expect(errors).toEqual([])
  })

  test('a command that needs a selection says so, without a field to type an identifier or JSON in (#926)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('transpose notes')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-needs')).toContainText('first')
    await expect(page.getByTestId('palette-form').locator('[data-field]')).toHaveCount(0)
    await expect(page.getByTestId('palette-run')).toBeDisabled()
    await page.getByTestId('palette-back').click()
    await search(page).fill('rename the project')
    await page.keyboard.press('Enter')
    // The field starts on the current name.
    await expect(page.getByTestId('palette-form').locator('[data-field]').first()).not.toHaveValue('')
  })

  test('lists no command for the agents until a > is typed, and shows Space on Play', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('restore')
    await expect(page.getByTestId('palette-status')).toHaveText('No command matches.')
    await search(page).fill('>restore')
    await expect(page.locator('[role="option"][data-command="track.restore"]')).toBeVisible()
    await expect(page.locator('[role="option"][data-command="track.restore"] .name')).toHaveText('track.restore')
    await search(page).fill('play')
    await expect(page.locator('[role="option"][data-command="transport.play"]').getByTestId('palette-keys')).toHaveText('Space')
    await search(page).fill('ctrl')
    await expect(page.locator('[role="option"][data-command="history.undo"]')).toBeVisible()
  })
})

// #978: "Insert time" and "Delete time" start at the playhead's bar, say what is kept at the end of a deletion, and the history
// and the undo notice say them in words, in the language of the page.
for (const [lang, insertName, deleteName, positionLabel, keptHint, inserted, deleted, undone] of [
  [
    'en',
    'insert time',
    'delete time',
    'Position (bar.beat)',
    'The position typed here is kept: with a start of 41, 45 removes bars 41 to 44.',
    'Insert 2 bars at bar 3',
    'Delete bars 3 to 4',
    'Undone: Delete bars 3 to 4',
  ],
  [
    'fr',
    'insérer du temps',
    'supprimer du temps',
    'Position (mesure.temps)',
    'La position tapée ici est conservée : si tu pars de 41, 45 supprime les mesures 41 à 44.',
    'Insérer 2 mesures à la mesure 3',
    'Supprimer les mesures 3 à 4',
    'Annulé : Supprimer les mesures 3 à 4',
  ],
] as const) {
  test(`in ${lang}: the time edits start at the playhead's bar, say what is kept, and are named in the history (#978)`, async ({ page }) => {
    test.setTimeout(120_000)
    const { errors } = watch(page)
    await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    test.skip(
      (await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function',
      'the command hook exists in the dev server only',
    )
    // A clip far in the song gives the time edits something to move; the playhead goes to the middle of bar 3.
    await page.evaluate(() => {
      const w = window as unknown as { __faulkRun(c: object): void; __faulkView(): { project: { tracks: Record<string, unknown> } } }
      const track = Object.keys(w.__faulkView().project.tracks)[0]!
      w.__faulkRun({ type: 'clip.create', track, at: { at: 'arrangement', start: 10 * 3840 } })
      w.__faulkRun({ type: 'transport.seek', tick: 2 * 3840 + 1000 })
    })
    await expect.poll(() => page.getByTestId('transport-position').innerText()).toMatch(/^0?3\./)

    const form = page.getByTestId('palette-form')
    await page.keyboard.press('Control+k')
    await search(page).fill(insertName)
    await page.keyboard.press('Enter')
    await expect(form.locator('label').filter({ hasText: positionLabel })).toHaveCount(1)
    await expect(form.locator('input[data-field]').first()).toHaveValue('3')
    await form.locator('input[data-field]').nth(1).fill('2')
    await page.keyboard.press('Enter')
    await expect(palette(page)).toBeHidden()

    await page.keyboard.press('Control+k')
    await search(page).fill(deleteName)
    await page.keyboard.press('Enter')
    await expect(form.locator('input[data-field]').first()).toHaveValue('3')
    await expect(form.locator('.note').filter({ hasText: keptHint })).toHaveCount(1)
    await form.locator('input[data-field]').nth(1).fill('5')
    await page.keyboard.press('Enter')
    await expect(palette(page)).toBeHidden()

    await page.getByTestId('panel-history').click()
    const rows = page.getByTestId('history-entry')
    await expect(rows.first()).toContainText(deleted)
    await expect(rows.nth(1)).toContainText(inserted)
    await page.getByTestId('nav-arrangement').click()
    await page.keyboard.press('Control+z')
    await expect(page.getByTestId('arr-said')).toHaveText(undone)
    expect(errors).toEqual([])
  })
}

// #1249: the focus on every opening (whatever closed the palette before), the apostrophe in the search, the details of the forms.
const play = (page: Page) => page.getByTestId('transport-play')

test.describe('the palette keeps the focus and the details of its forms (#1249)', () => {
  test('reopened after a form closed by Escape, by a run or by Escape from the list, the search holds the focus', async ({ page }) => {
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    // Opens, checks the focus, types a text with spaces (Space would play if it went to the page), then clears it.
    const reopen = async (typed: string) => {
      await page.keyboard.press('Control+k')
      await expect(search(page)).toBeFocused()
      await page.keyboard.type(typed)
      await expect(search(page)).toHaveValue(typed)
      await expect(play(page)).toHaveAttribute('aria-pressed', 'false')
    }
    // A form, then Escape.
    await page.keyboard.press('Control+k')
    await search(page).fill('tempo')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-form')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(palette(page)).toBeHidden()
    await reopen('a b ')
    // A form, then a run.
    await search(page).fill('tempo')
    await page.keyboard.press('Enter')
    await page.keyboard.type('130')
    await page.keyboard.press('Enter')
    await expect(palette(page)).toBeHidden()
    await reopen('c d ')
    // The list, then Escape.
    await page.keyboard.press('Escape')
    await expect(palette(page)).toBeHidden()
    await reopen('e f ')
    // The form, Back, then Escape.
    await search(page).fill('tempo')
    await page.keyboard.press('Enter')
    await page.getByTestId('palette-back').click()
    await page.keyboard.press('Escape')
    await expect(palette(page)).toBeHidden()
    await reopen('g h ')
    // The form, then a click on the backdrop; the form, then the Run button.
    await search(page).fill('tempo')
    await page.keyboard.press('Enter')
    await page.mouse.click(5, 5)
    await expect(palette(page)).toBeHidden()
    await reopen('i j ')
    await search(page).fill('tempo')
    await page.keyboard.press('Enter')
    await page.getByTestId('palette-run').click()
    await expect(palette(page)).toBeHidden()
    await reopen('k l ')
    expect(errors).toEqual([])
  })

  test('the search takes the keyboard apostrophe for the typographic one', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('faulk.lang', 'fr'))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    for (const [typed, command] of [
      ["exporter l'audio", 'project.export_audio'],
      ["réglages de l'enregistrement", 'record.set_settings'],
      ["arrêter les clips d'une piste", 'launch.stop_track'],
    ] as const) {
      await search(page).fill(typed)
      await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', command)
    }
    await search(page).fill("d'une piste")
    await expect(page.locator('[role="option"][data-command="launch.stop_track"]')).toBeVisible()
    await expect(page.locator('[role="option"][data-command="track.set_color"]')).toBeVisible()
  })

  test('the tempo field starts selected, and a tempo out of range says the range', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('tempo')
    await page.keyboard.press('Enter')
    const field = page.getByTestId('palette-form').locator('[data-field]').first()
    await expect(field).toBeFocused()
    await page.keyboard.type('118')
    await expect(field).toHaveValue('118')
    await field.fill('5')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-form').getByRole('alert')).toContainText('between 20 and 999')
    await expect(palette(page)).toBeVisible()
  })

  test('a level has no "null" in its help, and a new track starts on a MIDI track', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('mixer.set_volume')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-form')).toBeVisible()
    await expect(page.getByTestId('palette-form').getByText(/null/i)).toHaveCount(0)
    await page.getByTestId('palette-back').click()
    await search(page).fill('track.create')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-form').locator('#palette-field-kind')).toHaveValue('midi')
    await page.getByTestId('palette-run').click()
    await expect(palette(page)).toBeHidden()
  })

  test('the commands of the file flow are not listed, even after a >', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await start(page)
    await page.keyboard.press('Control+k')
    await search(page).fill('>project')
    await expect(page.locator('[role="option"][data-command="project.keep_mine"]')).toHaveCount(0)
    await expect(page.locator('[role="option"][data-command="project.open_recent"]')).toHaveCount(0)
    await expect(page.locator('[role="option"][data-command="project.choose_helper_folder"]')).toHaveCount(1)
    await expect(page.locator('[role="option"] .label').filter({ hasText: /^project [a-z]/ })).toHaveCount(0)
  })
})
