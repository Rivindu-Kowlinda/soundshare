import { expect, it } from 'vitest'
import { createModem, type Modem } from '../src/audio/modem'

export function throughAirSamples(rx: Modem, samples: Float32Array, noise = 0) {
  const captured = new Float32Array(samples.length + 2 * 16384)
  captured.set(samples, 16384)
  let seed = 97
  for (let i = 0; i < captured.length && noise; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    captured[i] += noise * ((2 * seed) / 4294967296 - 1)
  }
  const received: Uint8Array[] = []
  for (let i = 0; i < captured.length; i += 1024) {
    const packet = rx.decode(captured.subarray(i, i + 1024))
    if (packet.length) received.push(packet)
  }
  return received
}

it('recovers the exact UTF-8 text from successive 1024-sample PCM blocks', async () => {
  const tx = await createModem('tx')
  const rx = await createModem('rx')
  try {
    const bytes = new TextEncoder().encode('SoundShare · hello')
    expect(throughAirSamples(rx, tx.encode(bytes, 'normal'))).toEqual([bytes])
    const binary = Uint8Array.from({ length: 116 }, (_, i) => (231 * i) & 255)
    expect(throughAirSamples(rx, tx.encode(binary, 'fast'), 0.003)).toEqual([binary])
  } finally {
    tx.close()
    rx.close()
  }
})
