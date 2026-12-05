import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1103: the keys of the Keyboard tab play. A press holds the note for as long as the button is down (the live commands, so the
// selected MIDI track sounds), a drag glides over the keys, and a note ends whatever ends the gesture. Every note that sounds
// lights its key, the computer keyboard's included; a drum kit's keys carry the names of its sounds. Real worklet, engine and
// project core; the per-track peaks of the hidden `feedback` element say which track sounds.

const peaks = async (page: Page) => ((await page.getByTestId('feedback').getAttribute('data-track-peaks')) ?? '').split(',').map(Number)
const trackPeak = async (page: Page, track = 0) => (await peaks(page))[track] ?? 0
const masterPeak = async (page: Page) => Number(await page.getByTestId('feedback').getAttribute('data-master-peak'))
const key = (page: Page, note: number) => page.getByTestId(`piano-key-${note}`)
const lit = async (page: Page) =>
  (await page.locator('[data-testid^=piano-key-][data-on=true]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-note'))))).sort(
    (a, b) => a - b,
  )

async function center(page: Page, note: number) {
  const box = (await key(page, note).boundingBox())!
  // The lower part of the key: a black key covers the top of the white ones beside it.
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.85 }
}
async function overKey(page: Page, note: number) {
  const { x, y } = await center(page, note)
  await page.mouse.move(x, y, { steps: 4 })
}

async function start(page: Page, lang: 'en' | 'fr') {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  await expect(page.getByTestId('track-inspector')).toBeVisible()
  await page.getByTestId('panel-keyboard').click()
  await expect(page.getByTestId('keyboard-panel')).toBeVisible()
}

for (const lang of ['en', 'fr'] as const) {
  test(`the on-screen keys play and light up, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    await start(page, lang)
    // The strip is a group of named buttons, one Tab stop; the default octave starts at C4.
    await expect(page.getByRole('group', { name: lang === 'en' ? 'On-screen keyboard' : 'Clavier à l’écran' })).toBeVisible()
    await expect(key(page, 60)).toHaveAccessibleName('C4')
    await expect(key(page, 61)).toHaveAccessibleName('C♯4')
    await expect(key(page, 60)).toContainText('C4')
    await expect.poll(() => masterPeak(page), { timeout: 5000 }).toBeLessThan(0.001)

    // 1. A held note: it sounds, its key is lit, and both end with the button.
    await overKey(page, 60)
    await page.mouse.down()
    await expect.poll(() => trackPeak(page), { message: 'the note sounds while the button is down' }).toBeGreaterThan(0.05)
    expect(await lit(page)).toEqual([60])
    await page.waitForTimeout(600)
    expect(await trackPeak(page), 'still held after 600 ms').toBeGreaterThan(0.05)
    expect(await lit(page)).toEqual([60])
    await page.mouse.up()
    await expect.poll(() => masterPeak(page), { timeout: 5000, message: 'silent after the release' }).toBeLessThan(0.001)
    expect(await lit(page)).toEqual([])

    // 2. A drag over three keys: each one sounds and lights in turn, the one left goes dark.
    await overKey(page, 60)
    await page.mouse.down()
    await expect.poll(() => lit(page)).toEqual([60])
    await overKey(page, 62)
    await expect.poll(() => lit(page)).toEqual([62])
    expect(await trackPeak(page)).toBeGreaterThan(0.01)
    await overKey(page, 64)
    await expect.poll(() => lit(page)).toEqual([64])
    await expect.poll(() => trackPeak(page)).toBeGreaterThan(0.05)
    // 3. Released far from the strip: the note still ends.
    await page.mouse.move(5, 5, { steps: 6 })
    await expect.poll(() => lit(page)).toEqual([])
    await page.mouse.up()
    await expect.poll(() => masterPeak(page), { timeout: 5000 }).toBeLessThan(0.001)

    // 4. The pointer leaves the strip with the button down, then the button comes up: the note already ended with the move.
    await overKey(page, 67)
    await page.mouse.down()
    await expect.poll(() => lit(page)).toEqual([67])
    await page.mouse.move(5, 5, { steps: 3 })
    await page.mouse.up()
    await expect.poll(() => masterPeak(page), { timeout: 5000 }).toBeLessThan(0.001)

    // 5. The window losing the focus ends a held note.
    await overKey(page, 65)
    await page.mouse.down()
    await expect.poll(() => lit(page)).toEqual([65])
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect.poll(() => masterPeak(page), { timeout: 5000 }).toBeLessThan(0.001)
    await page.mouse.up()
    expect(await lit(page)).toEqual([])

    // 6. A note played elsewhere lights its key too: the computer keyboard (A is C4).
    await page.mouse.move(700, 100)
    await page.keyboard.down('KeyA')
    await expect.poll(() => lit(page)).toEqual([60])
    await page.keyboard.up('KeyA')
    await expect.poll(() => lit(page)).toEqual([])

    // 7. With the keyboard: Tab to a key, the arrows move, Space holds the note and its release ends it.
    await key(page, 60).focus()
    await page.keyboard.press('ArrowRight')
    await expect(key(page, 61)).toBeFocused()
    await page.keyboard.down('Space')
    await expect.poll(() => lit(page)).toEqual([61])
    await expect.poll(() => trackPeak(page)).toBeGreaterThan(0.05)
    await page.keyboard.up('Space')
    await expect.poll(() => masterPeak(page), { timeout: 5000 }).toBeLessThan(0.001)
    expect(errors.filter((e) => !/helper|WebSocket|ERR_CONNECTION/i.test(e))).toEqual([])
  })

  test(`a drum kit's keys carry the names of its sounds, played from the screen, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    await start(page, lang)
    await page.getByTestId('add-track').click()
    await page.getByRole('menuitem', { name: 'Drums', exact: true }).click()
    // The kit starts at octave 2: C2 is 36. The names are the descriptor's, in English in both languages.
    await expect(page.getByTestId('keys-octave')).toHaveText('Octave 2')
    const names: Record<number, [string, string]> = {
      36: ['Kick', 'C2'],
      38: ['Snare', 'D2'],
      39: ['Clap', 'D♯2'],
      42: ['Closed Hat', 'F♯2'],
      46: ['Open Hat', 'A♯2'],
    }
    for (const [note, [name, pitch]] of Object.entries(names)) {
      await expect(key(page, Number(note))).toContainText(name)
      await expect(key(page, Number(note))).toHaveAccessibleName(`${name} (${pitch})`)
    }
    await expect(key(page, 37)).not.toContainText(/Kick|Snare/)
    // A press on the kick sounds the drum track (the second one), and lights the key.
    await overKey(page, 36)
    await page.mouse.down()
    await expect.poll(() => trackPeak(page, 1), { message: 'the kick sounds' }).toBeGreaterThan(0.05)
    await expect.poll(() => lit(page)).toContain(36)
    await page.mouse.up()
    await expect.poll(() => masterPeak(page), { timeout: 8000 }).toBeLessThan(0.001)
    expect(errors.filter((e) => !/helper|WebSocket|ERR_CONNECTION/i.test(e))).toEqual([])
  })
}
