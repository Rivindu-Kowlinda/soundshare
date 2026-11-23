import { describe, expect, it } from 'vitest'
import { crc32 } from '../src/protocol/integrity'
import { makeTransfer, parse, serialize } from '../src/protocol/packets'
import { Assembly } from '../src/protocol/reassembly'

const image = Uint8Array.from({ length: 231 }, (_, i) => (i * 39) & 255)
const transfer = () => makeTransfer(image, 'image/webp')

describe('SoundShare binary protocol', () => {
  it('matches the published CRC-32 check vector', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
  it('round trips headers and binary data within the modem limit', async () => {
    const { round, id } = await transfer()
    expect(round.map((b) => parse(b)?.seq)).toEqual([0, 0, 0, 1, 2, 3])
    for (const bytes of round) {
      const packet = parse(bytes)!
      expect(packet.id).toBe(id)
      expect(packet.total).toBe(3)
      expect(bytes.length).toBeLessThanOrEqual(140)
      expect(serialize(packet)).toEqual(bytes)
    }
  })
  it('rejects bit flips, truncation and trailing bytes', async () => {
    const { round } = await transfer()
    const corrupt = round[2].slice()
    corrupt[14] ^= 0x80
    const a = new Assembly()
    for (const bytes of [corrupt, round[0].slice(1), new Uint8Array([...round[0], 0])])
      await a.accept(bytes)
    expect(a.rejected).toBe(3)
    expect(a.id).toBe(null)
  })
  it('merges rounds, ignores duplicates and preserves out-of-order data before START', async () => {
    const { round } = await transfer()
    const a = new Assembly()
    for (const i of [4, 2, 2, 0, 5]) await a.accept(round[i])
    expect(a.phase).toBe('incomplete')
    expect(a.missing).toEqual([1])
    expect(a.duplicates).toBe(1)
    expect(a.file).toBeUndefined()
    for (const i of [0, 1, 2, 3]) await a.accept(round[i])
    expect(a.phase).toBe('verified')
    expect(a.file?.bytes).toEqual(image)
    expect(a.file?.mime).toBe('image/webp')
  })
  it('requires valid START metadata even with every data packet', async () => {
    const { round } = await transfer()
    const a = new Assembly()
    for (const bytes of round.slice(2)) await a.accept(bytes)
    expect(a.count).toBe(3)
    expect(a.phase).toBe('incomplete')
    await a.accept(round[0])
    expect(a.phase).toBe('verified')
  })
  it('requires the advertised file size, retaining the other chunks', async () => {
    const { round } = await transfer()
    const a = new Assembly()
    const last = parse(round[4])!
    for (const bytes of [...round.slice(0, 4), serialize({ ...last, payload: last.payload.slice(1) })])
      await a.accept(bytes)
    expect(a.missing).toEqual([2])
    expect(a.phase).toBe('incomplete')
    await a.accept(round[4])
    expect(a.file?.bytes).toEqual(image)
  })
  it('fails a whole-file digest despite valid packet CRCs and recovers on replay', async () => {
    const { round } = await transfer()
    const wrong = parse(round[2])!
    wrong.payload[0] ^= 1
    const a = new Assembly()
    for (const bytes of [round[0], serialize(wrong), ...round.slice(3)]) await a.accept(bytes)
    expect(a.phase).toBe('checksum-failed')
    expect(a.file).toBeUndefined()
    for (const bytes of round) await a.accept(bytes)
    expect(a.file?.bytes).toEqual(image)
  })
  it('isolates concurrent sessions and rejects incompatible headers', async () => {
    const [one, two] = await Promise.all([transfer(), transfer()])
    const a = new Assembly()
    await a.accept(one.round[0])
    for (const packet of two.round) await a.accept(packet)
    expect(a.count).toBe(0)
    const bad = parse(one.round[2])!
    await a.accept(serialize({ ...bad, total: 4 }))
    expect(a.rejected).toBe(1)
    expect(() => serialize({ ...bad, seq: 17 })).toThrow()
  })
})
