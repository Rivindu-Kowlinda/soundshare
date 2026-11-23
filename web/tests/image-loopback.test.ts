import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createModem, type Modem } from '../src/audio/modem'
import { makeTransfer } from '../src/protocol/packets'
import { Assembly } from '../src/protocol/reassembly'

async function feed(rx: Modem, assembly: Assembly, samples: Float32Array) {
  for (let i = 0; i < samples.length; i += 1024) {
    const packet = rx.decode(samples.subarray(i, i + 1024))
    if (packet.length) await assembly.accept(packet)
  }
}
it('reconstructs a real 32 × 32 PNG from PCM across two rounds with a dropped frame', async () => {
  const source = Uint8Array.from(readFileSync(new URL('../public/test-card.png', import.meta.url)))
  const tx = await createModem('tx')
  const rx = await createModem('rx')
  try {
    const transfer = await makeTransfer(source, 'image/png')
    const a = new Assembly()
    for (const [i, packet] of transfer.round.entries()) {
      const pcm = tx.encode(packet, 'normal')
      await feed(rx, a, i === 2 ? new Float32Array(pcm.length) : pcm)
      await feed(rx, a, new Float32Array(16384))
    }
    expect(a.missing).toEqual([0])
    expect(a.phase).toBe('incomplete')
    for (const packet of transfer.round) {
      await feed(rx, a, tx.encode(packet, 'normal'))
      await feed(rx, a, new Float32Array(16384))
    }
    expect(a.phase).toBe('verified')
    expect(a.file?.bytes).toEqual(source)
  } finally {
    tx.close()
    rx.close()
  }
})
it('accepts 44.1 kHz capture of a 48 kHz waveform', async () => {
  const tx = await createModem('tx')
  const rx = await createModem('rx', 44100)
  try {
    const msg = new Uint8Array([0, 255, 128, 17, 2, 39])
    const waveform = tx.encode(msg, 'normal')
    const captured = new Float32Array(Math.ceil((waveform.length * 44100) / 48000) + 16384)
    for (let i = 0; i < captured.length; i++) {
      const pos = (i * 48000) / 44100,
        j = Math.floor(pos),
        f = pos - j
      captured[i] = (waveform[j] ?? 0) * (1 - f) + (waveform[j + 1] ?? 0) * f
    }
    const found = []
    for (let i = 0; i < captured.length; i += 1024) {
      const packet = rx.decode(captured.subarray(i, i + 1024))
      if (packet.length) found.push(packet)
    }
    expect(found).toEqual([msg])
  } finally {
    tx.close()
    rx.close()
  }
})
