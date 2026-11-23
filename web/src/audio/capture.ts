import workletURL from './capture.worklet.js?url&no-inline'

export function microphoneError(e: unknown) {
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError')
      return 'Microphone access was denied. Allow the microphone in your browser’s site settings, then start listening again.'
    if (e.name === 'NotFoundError') return 'No microphone was found. Connect a microphone and try again.'
    if (e.name === 'NotReadableError')
      return 'The microphone is unavailable. Check your input device or close other audio apps.'
    if (e.name === 'OverconstrainedError')
      return 'That microphone is unavailable. Select the default input and retry.'
  }
  return e instanceof Error ? e.message : String(e)
}

export class Capture {
  private context: AudioContext
  private worker?: Worker
  private stream?: MediaStream
  private node?: AudioWorkletNode
  private source?: MediaStreamAudioSourceNode
  private closed = false
  private cancelInit?: () => void
  readonly analyser: AnalyserNode
  constructor() {
    if (!window.isSecureContext) throw new Error('Microphone access requires HTTPS or localhost.')
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
      throw new Error(
        'This browser needs microphone access, Web Audio and AudioWorklet. Try desktop Chrome or Edge.',
      )
    }
    try {
      this.context = new AudioContext({ sampleRate: 48000 })
    } catch {
      this.context = new AudioContext()
    }
    this.analyser = this.context.createAnalyser()
    this.analyser.fftSize = 1024
  }
  async start(deviceId: string, onPacket: (p: Uint8Array) => void, onFailure: (error: string) => void) {
    const ctx = this.context
    const supported = navigator.mediaDevices.getSupportedConstraints()
    const constraints: MediaTrackConstraints = { channelCount: { ideal: 1 } }
    for (const key of ['echoCancellation', 'autoGainControl', 'noiseSuppression'] as const) {
      if (supported[key]) constraints[key] = false
    }
    if (deviceId) constraints.deviceId = { exact: deviceId }
    try {
      await ctx.resume()
      if (this.closed) return
      const stream = await navigator.mediaDevices.getUserMedia({ audio: constraints })
      if (this.closed) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      const track = stream.getAudioTracks()[0]
      if (!track) throw new Error('No audio track was available from this microphone.')
      track.onended = () =>
        onFailure('The microphone disconnected. Reconnect it and start listening again.')
      await ctx.audioWorklet.addModule(workletURL)
      if (this.closed) return
      const worker = new Worker(new URL('./decoder.worker.ts', import.meta.url), { type: 'module' })
      this.worker = worker
      const node = new AudioWorkletNode(ctx, 'soundshare-input', {
        channelCount: 1,
        channelCountMode: 'explicit',
        outputChannelCount: [1],
      })
      this.node = node
      node.onprocessorerror = () => onFailure('The audio capture thread stopped. Restart listening.')
      const channel = new MessageChannel()
      node.port.postMessage(channel.port1, [channel.port1])
      await new Promise<void>((resolve, reject) => {
        this.cancelInit = resolve
        let ready = false
        const failed = (msg: string) => {
          if (ready) onFailure(msg)
          else reject(new Error(msg))
        }
        worker.onerror = (e) => failed(e.message || 'The decoder worker could not load.')
        worker.onmessage = ({ data }) => {
          if (data.error) failed(data.error)
          else if (data.ready) {
            ready = true
            resolve()
          } else if (data.packet) onPacket(data.packet)
        }
        worker.postMessage({ sampleRate: ctx.sampleRate, port: channel.port2 }, [channel.port2])
      })
      this.cancelInit = undefined
      if (this.closed) return
      this.source = ctx.createMediaStreamSource(stream)
      this.source.connect(this.analyser).connect(node)
      // The processor leaves its output silent, avoiding microphone feedback.
      node.connect(ctx.destination)
      return { settings: track.getSettings(), rate: ctx.sampleRate, label: track.label }
    } catch (e) {
      this.close()
      throw e
    }
  }
  close() {
    if (this.closed) return
    this.closed = true
    this.cancelInit?.()
    this.source?.disconnect()
    this.analyser.disconnect()
    this.node?.disconnect()
    this.node?.port.close()
    this.stream?.getTracks().forEach((t) => {
      t.onended = null
      t.stop()
    })
    this.worker?.terminate()
    void this.context.close().catch(() => {})
  }
}
