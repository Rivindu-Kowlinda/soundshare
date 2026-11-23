import { createModem } from './modem'

self.onmessage = async ({ data }: MessageEvent<{ sampleRate: number; port: MessagePort }>) => {
  try {
    const modem = await createModem('rx', data.sampleRate)
    data.port.onmessage = ({ data: samples }: MessageEvent<Float32Array>) => {
      try {
        const packet = modem.decode(samples)
        if (packet.length) self.postMessage({ packet })
      } catch (e) {
        self.postMessage({ error: String(e) })
      }
    }
    self.postMessage({ ready: true })
  } catch (e) {
    self.postMessage({ error: String(e) })
  }
}
