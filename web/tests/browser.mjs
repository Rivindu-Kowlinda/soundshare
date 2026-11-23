// Integration test only. Two isolated Chrome processes share a recording of the
// sender's speaker graph as the second process's virtual microphone input.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const origin = process.env.TEST_ORIGIN || 'http://127.0.0.1:4173'
const dir = await mkdtemp(join(tmpdir(), 'soundshare-browser-'))
const audioFile = join(dir, 'speaker.wav')
const fixture = fileURLToPath(new URL('../public/test-card.png', import.meta.url))
const problems = []
const launches = []
async function launch(extra = []) {
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: true,
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', ...extra],
  })
  launches.push(browser)
  const context = await browser.newContext({ viewport: { width: 1360, height: 940 } })
  context.setDefaultTimeout(20000)
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('request', (r) => {
    if (r.method() !== 'GET' || ![origin, 'null'].includes(new URL(r.url()).origin))
      problems.push(`Unexpected request: ${r.method()} ${r.url()}`)
  })
  page.on('websocket', () => {
    if (!process.env.TEST_DEV_SERVER) problems.push('Unexpected WebSocket')
  })
  return { browser, context, page }
}

try {
  const sender = await launch()
  const { page } = sender
  await page.goto(origin)
  await page.getByRole('heading', { name: 'Image transfer, over sound.' }).waitFor()
  await page.getByRole('link', { name: /Send an image/ }).click()
  await page.locator('input[type=file]').setInputFiles(fixture)
  await page.getByAltText('Compressed image preview').waitFor()
  await page.getByLabel('Transmission mode').selectOption('fast')
  await page.getByLabel('Gap between packets').selectOption('0')
  const expected = await page
    .getByAltText('Compressed image preview')
    .evaluate(async (img) => Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer())))
  const total = Math.ceil(expected.length / 100)
  assert.ok(total >= 3, 'The fixture must expose multiple intermediate preview states.')
  async function previewAt(portal, count, sender) {
    const action = sender ? 'played' : 'received'
    await portal
      .getByText(`${count} / ${total} image frames ${action}`, { exact: true })
      .waitFor({ timeout: 150000 })
    const name = sender
      ? 'Image frames played through the speaker'
      : 'Image frames received through the microphone'
    return portal.getByRole('img', { name }).evaluate((canvas) => {
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      return Array.from(data)
    })
  }
  const coverage = (pixels) => pixels.filter((v, i) => i % 4 === 3 && v > 0).length
  // Tap post-gain samples in the test page. The tap has silent output and
  // survives until the sender releases its AudioContext at playback completion.
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start
    window.testSchedule = []
    AudioBufferSourceNode.prototype.start = function (when, ...args) {
      window.testSchedule.push({ when, duration: this.buffer.duration })
      return start.call(this, when, ...args)
    }
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...args) {
      if (this instanceof AnalyserNode && target instanceof AudioDestinationNode) {
        const ctx = this.context
        const tap = ctx.createScriptProcessor(4096, 1, 1)
        window.testPcm = []
        window.testRate = ctx.sampleRate
        tap.onaudioprocess = (e) => window.testPcm.push(e.inputBuffer.getChannelData(0).slice())
        connect.call(this, tap)
        connect.call(tap, target)
      }
      return connect.call(this, target, ...args)
    }
  })
  await sender.context.setOffline(true)
  await page.getByRole('button', { name: 'Start Transmission' }).click()
  const first = await previewAt(page, 1, true)
  const second = await previewAt(page, 2, true)
  assert.ok(
    coverage(first) > 0 && coverage(second) > coverage(first) && coverage(second) < second.length / 4,
  )
  await page
    .getByText('Playback complete. Check the receiver for verification.')
    .waitFor({ timeout: 180000 })
  const schedule = await page.evaluate(() => window.testSchedule)
  for (let i = 1; i < schedule.length; i++) {
    assert.ok(
      Math.abs(schedule[i].when - schedule[i - 1].when - schedule[i - 1].duration) < 1 / 48000,
      'Adjacent frames must share a sample boundary in gapless mode.',
    )
  }
  const wave = await page.evaluate(() => {
    const rate = window.testRate
    const count = window.testPcm.reduce((n, block) => n + block.length, 0) + rate * 3
    const wav = new Uint8Array(44 + count * 2),
      dv = new DataView(wav.buffer)
    const tag = (index, text) => wav.set(new TextEncoder().encode(text), index)
    tag(0, 'RIFF')
    dv.setUint32(4, wav.length - 8, true)
    tag(8, 'WAVE')
    tag(12, 'fmt ')
    dv.setUint32(16, 16, true)
    dv.setUint16(20, 1, true)
    dv.setUint16(22, 1, true)
    dv.setUint32(24, rate, true)
    dv.setUint32(28, rate * 2, true)
    dv.setUint16(32, 2, true)
    dv.setUint16(34, 16, true)
    tag(36, 'data')
    dv.setUint32(40, count * 2, true)
    let offset = 44 + rate * 4
    for (const block of window.testPcm)
      for (const sample of block) {
        dv.setInt16(offset, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true)
        offset += 2
      }
    let encoded = ''
    for (let i = 0; i < wav.length; i += 8192)
      encoded += String.fromCharCode(...wav.subarray(i, i + 8192))
    return btoa(encoded)
  })
  await writeFile(audioFile, Buffer.from(wave, 'base64'))
  await page.getByRole('button', { name: 'Repeat transmission' }).click()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await page.getByText('Playback stopped. Repeat to send the same session.').waitFor()
  await sender.browser.close()
  console.log('Captured completed browser playback and verified repeat/stop.')

  const rx = await launch([
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-audio-capture=${audioFile}`,
  ])
  await rx.page.goto(origin + '/receiver')
  await rx.page.getByRole('button', { name: 'Start Listening' }).click()
  await rx.page.getByText('Microphone active · decoder ready').waitFor()
  await rx.context.setOffline(true)
  assert.deepEqual(await previewAt(rx.page, 1, false), first)
  assert.ok(await rx.page.getByRole('button', { name: 'Download image' }).isDisabled())
  assert.deepEqual(await previewAt(rx.page, 2, false), second)
  console.log(
    'Verified the first two progressive preview strips against the corresponding sender frames.',
  )
  await rx.page.getByText('Verified · SHA-256 matched').waitFor({ timeout: 180000 })
  const verified = rx.page.getByAltText('Verified reconstructed image')
  await verified.waitFor()
  assert.ok(
    await verified.evaluate(async (img) => {
      await img.decode()
      return img.naturalWidth === 32 && img.naturalHeight === 32
    }),
  )
  const downloadStarted = rx.page.waitForEvent('download')
  await rx.page.getByRole('link', { name: 'Download image' }).click()
  const download = await downloadStarted
  assert.deepEqual(await readFile(await download.path()), Buffer.from(expected))
  await rx.page.getByRole('button', { name: 'Stop listening' }).click()
  await rx.page.getByText('Microphone off').waitFor()
  await rx.page.getByRole('button', { name: 'Reset' }).click()
  assert.equal(await rx.page.getByRole('button', { name: 'Download image' }).isDisabled(), true)
  assert.deepEqual(problems, [])
  console.log(
    `Verified ${expected.length} exact compressed bytes through Chrome's AudioWorklet and ggwave worker with both transfers offline.`,
  )
} finally {
  for (const browser of launches) await browser.close()
  await rm(dir, { recursive: true, force: true })
}
