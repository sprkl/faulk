import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #191: the presets of a device in a real browser. The header of the Oscillator's card steps through
// its presets (one undo takes a load back), marks a turned knob as modified, saves into the
// project and into the library; the library is in the browser's storage and comes back after a reload.

const TEXTS = {
  en: {
    none: 'No preset',
    saveProject: 'Save as a preset of this project…',
    rename: 'Rename this preset…',
    remove: 'Delete this preset',
    renameAction: 'Rename',
    next: 'Next preset of Oscillator',
    prev: 'Previous preset of Oscillator',
    menu: 'Presets of Oscillator',
    saveLibrary: 'Save in my library…',
    name: 'Name of the preset',
    save: 'Save',
  },
  fr: {
    none: 'Aucun preset',
    saveProject: 'Enregistrer comme preset de ce projet…',
    rename: 'Renommer ce preset…',
    remove: 'Supprimer ce preset',
    renameAction: 'Renommer',
    next: 'Preset suivant de Oscillator',
    prev: 'Preset précédent de Oscillator',
    menu: 'Presets de Oscillator',
    saveLibrary: 'Enregistrer dans ma bibliothèque…',
    name: 'Nom du preset',
    save: 'Enregistrer',
  },
} as const

async function start(page: Page, lang: 'en' | 'fr') {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
}

for (const lang of ['en', 'fr'] as const) {
  test(`presets, ${lang}: step through, modified, undo, save to the library and find it after a reload`, async ({ page }) => {
    const x = TEXTS[lang]
    const { errors } = watch(page)
    await start(page, lang)
    const bar = page.getByTestId('preset-bar').first()
    await expect(bar.getByTestId('preset-name')).toHaveText(x.none)

    // Next: the first factory preset of the synth (by name: Glass Pluck), its values in the card.
    await bar.getByRole('button', { name: x.next }).click()
    await expect(bar.getByTestId('preset-name')).toHaveText('Glass Pluck')
    await expect(bar.getByTestId('preset-name')).toHaveAttribute('data-location', 'factory')
    await expect(bar.getByTestId('preset-modified')).toHaveCount(0)
    await bar.getByRole('button', { name: x.next }).click()
    await expect(bar.getByTestId('preset-name')).toHaveText('Round Bass')
    // One undo takes the whole load back.
    await page.keyboard.press('Control+z')
    await expect(bar.getByTestId('preset-name')).toHaveText('Glass Pluck')

    // A knob turned: modified.
    const card = page.getByTestId('device-card').first()
    await card.getByTestId('param-sustain').getByRole('slider').focus()
    await page.keyboard.press('ArrowUp')
    await expect(bar.getByTestId('preset-modified')).toBeVisible()

    // Save in the library under a name of its own.
    await bar.getByRole('button', { name: x.menu }).click()
    await page.getByRole('menuitem', { name: x.saveLibrary }).click()
    const field = page.getByRole('textbox', { name: x.name })
    // Typed key by key: a text field keeps the keys, no note is played.
    await field.fill('')
    await field.pressSequentially('My Pluck')
    await expect(field).toHaveValue('My Pluck')
    await page.getByTestId('preset-form').getByRole('button', { name: x.save, exact: true }).click()
    await expect(bar.getByTestId('preset-name')).toHaveText('My Pluck')
    await expect(bar.getByTestId('preset-name')).toHaveAttribute('data-location', 'library')
    await expect(bar.getByTestId('preset-modified')).toHaveCount(0)

    // The same settings saved in the project, renamed there, then deleted: the device keeps the name it knew.
    await bar.getByRole('button', { name: x.menu }).click()
    await page.getByRole('menuitem', { name: x.saveProject }).click()
    await field.fill('In Song')
    await page.getByTestId('preset-form').getByRole('button', { name: x.save, exact: true }).click()
    await expect(bar.getByTestId('preset-name')).toHaveAttribute('data-location', 'project')
    await bar.getByRole('button', { name: x.menu }).click()
    await page.getByRole('menuitem', { name: x.rename }).click()
    await field.fill('In Song 2')
    await page.getByTestId('preset-form').getByRole('button', { name: x.renameAction, exact: true }).click()
    await expect(bar.getByTestId('preset-name')).toHaveText('In Song 2')
    await bar.getByRole('button', { name: x.menu }).click()
    await page.getByRole('menuitem', { name: x.remove }).click()
    // The device keeps the name it knew, and the preset is gone: nothing to rename or delete any more.
    await expect(bar.getByTestId('preset-name')).toHaveText('In Song')
    await bar.getByRole('button', { name: x.menu }).click()
    await expect(page.getByRole('menuitem', { name: x.rename })).toBeDisabled()
    await expect(page.getByRole('menuitem', { name: x.remove })).toBeDisabled()
    await page.keyboard.press('Escape')

    // The library file is in the browser's storage, in the preset format.
    await expect
      .poll(() =>
        page.evaluate(async () => {
          let dir = await navigator.storage.getDirectory()
          for (const part of ['faulk', 'presets']) dir = await dir.getDirectoryHandle(part)
          const texts: string[] = []
          for await (const entry of (dir as unknown as { values(): AsyncIterable<FileSystemFileHandle> }).values())
            texts.push(await (await entry.getFile()).text())
          return texts.find((t) => t.includes('"My Pluck"')) ?? null
        }),
      )
      .toContain('"format": 1')

    // After a reload (a new project in the page), the library still has it.
    await page.reload()
    await page.getByTestId('engine-state').getByRole('button').click()
    await engineUp(page)
    // Through the panel alone (no page hook: the same in the production build): stepping through the
    // synth's presets meets it, in the library.
    const after = page.getByTestId('preset-bar').first()
    const seen: string[] = []
    for (let i = 0; i < 12 && !seen.includes('My Pluck'); i++) {
      await after.getByRole('button', { name: x.next }).click()
      seen.push((await after.getByTestId('preset-name').textContent()) ?? '')
    }
    expect(seen).toContain('My Pluck')
    await expect(after.getByTestId('preset-name')).toHaveAttribute('data-location', 'library')
    expect(errors).toEqual([])
  })
}

// #1099: a click or Enter on the name opens the device's list of presets: "No preset" first, the shown one marked, the
// arrows and a letter to move, a pick is `preset.load` (or `preset.clear` for "No preset"), one line of history each.
const LIST = {
  en: {
    none: 'No preset',
    pick: 'Choose a preset of Oscillator',
    menu: 'Presets of Oscillator',
    load: 'Load a preset',
    clear: 'Reset',
    fieldName: 'Name of the preset',
    saveProject: 'Save as a preset of this project…',
    save: 'Save',
    project: 'Project',
    remove: 'Delete this preset',
  },
  fr: {
    none: 'Aucun preset',
    pick: 'Choisir un preset de Oscillator',
    menu: 'Presets de Oscillator',
    load: 'Charger un preset',
    clear: "Rétablir les réglages d'origine",
    fieldName: 'Nom du preset',
    saveProject: 'Enregistrer comme preset de ce projet…',
    save: 'Enregistrer',
    project: 'Projet',
    remove: 'Supprimer ce preset',
  },
} as const

for (const lang of ['en', 'fr'] as const) {
  test(`preset list, ${lang}: mouse and keyboard, a letter, no preset, history and undo`, async ({ page }) => {
    const x = LIST[lang]
    const { errors } = watch(page)
    await start(page, lang)
    const bar = page.getByTestId('preset-bar').first()
    const name = bar.getByTestId('preset-name')
    const list = page.getByRole('menu', { name: x.menu })
    const marked = list.locator('[data-checked="true"]')
    // The history panel's line count and newest line, then back to the devices.
    const history = async () => {
      await page.getByTestId('panel-history').click()
      const rows = page.getByTestId('history-entry')
      const count = await rows.count()
      const first = count > 0 ? await rows.first().innerText() : ''
      await page.getByTestId('panel-devices').click()
      return { count, first }
    }
    // A pick adds exactly one line, named for the command.
    const oneLine = async (before: number, text: string) => expect.poll(history).toEqual({ count: before + 1, first: expect.stringContaining(text) })
    await expect(name).toHaveText(x.none)
    let lines = (await history()).count

    // Mouse: the list opens with "No preset" first and marked, then the factory presets by name (English in both languages).
    await bar.getByRole('button', { name: x.pick }).click()
    await expect(list).toBeVisible()
    await expect(list.getByRole('menuitemradio')).toHaveCount(5)
    await expect(list.getByRole('menuitemradio').nth(0)).toContainText(x.none)
    await expect(list.getByRole('menuitemradio').nth(1)).toContainText('Glass Pluck')
    await expect(list.getByRole('menuitemradio').nth(4)).toContainText('Square Lead')
    await expect(marked).toHaveCount(1)
    await expect(marked).toContainText(x.none)
    await list.getByRole('menuitemradio', { name: 'Round Bass' }).click()
    await expect(list).toBeHidden()
    await expect(name).toHaveText('Round Bass')
    await oneLine(lines, x.load)

    // Keyboard: Enter opens it on the shown preset; a letter goes to the next name that starts with it; Enter picks.
    await name.focus()
    await page.keyboard.press('Enter')
    await expect(list).toBeVisible()
    await expect(marked).toContainText('Round Bass')
    await expect(list.getByRole('menuitemradio', { name: 'Round Bass' })).toBeFocused()
    await page.keyboard.press('s')
    await expect(list.getByRole('menuitemradio', { name: 'Soft Pad' })).toBeFocused()
    await page.keyboard.press('s')
    await expect(list.getByRole('menuitemradio', { name: 'Square Lead' })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(list.getByRole('menuitemradio', { name: 'Soft Pad' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(list).toBeHidden()
    await expect(name).toHaveText('Soft Pad')
    await expect(name).toBeFocused()
    await oneLine(lines + 1, x.load)

    // A knob turned, then "No preset" (Home, Enter): the original settings, no preset, no "modified" mark.
    const card = page.getByTestId('device-card').first()
    const sustain = card.getByTestId('param-sustain').getByRole('slider')
    await sustain.focus()
    await page.keyboard.press('ArrowUp')
    await expect(bar.getByTestId('preset-modified')).toBeVisible()
    const turned = await sustain.getAttribute('aria-valuenow')
    lines = (await history()).count
    await name.focus()
    await page.keyboard.press('Enter')
    await expect(list.getByRole('menuitemradio', { name: 'Soft Pad' })).toBeFocused()
    await page.keyboard.press('Home')
    await expect(list.getByRole('menuitemradio').first()).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(name).toHaveText(x.none)
    await expect(bar.getByTestId('preset-modified')).toHaveCount(0)
    await oneLine(lines, x.clear)
    expect(await sustain.getAttribute('aria-valuenow')).not.toBe(turned)

    // One undo gives the device back as it was: Soft Pad with the knob turned.
    await page.keyboard.press('Control+z')
    await expect(name).toHaveText('Soft Pad')
    await expect(bar.getByTestId('preset-modified')).toBeVisible()
    await expect(sustain).toHaveAttribute('aria-valuenow', turned!)

    // Escape closes the list and gives the focus back to the name.
    await name.focus()
    await page.keyboard.press('Enter')
    await expect(list).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(list).toBeHidden()
    await expect(name).toBeFocused()

    // A preset of the project joins the list after the factory ones, under a line, marked "Project" and shown as the current one.
    await bar.getByRole('button', { name: x.menu }).click()
    await page.getByRole('menuitem', { name: x.saveProject }).click()
    const field = page.getByRole('textbox', { name: x.fieldName })
    await field.fill('In Song')
    await page.getByTestId('preset-form').getByRole('button', { name: x.save, exact: true }).click()
    await expect(name).toHaveText('In Song')
    await name.click()
    const items = list.getByRole('menuitemradio')
    await expect(items).toHaveCount(6)
    await expect(items.nth(5)).toContainText('In Song')
    await expect(items.nth(5)).toContainText(x.project)
    await expect(items.nth(5)).toHaveAttribute('data-checked', 'true')
    await expect(list.getByRole('separator')).toHaveCount(2)
    await expect(items.nth(5)).toBeFocused()
    await page.keyboard.press('Escape')

    // Deleted, the preset the device still names stays in the list: marked, not pickable (the focus starts on "No preset").
    await bar.getByRole('button', { name: x.menu }).click()
    await page.getByRole('menuitem', { name: x.remove }).click()
    await name.click()
    const gone = list.getByTestId('preset-pick-gone')
    await expect(gone).toContainText('In Song')
    await expect(gone).toBeDisabled()
    await expect(gone).toHaveAttribute('data-checked', 'true')
    await expect(items.first()).toBeFocused()
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })
}
