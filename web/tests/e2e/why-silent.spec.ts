import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #1104: what explains a track that is silent or that pumps. A Compressor listening to another track shows "Listens to <track>"
// on the mixer strip and on the track header, a click on it opens that device and gives the card the focus; a track the launch grid
// holds shows "Plays from the grid"; Sluice's card draws the level of its source with its two thresholds marked, from the engine's
// own report. English and French. Real worklet and engine; the dev hooks build the tracks and play the notes, the pages are clicked.

const TEXTS = {
  en: {
    addComp: 'Add Compressor to the track',
    addGate: 'Add Sluice to the track',
    listens: 'Listens to Kick',
    grid: 'Plays from the grid',
    level: 'Detection level',
  },
  fr: {
    addComp: 'Ajouter Compressor à la piste',
    addGate: 'Ajouter Sluice à la piste',
    listens: 'Écoute Kick',
    grid: 'Joue depuis la grille',
    level: 'Niveau de détection',
  },
} as const

type Hooks = {
  __faulkRun: (c: unknown) => unknown
  __faulkView: () => { project: { tracks: Record<string, { name: string }>; scenes: Record<string, unknown> } }
}

type DeviceHooks = { __faulkView: () => { project: { tracks: Record<string, { devices: Record<string, { source: unknown }> }> } } }

type AgentHooks = { __faulkAgent: (c: unknown) => Promise<unknown> }

const run = (page: Page, command: unknown) => page.evaluate((c) => (window as unknown as Hooks).__faulkRun(c), command)

async function trackIds(page: Page) {
  return page.evaluate(() => {
    const byName: Record<string, string> = {}
    for (const [id, t] of Object.entries((window as unknown as Hooks).__faulkView().project.tracks)) byName[t.name] = id
    return byName
  })
}

async function start(page: Page, lang: 'en' | 'fr') {
  await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').first().click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  const first = Object.keys(await trackIds(page))
  const pad = (await trackIds(page))[first[0]!]!
  await run(page, { type: 'track.rename', track: pad, name: 'Pad' })
  await run(page, { type: 'track.create', kind: 'midi', name: 'Kick' })
  await expect(page.getByTestId('track-list')).toHaveAttribute('data-track-count', '2')
  return { pad, kick: (await trackIds(page)).Kick! }
}

const levelOf = async (page: Page) => Number(((await page.getByTestId('source-meter-value').textContent()) ?? '').replace('−', '-').replace(/[<\sdB]/g, ''))

for (const lang of ['en', 'fr'] as const) {
  const x = TEXTS[lang]

  test(`a listening device shows its source on the strip and on the header, and a click opens it, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    const { pad } = await start(page, lang)
    await page.getByTestId('nav-mixer').click()
    const strip = page.locator(`[data-testid="mixer-strip"][data-track="${pad}"]`)
    // Nothing listens: no chip.
    await expect(strip.getByTestId('why-chips')).toHaveCount(0)

    await page.getByTestId('mixer-devices').first().click()
    const panel = page.getByTestId('bottom-panel')
    await panel.getByRole('button', { name: x.addComp, exact: true }).click()
    const card = panel.getByTestId('device-card').filter({ hasText: 'Compressor' })
    await card.getByTestId('device-sidechain').selectOption({ label: 'Kick' })

    // The chip names the source; the device keeps its English name in the hint.
    const chip = strip.getByTestId('why-listens')
    await expect(chip).toHaveText(x.listens)
    await expect(chip).toHaveAttribute('title', lang === 'en' ? /Compressor on Pad listens to Kick/ : /Compressor sur Pad écoute Kick/)
    await page.screenshot({ path: `test-results/why-strip-${lang}.png` })

    // The track header of the arrangement says the same.
    await page.getByTestId('nav-arrangement').click()
    const header = page.locator(`[data-testid="track-header"][data-track="${pad}"]`)
    await expect(header.getByTestId('why-listens')).toHaveText(x.listens)
    await page.screenshot({ path: `test-results/why-header-${lang}.png` })

    // A click opens the device: the other track is selected, the panel is on the devices, and the card has the focus.
    await run(page, { type: 'view.select_track', track: null })
    await page.getByTestId('nav-mixer').click()
    await strip.getByTestId('why-listens').click()
    await expect(strip).toHaveAttribute('aria-current', 'true')
    const opened = page.getByTestId('bottom-panel').getByTestId('device-card').filter({ hasText: 'Compressor' })
    await expect(opened).toBeFocused()

    // Back to its own track: the chip goes.
    await opened.getByTestId('device-sidechain').selectOption({ index: 0 })
    await expect(strip.getByTestId('why-chips')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test(`an agent shows a device through view.show_device and the page follows, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    const { pad, kick } = await start(page, lang)
    await page.getByTestId('nav-mixer').click()
    await page.getByTestId('mixer-devices').first().click()
    const panel = page.getByTestId('bottom-panel')
    await panel.getByRole('button', { name: x.addComp, exact: true }).click()
    const device = await page.evaluate((id) => Object.keys((window as unknown as DeviceHooks).__faulkView().project.tracks[id]!.devices).pop()!, pad)
    // Another track is selected, the arrangement is shown: the call brings the page to the card.
    await run(page, { type: 'view.select_track', track: kick })
    await page.getByTestId('nav-arrangement').click()
    const answer = await page.evaluate(
      ([track, d]) => (window as unknown as AgentHooks).__faulkAgent({ type: 'view.show_device', track, device: d }),
      [pad, device],
    )
    expect(answer).toMatchObject({ status: 'applied' })
    const card = page.getByTestId('bottom-panel').getByTestId('device-card').filter({ hasText: 'Compressor' })
    await expect(card).toBeFocused()
    // A device that is not on that track is refused, and the page stays where it is.
    const refused = await page.evaluate(
      ([track, d]) => (window as unknown as AgentHooks).__faulkAgent({ type: 'view.show_device', track, device: d }),
      [kick, device],
    )
    expect(refused).toMatchObject({ status: 'refused', error: { code: 'not_found' } })
    expect(errors.filter((e) => !e.includes('refused a command'))).toEqual([])
  })

  test(`the track name keeps its room beside the chip and the volume, and the chip still opens the device, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    const { pad } = await start(page, lang)
    // A long source name makes the chip as wide as it can be.
    await run(page, { type: 'track.create', kind: 'midi', name: lang === 'en' ? 'Kick drum bus' : 'Batterie principale' })
    await page.getByTestId('nav-mixer').click()
    await page.getByTestId('mixer-devices').first().click()
    const panel = page.getByTestId('bottom-panel')
    await panel.getByRole('button', { name: x.addComp, exact: true }).click()
    await panel
      .getByTestId('device-card')
      .filter({ hasText: 'Compressor' })
      .getByTestId('device-sidechain')
      .selectOption({ label: lang === 'en' ? 'Kick drum bus' : 'Batterie principale' })
    await page.getByTestId('nav-arrangement').click()
    const header = page.locator(`[data-testid="track-header"][data-track="${pad}"]`)
    const other = page.locator('[data-testid="track-header"]').nth(1)
    // The header column is 276 px at every window width: the widths show it stays so. The PO's case: a lane of volume (its count button
    // sits at the row's end), the default height, a low row, a track armed, one the grid holds (its way back button).
    await run(page, { type: 'track.rename', track: pad, name: 'Accords' })
    await run(page, { type: 'automation.lane.create', track: pad, target: { mixer: { param: 'gain' } } })
    await run(page, { type: 'track.arm', track: pad, armed: true })
    const toggle = header.getByTestId('arr-automation-toggle')
    await expect(toggle).toBeVisible()
    for (const [width, height] of [
      [1440, null],
      [1024, null],
      [1024, 28],
    ] as const) {
      await page.setViewportSize({ width, height: 900 })
      await run(page, { type: 'track.set_height', track: pad, height })
      for (const hover of [false, true]) {
        // The pointer on another row first, then on the one measured.
        await other.hover()
        if (hover) await header.hover()
        const chip = header.getByTestId('why-listens')
        await expect(chip).toBeVisible()
        const label = `${width}px, height ${height}, hover ${hover}`
        const name = await header.getByTestId('track-name').evaluate((el) => el.getBoundingClientRect().width)
        // "Accords" is 7 letters; at least 5 characters of the name stay (about 36 px).
        expect(name, label).toBeGreaterThanOrEqual(36)
        const box = await chip.boundingBox()
        expect(box!.width, `chip, ${label}`).toBeGreaterThan(10)
        const row = await header.boundingBox()
        for (const el of [chip, toggle, header.getByTestId('arr-arm'), header.getByTestId('arr-meter')]) {
          const r = await el.boundingBox()
          expect(r!.x + r!.width, label).toBeLessThanOrEqual(row!.x + row!.width + 0.5)
        }
        if (hover) await expect(header.getByTestId('lane-volume')).toBeVisible()
      }
    }
    // Hovered or not, the chip opens the device.
    await header.hover()
    await header.getByTestId('why-listens').click()
    await expect(page.getByTestId('bottom-panel').getByTestId('device-card').filter({ hasText: 'Compressor' })).toBeFocused()
    // The grid holds the track too: its label and the way back button take room as well, the name keeps its own.
    await run(page, { type: 'scene.create' })
    const scene = await page.evaluate(() => Object.keys((window as unknown as Hooks).__faulkView().project.scenes)[0]!)
    await run(page, { type: 'clip.create', track: pad, at: { at: 'slot', scene } })
    await run(page, { type: 'launch.scene', scene })
    await expect(header.getByTestId('arr-back-track')).toBeVisible({ timeout: 15_000 })
    await run(page, { type: 'track.set_height', track: pad, height: null })
    const held = await header.getByTestId('track-name').evaluate((el) => el.getBoundingClientRect().width)
    expect(held, 'held by the grid').toBeGreaterThanOrEqual(36)
    const rowBox = await header.boundingBox()
    const backBox = await header.getByTestId('arr-back-track').boundingBox()
    expect(backBox!.x + backBox!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 0.5)
    expect(errors).toEqual([])
  })

  test(`a track held by the grid says so on the strip and on the header, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    const { pad } = await start(page, lang)
    await run(page, { type: 'scene.create' })
    const scene = await page.evaluate(() => Object.keys((window as unknown as Hooks).__faulkView().project.scenes)[0]!)
    await run(page, { type: 'clip.create', track: pad, at: { at: 'slot', scene } })
    const clip = await page.evaluate(
      (t) =>
        Object.entries(
          (window as unknown as { __faulkView(): { project: { tracks: Record<string, { clips: Record<string, { slot: string | null }> }> } } }).__faulkView()
            .project.tracks[t]!.clips,
        ).find(([, c]) => c.slot !== null)![0],
      pad,
    )
    await page.getByTestId('nav-mixer').click()
    const strip = page.locator(`[data-testid="mixer-strip"][data-track="${pad}"]`)
    await expect(strip.getByTestId('why-grid')).toHaveCount(0)
    await run(page, { type: 'launch.clip', clip })
    await expect(strip.getByTestId('why-grid')).toHaveText(x.grid, { timeout: 15_000 })
    await page.getByTestId('nav-arrangement').click()
    const header = page.locator(`[data-testid="track-header"][data-track="${pad}"]`)
    await expect(header.getByTestId('why-grid')).toHaveText(x.grid)
    // Given back to its timeline, the chip goes.
    await page.getByTestId('arr-back-track').click()
    await expect(header.getByTestId('why-grid')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test(`Sluice draws the level of its source with its two thresholds, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    const { kick } = await start(page, lang)
    await page.getByTestId('nav-mixer').click()
    await page.getByTestId('mixer-devices').first().click()
    const panel = page.getByTestId('bottom-panel')
    await panel.getByRole('button', { name: x.addGate, exact: true }).click()
    const card = panel.getByTestId('device-card').filter({ hasText: 'Sluice' })
    const meter = card.getByTestId('source-meter')
    await expect(meter.getByText(x.level, { exact: true })).toBeVisible()
    // The thresholds' defaults: opens at -30, closes under -36.
    await expect(meter.getByTestId('source-mark-open')).toHaveAttribute('data-db', '-30')
    await expect(meter.getByTestId('source-mark-close')).toHaveAttribute('data-db', '-36')

    // The kick (muted: it still triggers) is its source: the level follows the kick, then falls.
    await card.getByTestId('device-sidechain').selectOption({ label: 'Kick' })
    await run(page, { type: 'mixer.set_mute', track: kick, mute: true })
    await expect.poll(() => levelOf(page), { timeout: 8000 }).toBeLessThan(-60)
    await run(page, { type: 'live.note_on', track: kick, note: 48, velocity: 127 })
    await expect.poll(() => levelOf(page), { timeout: 8000 }).toBeGreaterThan(-30)
    await expect(meter.getByRole('meter')).toHaveAttribute('aria-valuetext', /dB\./)
    await page.screenshot({ path: `test-results/why-level-${lang}.png` })
    // #1153: a held note keeps the gate open, above its opening threshold, out of its hold; the recent peak is a mark of its own.
    const state = card.getByTestId('gate-state')
    await expect(state).toHaveAttribute('data-state', 'open')
    await expect(state).toHaveAttribute('data-holding', 'false')
    await expect(meter.getByTestId('source-peak')).toBeVisible()
    await expect(meter.getByRole('meter')).toHaveAttribute('aria-valuetext', lang === 'en' ? /Recent peak −?\d/ : /Crête récente −?\d/)
    await run(page, { type: 'live.note_off', track: kick, note: 48 })
    await expect.poll(() => levelOf(page), { timeout: 8000 }).toBeLessThan(-60)

    // #1153: short hits (the kick's oscillator cut to a click) open the gate and let it close before the next one. Sampled at every
    // frame for three seconds, the card never shows the gate closed with the level at or above its opening threshold, and an open gate
    // under its closing threshold says it holds.
    const osc = await page.evaluate(
      (t) =>
        Object.entries((window as unknown as DeviceHooks).__faulkView().project.tracks[t]!.devices).find(([, d]) =>
          JSON.stringify(d.source).includes('faulk.osc_synth'),
        )![0],
      kick,
    )
    for (const [param, value] of [
      ['attack', 0.002],
      ['decay', 0.01],
      ['sustain', 0],
      ['release', 0.002],
    ] as const)
      await run(page, { type: 'device.set_param', device: osc, param, value })
    const samples = await page.evaluate(
      async ({ t }) => {
        const hooks = window as unknown as { __faulkRun: (c: unknown) => unknown }
        const card = [...document.querySelectorAll('[data-testid="device-card"]')].find((c) => c.textContent?.includes('Sluice'))!
        const seen: { state: string; holding: string; level: number }[] = []
        const timers: number[] = []
        for (let i = 0; i < 11; i++) {
          timers.push(window.setTimeout(() => hooks.__faulkRun({ type: 'live.note_on', track: t, note: 48, velocity: 100 }), i * 270))
          timers.push(window.setTimeout(() => hooks.__faulkRun({ type: 'live.note_off', track: t, note: 48 }), i * 270 + 15))
        }
        const end = performance.now() + 3200
        await new Promise<void>((done) => {
          const tick = () => {
            const s = card.querySelector('[data-testid="gate-state"]')!
            const v = card.querySelector('[data-testid="source-meter-value"]')!.getAttribute('data-db') ?? ''
            seen.push({
              state: s.getAttribute('data-state') ?? '',
              holding: s.getAttribute('data-holding') ?? '',
              level: v === '' ? Number.NaN : Number(v),
            })
            if (performance.now() < end) requestAnimationFrame(tick)
            else done()
          }
          requestAnimationFrame(tick)
        })
        return seen
      },
      { t: kick },
    )
    expect(samples.filter((s) => s.state === 'closed' && s.level >= -30)).toEqual([])
    expect(samples.filter((s) => s.state === 'open' && s.level < -36 && s.holding !== 'true')).toEqual([])
    expect(samples.some((s) => s.state === 'open')).toBe(true)
    expect(samples.some((s) => s.state === 'closed')).toBe(true)

    // Inverted, the gate turns the sound down at the opening threshold: the marks say so, never "opens at" beside "Closed".
    const gateId = (await card.getAttribute('data-device'))!
    await run(page, { type: 'device.set_param', device: gateId, param: 'invert', value: 1 })
    await expect(meter.getByRole('meter')).toHaveAttribute(
      'aria-valuetext',
      lang === 'en' ? /Turns the sound down at −30\.0 dB\. Lets it back under −36\.0 dB\./ : /Baisse le son à −30\.0 dB\. Le laisse revenir sous −36\.0 dB\./,
    )
    await run(page, { type: 'device.set_param', device: gateId, param: 'invert', value: 0 })
    await expect(meter.getByRole('meter')).toHaveAttribute('aria-valuetext', lang === 'en' ? /Opens at −30\.0 dB/ : /S’ouvre à −30\.0 dB/)

    // A closing threshold above the opening one counts as the opening one: the card marks it there.
    await card.getByTestId('param-close').getByRole('slider').focus()
    await page.keyboard.press('End')
    await expect(meter.getByTestId('source-mark-close')).toHaveAttribute('data-db', '-30')

    // Bypassed: no level.
    await card.getByRole('button', { name: lang === 'en' ? 'Bypass Sluice' : 'Contourner Sluice', exact: true }).click()
    await expect(meter.getByTestId('source-meter-value')).toHaveText('– dB')
    expect(errors).toEqual([])
  })
}

for (const lang of ['en', 'fr'] as const) {
  test(`two settings of the same label name their device on the master chain, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    await start(page, lang)
    await page.getByTestId('nav-mixer').click()
    await page.getByTestId('mixer-master-devices').click()
    const panel = page.getByTestId('bottom-panel')
    await panel.getByRole('button', { name: lang === 'en' ? 'Add Compressor to the master' : 'Ajouter Compressor au master', exact: true }).click()
    await panel.getByRole('button', { name: lang === 'en' ? 'Add Ceiling to the master' : 'Ajouter Ceiling au master', exact: true }).click()
    // The knob, its typed readout and the Automate button name the device; the label shown does not change.
    const lookahead = panel.getByTestId('param-lookahead')
    const names = await lookahead.getByRole('slider').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
    const word = lang === 'en' ? 'Lookahead' : 'Anticipation'
    expect(names.sort()).toEqual([`${word} (Ceiling)`, `${word} (Compressor)`])
    await expect(panel.getByTestId('device-card').first().getByTestId('param-lookahead').getByTestId('value-readout')).toHaveAttribute(
      'aria-label',
      /^(Lookahead|Anticipation) \((Compressor|Ceiling)\), /,
    )
    await expect(panel.getByRole('button', { name: new RegExp(`${word} [(](Compressor|Ceiling)[)]`) })).toHaveCount(4)
    // A shared choice (the release mode) is a radio group that names its device too; a label alone in the chain keeps its plain name.
    const groups = await panel
      .getByTestId('param-release_mode')
      .getByRole('radiogroup')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
    expect(groups).toHaveLength(2)
    // (French words the two devices' release modes differently: nothing is shared there, so nothing is scoped.)
    if (lang === 'en') for (const g of groups) expect(g).toMatch(/\((Compressor|Ceiling)\)$/)
    await expect(panel.getByTestId('device-card').first().getByTestId('param-threshold').getByRole('slider')).toHaveAttribute('aria-label', /^[^(]+$/)
    expect(errors).toEqual([])
  })
}
