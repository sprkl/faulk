import { expect, test, type Page } from '@playwright/test'
import { watch } from './support'

// The Journey page (#495): prerendered, readable without JavaScript, with its own players and a
// visualiser. The audio comes from a CDN in production; here every `track.mp3` is answered with a
// short generated WAV (open CORS, like the CDN), so the test never depends on the network.

/** A 4 s stereo 16-bit WAV: a 220 Hz tone, loud enough for the analyser to see. */
function tone(seconds = 4, rate = 22050): Buffer {
  const frames = seconds * rate
  const data = Buffer.alloc(frames * 4)
  for (let i = 0; i < frames; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 0.5 * 32767)
    data.writeInt16LE(v, i * 4)
    data.writeInt16LE(v, i * 4 + 2)
  }
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(2, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 4, 28)
  head.writeUInt16LE(4, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

const WAV = tone()

async function fakeCdn(page: Page) {
  await page.route('https://raw.githubusercontent.com/sprkl/faulk-journey/main/tracks/**/track.mp3', (route) =>
    route.fulfill({ status: 200, body: WAV, headers: { 'content-type': 'audio/wav', 'access-control-allow-origin': '*' } }),
  )
}

const players = (page: Page) => page.locator('[data-fk-player]')

for (const lang of ['en', 'fr'] as const) {
  test(`journey, ${lang}: every entry shows its cover, player, texts and links, with no console error`, async ({ page }) => {
    const { errors } = watch(page)
    await fakeCdn(page)
    await page.goto(`/${lang}/journey`)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(page.locator('h1')).toBeVisible()
    const articles = page.locator('main article')
    const count = await articles.count()
    expect(count).toBeGreaterThanOrEqual(3)
    // The index lists the latest days (up to 4); the months follow the feed.
    await expect(page.locator('main nav.index ol > li')).toHaveCount(Math.min(4, count))
    await expect(page.locator('#archive a').first()).toHaveAttribute('href', new RegExp(`${lang}/journey/\\d{4}-\\d{2}$`))
    // Every entry's title leads to its own page.
    await expect(articles.locator('a.permalink')).toHaveCount(count)
    for (let i = 0; i < count; i++) {
      const a = articles.nth(i)
      await expect(a.locator('svg[role=img]')).toHaveAttribute('aria-label', /.+/)
      await expect(a.locator('[data-fk-player]')).toHaveCount(1)
      await expect(a.locator('a[href*="faulk-journey/blob/main/tracks/"][href$="/sheet.md"]')).toHaveCount(1)
      await expect(a.locator('a[href$="/track.mid"]')).toHaveCount(1)
      await expect(a.locator('a[href^="https://github.com/sprkl/faulk/issues/362#issuecomment-"]')).toHaveCount(1)
      // The day's project opens in Faulk (#497): the DAW, asked to open the pack on the journey repository (raw.githubusercontent.com).
      const open = a.getByTestId('open-in-faulk')
      await expect(open).toHaveText(lang === 'en' ? 'Open in Faulk' : 'Ouvrir dans Faulk')
      const href = new URL((await open.getAttribute('href'))!, page.url())
      expect(href.pathname).toBe('/app')
      expect(href.searchParams.get('open')).toMatch(
        /^https:\/\/raw\.githubusercontent\.com\/sprkl\/faulk-journey\/main\/tracks\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/project\.faulkpack$/,
      )
      await expect(a.locator('h2, h3').first()).not.toBeEmpty()
      // The style profile a run applied is said once, discreetly, by the entry that has one (#506).
      const style = a.getByTestId('entry-style')
      if ((await a.getAttribute('id')) === 'day-2026-11-03')
        await expect(style).toHaveText(lang === 'en' ? 'Style profile: morzak' : 'Profil de style : morzak')
      else if ((await a.getAttribute('id')) === 'day-2026-10-31') await expect(style).toHaveCount(0)
    }
    // The page's own controls replaced the native ones.
    await expect(page.locator('html')).toHaveAttribute('data-fk-players', String(count))
    await expect(page.locator('[data-fk-controls]').first()).toBeVisible()
    await expect(page.locator('audio[data-fk-audio]').first()).toBeHidden()
    // The licence line.
    await expect(page.locator('a[rel~=license][href="https://creativecommons.org/licenses/by/4.0/"]')).toHaveCount(1)
    // The landing page's navigation leads here, and this page's language switch stays on it.
    await expect(page.locator('header nav a[aria-current=page]')).toHaveAttribute('href', new RegExp(`(^|/)${lang}/journey$`))
    await expect(page.locator('a[data-lang=fr]').first()).toHaveAttribute('href', new RegExp('(^|/)fr/journey$'))
    expect(errors).toEqual([])
  })
}

for (const lang of ['en', 'fr'] as const) {
  test(`journey, ${lang}: the day's own page says the style profile too (#506)`, async ({ page }) => {
    const { errors } = watch(page)
    await fakeCdn(page)
    await page.goto(`/${lang}/journey/2026-11-03-brume-sur-le-canal`)
    await expect(page.getByTestId('entry-style')).toHaveText(lang === 'en' ? 'Style profile: morzak' : 'Profil de style : morzak')
    await page.goto(`/${lang}/journey/2026-10-31-ligne-haute`)
    await expect(page.getByTestId('entry-style')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('journey: /journey moves a French reader to /fr/journey, and the landing page links to it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('faulk.lang', 'fr'))
  await page.goto('/journey')
  await expect(page).toHaveURL(/\/fr\/journey$/)
  await page.goto('/en')
  await expect(page.locator('header nav a[href$="en/journey"]')).toHaveText('Journey')
})

test('journey: without JavaScript the page reads, with the native audio controls', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL })
  const page = await context.newPage()
  await page.goto('/en/journey')
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.locator('main article').first()).toContainText(/\S/)
  const audio = page.locator('audio[data-fk-audio]').first()
  await expect(audio).toBeVisible()
  await expect(audio).toHaveAttribute('controls', '')
  await expect(audio).toHaveAttribute('crossorigin', 'anonymous')
  await expect(page.locator('[data-fk-controls]').first()).toBeHidden()
  // The form's caption needs the script: without it, it is empty and not read out, its height already kept (#1146).
  const caption = page.locator('[data-fk-caption]').first()
  await expect(caption.locator('[data-on]')).toHaveCount(0)
  await expect(caption.locator('span').first()).toBeHidden()
  await expect(caption).toHaveAttribute('aria-hidden', 'true')
  expect((await caption.boundingBox())!.height).toBeGreaterThan(15)
  await context.close()
})

test('journey: play, pause, seek from the keyboard, one track at a time, and the visualiser runs', async ({ page }) => {
  const { errors } = watch(page)
  await fakeCdn(page)
  await page.goto('/en/journey')
  const first = players(page).nth(0)
  const second = players(page).nth(1)
  const play = first.locator('button[data-fk-play]')
  await expect(play).toHaveAttribute('aria-label', /^Play /)

  // Keyboard: Tab to the button, Space plays.
  await play.focus()
  await page.keyboard.press('Space')
  await expect(first).toHaveAttribute('data-state', 'playing')
  await expect(play).toHaveAttribute('aria-label', /^Pause /)
  await expect.poll(() => first.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.3)
  // The media's own length replaced the stated one.
  await expect(first.locator('[data-fk-total]')).toHaveText('0:04')

  // The visualiser draws over the cover, fed by the analyser.
  const stage = page.locator(`#${await first.getAttribute('data-fk-stage-id')}`)
  await expect(stage).toHaveClass(/is-live/)
  await expect(stage.locator('canvas.fk-live-canvas')).toHaveCount(1)
  await expect
    .poll(() =>
      stage.locator('canvas').evaluate((c: HTMLCanvasElement) => {
        // Some pixel off the ink background: the foci and the waveform are drawn.
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
        let lit = 0
        for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 200) lit++
        return lit
      }),
    )
    .toBeGreaterThan(0)

  // Seek with the keyboard: End, then Home; the spoken value follows.
  const seek = first.locator('input[data-fk-seek]')
  await seek.focus()
  await page.keyboard.press('Home')
  await expect(seek).toHaveAttribute('aria-valuetext', /^0:0\d of 0:04$/)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => first.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThanOrEqual(3)

  // Another track starts: the first one stops.
  await second.locator('button[data-fk-play]').click()
  await expect(second).toHaveAttribute('data-state', 'playing')
  await expect(first).not.toHaveAttribute('data-state', 'playing')
  expect(await first.locator('audio').evaluate((a: HTMLAudioElement) => a.paused)).toBe(true)

  // Pause.
  await second.locator('button[data-fk-play]').click()
  await expect(second).toHaveAttribute('data-state', 'paused')
  await expect(page.locator('.is-live')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('journey: under reduced motion the track plays with no visualiser', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', baseURL })
  const page = await context.newPage()
  const { errors } = watch(page)
  await fakeCdn(page)
  await page.goto('/en/journey')
  const first = players(page).nth(0)
  await first.locator('button[data-fk-play]').click()
  await expect(first).toHaveAttribute('data-state', 'playing')
  await expect.poll(() => first.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.3)
  await page.waitForTimeout(500)
  await expect(page.locator('canvas.fk-live-canvas')).toHaveCount(0)
  expect(errors).toEqual([])
  await context.close()
})

test('journey: reduced motion switched on during playback drops the visualiser, the track plays on, and it comes back once switched off', async ({ page }) => {
  const { errors } = watch(page)
  await fakeCdn(page)
  await page.goto('/en/journey')
  const first = players(page).nth(0)
  const play = first.locator('button[data-fk-play]')
  await play.click()
  await expect(page.locator('canvas.fk-live-canvas')).toHaveCount(1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('canvas.fk-live-canvas')).toHaveCount(0)
  await expect(first).toHaveAttribute('data-state', 'playing')
  const t = await first.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)
  await expect.poll(() => first.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(t)
  // Back to motion: the next play brings the visualiser back.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await play.click()
  await expect(first).toHaveAttribute('data-state', 'paused')
  await play.click()
  await expect(page.locator('canvas.fk-live-canvas')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('journey: an audio file that fails says so and offers the link', async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/sprkl/faulk-journey/main/tracks/**/track.mp3', (route) => route.fulfill({ status: 404, body: '' }))
  await page.goto('/en/journey')
  const first = players(page).nth(0)
  await first.locator('button[data-fk-play]').click()
  await expect(first).toHaveAttribute('data-state', 'error')
  await expect(first.locator('[data-fk-error]')).toBeVisible()
  await expect(first.locator('button[data-fk-play]')).toBeDisabled()
})

test('journey: no audio is fetched before a play', async ({ page }) => {
  const audio: string[] = []
  page.on('request', (r) => {
    if (/\/track\.mp3$/.test(r.url())) audio.push(r.url())
  })
  await fakeCdn(page)
  await page.goto('/en/journey')
  await expect(page.locator('html')).toHaveAttribute('data-fk-players', /\d+/)
  await page.mouse.wheel(0, 4000)
  await page.waitForTimeout(500)
  expect(audio).toEqual([])
  for (const el of await page.locator('audio[data-fk-audio]').all()) await expect(el).toHaveAttribute('preload', 'none')
  await players(page).first().locator('button[data-fk-play]').click()
  await expect.poll(() => audio.length).toBeGreaterThan(0)
  expect(new Set(audio).size).toBe(1)
})

for (const lang of ['en', 'fr'] as const) {
  test(`journey, ${lang}: a month's archive and a day's page, with the way between them`, async ({ page }) => {
    const { errors } = watch(page)
    await fakeCdn(page)
    await page.goto(`/${lang}/journey`)
    // The months list leads to an archive of that month's days.
    await page.locator('#archive a').first().click()
    await expect(page).toHaveURL(new RegExp(`/${lang}/journey/\\d{4}-\\d{2}$`))
    await expect(page.locator('h1')).not.toBeEmpty()
    const days = page.locator('main article')
    expect(await days.count()).toBeGreaterThan(0)
    // Every day of the archive can be opened in Faulk too.
    await expect(days.getByTestId('open-in-faulk')).toHaveCount(await days.count())
    await expect(page.locator('#archive a[aria-current=page]')).toHaveCount(1)
    // A day's title leads to its own page: the entry with its player and its actions, as everywhere.
    const title = (await days.first().locator('a.permalink').textContent())!.trim()
    await days.first().locator('a.permalink').click()
    await expect(page).toHaveURL(new RegExp(`/${lang}/journey/\\d{4}-\\d{2}-\\d{2}-[a-z0-9-]+$`))
    await expect(page.locator('h1')).toHaveText(title)
    // Escaped: a title may hold regex characters, such as "Floraison (v2)".
    await expect(page).toHaveTitle(new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    await expect(page.locator('[data-fk-player]')).toHaveCount(1)
    await expect(page.locator('[data-fk-actions] a')).toHaveCount(4)
    // The language switch stays on this day.
    const other = lang === 'en' ? 'fr' : 'en'
    const day = new URL(page.url()).pathname.split('/').pop()!
    await expect(page.locator(`header a[data-lang=${other}]`)).toHaveAttribute('href', new RegExp(`${other}/journey/${day}$`))
    // Back to its month.
    await page.locator('.crumbs a').nth(1).click()
    await expect(page).toHaveURL(new RegExp(`/${lang}/journey/\\d{4}-\\d{2}$`))
    expect(errors).toEqual([])
  })
}

test('journey: an unprefixed day page moves a French reader to /fr', async ({ page }) => {
  await page.goto('/en/journey')
  const day = (await page.locator('a.permalink').first().getAttribute('href'))!.split('/').pop()!
  await page.addInitScript(() => localStorage.setItem('faulk.lang', 'fr'))
  await page.goto(`/journey/${day}`)
  await expect(page).toHaveURL(new RegExp(`/fr/journey/${day}$`))
})

test('journey: the section playing is marked, follows a seek, stays on pause and one track at a time (#851)', async ({ page }) => {
  const { errors } = watch(page)
  await fakeCdn(page)
  // A track long enough to cross every section of the entry under test: made below from its form, before any play.
  let long = tone(1, 8000)
  await page.route('https://raw.githubusercontent.com/sprkl/faulk-journey/main/tracks/**/track.mp3', (route) => {
    // Byte ranges, like the CDN, so that the browser can seek far into the file.
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '')
    const headers = { 'content-type': 'audio/wav', 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' }
    if (!range) return route.fulfill({ status: 200, body: long, headers })
    const from = Number(range[1])
    const to = range[2] ? Math.min(Number(range[2]), long.length - 1) : long.length - 1
    return route.fulfill({ status: 206, body: long.subarray(from, to + 1), headers: { ...headers, 'content-range': `bytes ${from}-${to}/${long.length}` } })
  })
  await page.goto('/en/journey')
  const first = players(page).nth(0)
  const second = players(page).nth(1)
  const form = page.locator(`[data-fk-form="${await first.getAttribute('data-fk-stage-id')}"]`)
  const current = form.locator('li[aria-current]')
  const bpm = Number(await form.getAttribute('data-bpm'))
  // The sections' lengths in beats: not always four a bar (the bar of 2/4 of Crue, #1012).
  const bars = await form.locator('li').evaluateAll((lis) => lis.map((li) => Number((li as HTMLElement).dataset.beats)))
  const startOf = (i: number) => (bars.slice(0, i).reduce((a, b) => a + b, 0) * 60) / bpm
  const audio = first.locator('audio')
  // The seeks below stay inside the generated track: the form's length plus a margin.
  long = tone(Math.ceil(startOf(bars.length)) + 10, 8000)

  // Nothing is marked before a play.
  await expect(current).toHaveCount(0)
  await first.locator('button[data-fk-play]').click()
  await expect(first).toHaveAttribute('data-state', 'playing')
  await expect(current).toHaveCount(1)
  await expect(form.locator('li').nth(0)).toHaveAttribute('aria-current', 'true')

  // A seek into the second section moves the mark, and into the last one too.
  await audio.evaluate((a: HTMLAudioElement, t) => (a.currentTime = t), startOf(1) + 0.5)
  await expect(form.locator('li').nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(current).toHaveCount(1)
  await audio.evaluate((a: HTMLAudioElement, t) => (a.currentTime = t), startOf(bars.length - 1) + 0.5)
  await expect(form.locator('li').nth(bars.length - 1)).toHaveAttribute('aria-current', 'true')

  // Pause: the mark stays; a seek while paused still moves it.
  await first.locator('button[data-fk-play]').click()
  await expect(first).toHaveAttribute('data-state', 'paused')
  await expect(current).toHaveCount(1)
  await audio.evaluate((a: HTMLAudioElement) => (a.currentTime = 0.5))
  await expect(form.locator('li').nth(0)).toHaveAttribute('aria-current', 'true')

  // Another track starts: the first form keeps its place (paused) and the second one gets its own mark.
  await first.locator('button[data-fk-play]').click()
  await second.locator('button[data-fk-play]').click()
  await expect(second).toHaveAttribute('data-state', 'playing')
  await expect(page.locator('[data-fk-form] li[aria-current]')).toHaveCount(2)
  await expect(page.locator('[data-fk-player][data-state=playing]')).toHaveCount(1)
  // The end of the track clears the mark: play the first one again and let it end.
  await first.locator('button[data-fk-play]').click()
  await audio.evaluate((a: HTMLAudioElement) => (a.currentTime = a.duration - 0.3))
  await expect(first).toHaveAttribute('data-state', 'idle')
  await expect(form.locator('li[aria-current]')).toHaveCount(0)
  expect(errors).toEqual([])
})

test("journey: Crue's section with the bar of 2/4 is 62 beats, and the mark moves on to the next one in time (#1012)", async ({ page }) => {
  const { errors } = watch(page)
  await fakeCdn(page)
  // A track long enough to reach the end of the section: 112 bpm, 62 + 16 + ... beats; two minutes is plenty for the sections before it.
  const long = tone(240, 8000)
  await page.route('https://raw.githubusercontent.com/sprkl/faulk-journey/main/tracks/**/track.mp3', (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '')
    const headers = { 'content-type': 'audio/wav', 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' }
    if (!range) return route.fulfill({ status: 200, body: long, headers })
    const from = Number(range[1])
    const to = range[2] ? Math.min(Number(range[2]), long.length - 1) : long.length - 1
    return route.fulfill({ status: 206, body: long.subarray(from, to + 1), headers: { ...headers, 'content-range': `bytes ${from}-${to}/${long.length}` } })
  })
  // The day's own page: the main page lists only the latest days, and this one leaves it as new days come.
  await page.goto('/en/journey/2026-11-29-crue')
  const player = players(page).first()
  const form = page.locator(`[data-fk-form="${await player.getAttribute('data-fk-stage-id')}"]`)
  const items = form.locator('li')
  const bpm = Number(await form.getAttribute('data-bpm'))
  // The fifth section, bars 49 to 64, is 16 bars drawn and 62 beats played; the others are four a bar.
  await expect(items.nth(4)).toHaveAttribute('data-bars', '16')
  await expect(items.nth(4)).toHaveAttribute('data-beats', '62')
  await expect(items.nth(3)).toHaveAttribute('data-beats', '64')
  const startOfNext = (((8 + 8 + 16 + 16 + 16) * 4 - 2) * 60) / bpm
  await player.locator('button[data-fk-play]').click()
  await expect(player).toHaveAttribute('data-state', 'playing')
  const audio = player.locator('audio')
  // 0.2 s after the end of the fifth section: with four beats a bar the mark would still be on it for another second.
  await audio.evaluate((a: HTMLAudioElement, t) => (a.currentTime = t), startOfNext + 0.2)
  await expect(items.nth(5)).toHaveAttribute('aria-current', 'true')
  // 0.2 s before it, the fifth section is still the one marked.
  await audio.evaluate((a: HTMLAudioElement, t) => (a.currentTime = t), startOfNext - 0.2)
  await expect(items.nth(4)).toHaveAttribute('aria-current', 'true')
  expect(errors).toEqual([])
})

test('journey: under reduced motion the playing section is marked, without moving fill (#851)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', baseURL })
  const page = await context.newPage()
  const { errors } = watch(page)
  await fakeCdn(page)
  await page.goto('/en/journey')
  const first = players(page).nth(0)
  await first.locator('button[data-fk-play]').click()
  const form = page.locator(`[data-fk-form="${await first.getAttribute('data-fk-stage-id')}"]`)
  await expect(form.locator('li[aria-current]')).toHaveCount(1)
  await expect(form.locator('li[aria-current]')).toHaveAttribute('style', /--p: 1/)
  expect(errors).toEqual([])
  await context.close()
})

for (const [lang, size, touch] of [
  ['en', { width: 1280, height: 900 }, false],
  ['fr', { width: 390, height: 844 }, true],
] as const) {
  test(`journey: the form's caption reads the whole name of the section playing, pointed at or tapped, ${lang} at ${size.width}px (#1146)`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ baseURL, viewport: size, hasTouch: touch, isMobile: touch })
    const page = await context.newPage()
    const { errors } = watch(page)
    await fakeCdn(page)
    await page.goto(`/${lang}/journey`)
    const first = players(page).nth(0)
    const form = page.locator(`[data-fk-form="${await first.getAttribute('data-fk-stage-id')}"]`)
    const caption = form.locator('xpath=following-sibling::*[@data-fk-caption]')
    const items = form.locator('li')
    const full = async (i: number) =>
      `${(await items.nth(i).locator('.name').textContent())!.trim()} · ${(await items.nth(i).locator('.count').textContent())!.trim()}`
    // Idle: the caption is there, empty, and holds its height.
    await expect(caption).toBeVisible()
    const on = caption.locator('[data-on]')
    await expect(on).toHaveCount(0)
    const before = (await caption.boundingBox())!.height
    // Pointed at: a hover, or a tap; any tap or move elsewhere lets go.
    if (touch) await items.nth(1).tap()
    else await items.nth(1).hover()
    await expect(on).toHaveText(await full(1))
    // Whatever the section, the caption keeps its height (the longest name wraps, the room is already there).
    for (let i = 0; i < (await items.count()); i++) {
      if (touch) await items.nth(i).tap()
      else await items.nth(i).hover()
      await expect(on).toHaveText(await full(i))
      expect((await caption.boundingBox())!.height).toBe(before)
    }
    // Playing: the caption reads the playing section ...
    await first.locator('button[data-fk-play]').click()
    await expect(items.nth(0)).toHaveAttribute('aria-current', 'true')
    await expect(on).toHaveText(await full(0))
    // Paused, the mark stays where it is: the rest of the test does not race the end of the short track.
    await first.locator('button[data-fk-play]').click()
    await expect(first).toHaveAttribute('data-state', 'paused')
    await expect(items.nth(0)).toHaveAttribute('aria-current', 'true')
    // ... the pointed section wins over it; letting go shows the playing one again.
    // (The mouse clicked Play and stays where it was: the tap scrolls the page, and a section sliding under that
    // idle mouse would be hovered, and win over the tap. Park it in the corner first.)
    if (touch) await page.mouse.move(0, 0)
    if (touch) await items.nth(1).tap()
    else await items.nth(1).hover()
    await expect(on).toHaveText(await full(1))
    if (touch) await page.locator('h1').first().tap()
    else await page.mouse.move(0, 0)
    await expect(on).toHaveText(await full(0))
    if (!touch) {
      // The keyboard: Tab onto a section points it (a real :focus-visible), Tab on moves the caption along.
      await page.mouse.move(0, 0)
      await items.nth(0).focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expect(items.nth(0)).toBeFocused()
      await expect(on).toHaveText(await full(0))
      await page.keyboard.press('Tab')
      await expect(on).toHaveText(await full(1))
      await items.nth(1).blur()
      // A mouse click focuses the section: moving away must still give the caption back to the playing one.
      await items.nth(1).click()
      await page.mouse.move(0, 0)
      await expect(on).toHaveText(await full(0))
    }
    expect(errors).toEqual([])
    await context.close()
  })
}
