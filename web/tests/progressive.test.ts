import { describe, expect, it } from 'vitest'
import { createModem, type Mode } from '../src/audio/modem'
import { quantize } from '../src/image/preview'
import { makeTransfer, parse, serialize } from '../src/protocol/packets'
import { gridSize, paintStrip, pixelRange } from '../src/protocol/preview'
import { Assembly } from '../src/protocol/reassembly'

const image = Uint8Array.from({ length: 330 }, (_, i) => (i * 197) & 255)
const total = 4
const { columns, rows } = gridSize(16, 11, total)
const colors = new Uint8ClampedArray(columns * rows * 4)
for (let i = 0; i < columns * rows; i++)
  colors.set(i % 2 ? [190, 0, 70, 255] : [20, 90, 170, 255], i * 4)
const format = { width: 16, height: 11, columns, rows, ...quantize(colors) }
const build = () => makeTransfer(image, 'image/webp', format)
function pixels(a: Assembly) {
  const grid = a.preview!
  const data = new Uint8ClampedArray(grid.columns * grid.rows * 4)
  for (const [seq, strip] of a.strips) paintStrip(data, grid, seq, a.total, strip)
  return data
}

describe('progressive image frames', () => {
  it('assigns each preview sample once and keeps even extreme aspect ratios in the frame budget', () => {
    for (const [w, h, n] of [
      [256, 1, 1],
      [1, 256, 1],
      [32, 29, 2],
      [1, 1, 1],
      [256, 256, 656],
    ]) {
      const g = { ...format, ...gridSize(w, h, n) }
      let cursor = 0
      for (let seq = 0; seq < n; seq++) {
        const { from, to } = pixelRange(g, seq, n)
        expect(from).toBe(cursor)
        expect(to - from).toBeLessThanOrEqual(44)
        cursor = to
      }
      expect(cursor).toBe(g.columns * g.rows)
      expect(cursor).toBeGreaterThan(0)
    }
  })
  it('draws only CRC-accepted spatial regions, including out-of-order data before START', async () => {
    const t = await build(),
      a = new Assembly()
    expect(Math.max(...t.round.map((b) => b.length))).toBe(140)
    await a.accept(t.round[4])
    expect(a.preview).toBeUndefined()
    await a.accept(t.round[0])
    const { from, to } = pixelRange(format, 2, total)
    const drawn = pixels(a)
    expect(drawn.slice(from * 4, to * 4)).toEqual(colors.slice(from * 4, to * 4))
    expect(drawn.slice(0, from * 4).some(Boolean)).toBe(false)
    expect(drawn.slice(to * 4).some(Boolean)).toBe(false)
    const bad = t.round[2].slice()
    bad[bad.length - 5] ^= 1
    await a.accept(bad)
    await a.accept(t.round[4])
    await a.accept(t.round.at(-1)!)
    expect(a.strips.size).toBe(1)
    expect(a.duplicates).toBe(1)
    expect(a.phase).toBe('incomplete')
    expect(a.file).toBeUndefined()
    for (const b of t.round) await a.accept(b)
    expect(pixels(a)).toEqual(colors)
    expect(a.file?.bytes).toEqual(image)
  })
  it('rejects malformed preview lengths with early or late metadata', async () => {
    const t = await build()
    const data = parse(t.round[2])!
    const invalid = serialize({ ...data, strip: new Uint8Array(1) })
    for (const packets of [
      [t.round[0], invalid],
      [invalid, t.round[0]],
    ]) {
      const a = new Assembly()
      for (const packet of packets) await a.accept(packet)
      expect(a.rejected).toBe(1)
      expect(a.count).toBe(0)
      expect(a.strips.size).toBe(0)
      for (const b of t.round) await a.accept(b)
      expect(a.file?.bytes).toEqual(image)
    }
  })
  it('discards provisional pixels when the final digest fails, then recovers on replay', async () => {
    const t = await build(),
      a = new Assembly()
    const corrupt = parse(t.round[2])!
    corrupt.payload[0] ^= 1
    for (const b of [t.round[0], serialize(corrupt), ...t.round.slice(3)]) await a.accept(b)
    expect(a.phase).toBe('checksum-failed')
    expect(a.strips.size).toBe(0)
    expect(a.file).toBeUndefined()
    for (const b of t.round) await a.accept(b)
    expect(a.file?.bytes).toEqual(image)
  })
  it.each(['normal', 'fast'] as Mode[])(
    'recovers back-to-back %s frames with zero silence',
    async (mode) => {
      const t = await build(),
        a = new Assembly()
      const tx = await createModem('tx'),
        rx = await createModem('rx')
      const heard: Uint8Array[] = []
      try {
        // Start out of FFT alignment and omit every inter-frame gap.
        const signals = [
          new Float32Array(309),
          ...t.round.map((b) => tx.encode(b, mode)),
          new Float32Array(32768),
        ]
        for (const signal of signals)
          for (let i = 0; i < signal.length; i += 1024) {
            const packet = rx.decode(signal.subarray(i, i + 1024))
            if (packet.length) {
              heard.push(packet)
              await a.accept(packet)
            }
          }
        expect(heard).toEqual(t.round)
        expect(pixels(a)).toEqual(colors)
        expect(a.file?.bytes).toEqual(image)
      } finally {
        tx.close()
        rx.close()
      }
    },
  )
})
