import { PcmResampler } from './resample'
import factory, { type Ggwave } from 'ggwave'

export const MODEM_RATE = 48_000
export type Mode = 'normal' | 'fast'
let library: Promise<Ggwave> | undefined

function loadModem() {
  library ??= factory({ print: () => {} })
    .then((api) => {
      api.disableLog()
      for (const [name, id] of Object.entries(api.ProtocolId)) {
        if (name.startsWith('GGWAVE_PROTOCOL_')) {
          api.rxToggleProtocol(
            id,
            Number(name === 'GGWAVE_PROTOCOL_AUDIBLE_NORMAL' || name === 'GGWAVE_PROTOCOL_AUDIBLE_FAST'),
          )
        }
      }
      return api
    })
    .catch((error) => {
      library = undefined
      throw error
    })
  return library
}

export async function createModem(direction: 'tx' | 'rx', inputRate = MODEM_RATE) {
  const api = await loadModem()
  const params = api.getDefaultParameters()
  const resampler = new PcmResampler(inputRate, MODEM_RATE)
  params.sampleRateInp = MODEM_RATE
  params.sampleRateOut = MODEM_RATE
  params.sampleFormatInp = params.sampleFormatOut = api.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32
  params.operatingMode = direction === 'tx' ? api.GGWAVE_OPERATING_MODE_TX : api.GGWAVE_OPERATING_MODE_RX
  const handle = api.init(params)
  if (handle < 0) throw new Error('The acoustic modem could not start. Close other transfers and retry.')
  const frame = new Float32Array(params.samplesPerFrame)
  const frameBytes = new Uint8Array(frame.buffer)
  let filled = 0
  return {
    encode(bytes: Uint8Array, mode: Mode) {
      if (!bytes.length || bytes.length > 140) throw new Error('Invalid modem packet length.')
      const protocol =
        mode === 'normal'
          ? api.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_NORMAL
          : api.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FAST
      // Embind returns borrowed, signed byte views. Copy before the next WASM call.
      const raw = Uint8Array.from(api.encode(handle, bytes, protocol, 60))
      if (!raw.length) throw new Error('The modem could not encode this packet.')
      return new Float32Array(raw.buffer)
    },
    decode(samples: Float32Array) {
      const converted = resampler.convert(samples)
      let packet = new Uint8Array()
      // The published JS build needs complete FFT frames, even when a capture
      // block ends halfway through one after sample-rate conversion.
      for (let offset = 0; offset < converted.length; ) {
        const take = Math.min(frame.length - filled, converted.length - offset)
        frame.set(converted.subarray(offset, offset + take), filled)
        offset += take
        filled += take
        if (filled === frame.length) {
          const decoded = api.decode(handle, frameBytes)
          if (decoded.length) packet = Uint8Array.from(decoded)
          filled = 0
        }
      }
      return packet
    },
    close() {
      api.free(handle)
    },
  }
}
export type Modem = Awaited<ReturnType<typeof createModem>>
