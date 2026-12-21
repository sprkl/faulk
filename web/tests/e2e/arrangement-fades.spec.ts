import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #1237: an audio placement fades in and out. The handles at the top corners of the clip drag each fade on the snap (one
// history entry per drag, the gesture label saying the length), the clip draws the fade, its name says it, the menu's
// "Fades…" sets both from the keyboard (beats, "0.5" or "0,5"), refuses fades longer than the clip, and undo takes each
// change back. Real worklet, engine and project core; the console stays clean.

test.describe.configure({ timeout: 240_000 })

const RULER = 28
const RATE = 44_100
/** Two bars of a steady tone at 120 bpm (3840 ticks a bar). */
const FRAMES = 4 * RATE
const BEAT = 960

function wav(): Buffer {
  const data = Buffer.alloc(FRAMES * 2)
  for (let i = 0; i < FRAMES; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / RATE) * 0.4 * 32_000), i * 2)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

type Placement = { clip: string; start: number; fade_in?: number; fade_out?: number }
type View = { project: { tracks: Record<string, { kind: string; clips: Record<string, unknown>; placements: Record<string, Placement> }> } }
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView())
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)
const done = (page: Page) => page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: unknown[] } }).__faulkHistory().undo.length)
const stage = (page: Page) => page.getByTestId('arr-stage')

const TEXTS = {
  en: { both: 'fade in 1 beat, fade out 0.5 beats', out: 'fade out 2 beats', label: 'Fade out 2 beats', menu: 'Fades…' },
  fr: { both: 'fondu d’entrée 1 temps, fondu de sortie 0.5 temps', out: 'fondu de sortie 2 temps', label: 'Fondu de sortie 2 temps', menu: 'Fondus…' },
}

for (const lang of ['en', 'fr'] as const) {
  test(`an audio clip fades in and out from its handles and from its menu (${lang})`, async ({ page }) => {
    const seen = watch(page)
    const x = TEXTS[lang]
    await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await page.getByTestId('engine-state').getByRole('button').click()
    await engineUp(page, 'Web')
    await skipWithoutDevHooks(page)

    // An audio track with the tone imported, placed at bar 1.
    await run(page, { type: 'track.create', kind: 'audio', name: 'Tone' })
    const track = Object.entries((await view(page)).project.tracks).find(([, t]) => t.kind === 'audio')![0]
    await run(page, { type: 'view.select_track', track })
    await page.getByTestId('panel-clips').click()
    const chooser = page.waitForEvent('filechooser')
    await page.getByTestId('audio-import-button').click()
    await (await chooser).setFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wav() })
    await expect(page.getByTestId('pool-clip')).toHaveCount(1)
    const clip = Object.keys((await view(page)).project.tracks[track]!.clips)[0]!
    expect(await run(page, { type: 'arrangement.place', clip, start: 0 })).toBe(true)
    const placement = async () => Object.values((await view(page)).project.tracks[track]!.placements)[0]!
    await page.getByTestId('nav-arrangement').click()
    await page.getByTestId('arr-snap').selectOption('beat')
    const cell = page.locator('[data-testid=arr-item]').first()
    await expect(cell).toHaveCount(1)
    await expect(cell).not.toHaveAttribute('aria-label', /fade|fondu/)

    // The clip's box: where its row is, and the ticks to x.
    const box = (await stage(page).boundingBox())!
    const ppt = Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
    const rows = await page.evaluate(() => {
      const item = document.querySelector('[data-testid=arr-item]') as HTMLElement
      return { top: parseFloat(item.style.top), height: parseFloat(item.style.height) }
    })
    const tickX = (tick: number) => box.x + tick * ppt
    const bandY = box.y + RULER + rows.top + 4
    const end = 2 * 3840

    // The fade-out's handle sits at the top right corner: dragged two beats in, with the label, one history entry.
    await page.mouse.move(tickX(end) - 2, bandY)
    await expect.poll(async () => Number(await stage(page).getAttribute('data-fade-handles'))).toBe(1)
    await expect(stage(page)).toHaveAttribute('data-fade-handle', 'out')
    const before = await done(page)
    await page.mouse.down()
    await page.mouse.move(tickX(end - BEAT), bandY, { steps: 4 })
    await page.mouse.move(tickX(end - 2 * BEAT) + 2, bandY, { steps: 4 })
    await expect(page.getByTestId('gesture-label')).toContainText(x.label)
    await page.mouse.up()
    await expect(page.getByTestId('gesture-label')).toHaveCount(0)
    await expect.poll(async () => (await placement()).fade_out).toBe(2 * BEAT)
    expect((await placement()).fade_in ?? 0).toBe(0)
    expect(await done(page)).toBe(before + 1)
    await expect(cell).toHaveAttribute('aria-label', new RegExp(x.out))
    await expect.poll(async () => Number(await stage(page).getAttribute('data-fades'))).toBe(1)
    if (process.env.FAULK_E2E_SHOTS) await page.screenshot({ path: `${process.env.FAULK_E2E_SHOTS}/fades-${lang}.png` })

    // Undo takes the drag back whole, redo brings it again.
    await page.keyboard.press('Control+z')
    await expect.poll(async () => (await placement()).fade_out ?? 0).toBe(0)
    await expect(cell).not.toHaveAttribute('aria-label', /fade|fondu/)
    await page.keyboard.press('Control+Shift+z')
    await expect.poll(async () => (await placement()).fade_out).toBe(2 * BEAT)

    // From the keyboard: the clip's menu, "Fades…", both lengths typed in beats.
    await cell.focus()
    await page.keyboard.press('Shift+F10')
    await page.getByRole('menuitem', { name: x.menu }).click()
    const dialog = page.getByTestId('fades-dialog')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('fades-in')).toHaveValue('0')
    await expect(page.getByTestId('fades-out')).toHaveValue('2')
    // Longer than the clip together: refused, said, nothing sent.
    await page.getByTestId('fades-in').fill('7')
    await page.getByTestId('fades-submit').click()
    await expect(page.getByTestId('fades-error')).toBeVisible()
    expect(await done(page)).toBe(before + 1)
    await page.getByTestId('fades-in').fill('1')
    await page.getByTestId('fades-out').fill(lang === 'fr' ? '0,5' : '0.5')
    await page.keyboard.press('Enter')
    await expect(dialog).toBeHidden()
    await expect.poll(async () => [(await placement()).fade_in, (await placement()).fade_out]).toEqual([BEAT, BEAT / 2])
    expect(await done(page)).toBe(before + 2)
    await expect(cell).toHaveAttribute('aria-label', new RegExp(x.both))
    await expect(cell).toBeFocused()

    // Undo: back to the dragged fade-out alone.
    await page.keyboard.press('Control+z')
    await expect.poll(async () => [(await placement()).fade_in ?? 0, (await placement()).fade_out]).toEqual([0, 2 * BEAT])
    expect(seen.errors).toEqual([])
  })
}
