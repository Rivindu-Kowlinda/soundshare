import { createModem, MODEM_RATE, type Mode } from './modem'
import type { Transfer } from '../protocol/packets'

export interface PlaybackOptions {
  mode: Mode
  rounds: number
  gap: number
  volume: number
}
export interface PlayProgress {
  round: number
  index: number
  frames: number
  imageFrames: number
  fraction: number
}
export async function measureRound(transfer: Transfer, mode: Mode) {
  const modem = await createModem('tx')
  try {
    const durations = new Map<number, number>()
    return transfer.round.reduce((sum, packet) => {
      if (!durations.has(packet.length))
        durations.set(packet.length, modem.encode(packet, mode).length / MODEM_RATE)
      return sum + durations.get(packet.length)!
    }, 0)
  } finally {
    modem.close()
  }
}

interface ScheduledFrame {
  ordinal: number
  start: number
  duration: number
  source: AudioBufferSourceNode
  ended: Promise<void>
  finish: () => void
}
export class Playback {
  private context = new AudioContext()
  private gain = this.context.createGain()
  readonly analyser = this.context.createAnalyser()
  private queue: ScheduledFrame[] = []
  private cancelled = false
  private animation = 0

  constructor(volume: number) {
    this.volume(volume)
    this.gain.connect(this.analyser).connect(this.context.destination)
    this.analyser.fftSize = 1024
  }
  volume(value: number) {
    this.gain.gain.setTargetAtTime(Math.min(0.8, Math.max(0, value)), this.context.currentTime, 0.015)
  }
  async play(transfer: Transfer, settings: PlaybackOptions, progress: (p: PlayProgress) => void) {
    const frames = transfer.round.length
    const total = frames * settings.rounds
    let modem: Awaited<ReturnType<typeof createModem>> | undefined
    try {
      await this.context.resume()
      if (this.cancelled) return
      modem = await createModem('tx')
      if (this.cancelled) return
      let ordinal = 0
      let nextStart = this.context.currentTime + 0.04
      const enqueue = () => {
        if (ordinal === total) return
        const samples = modem!.encode(transfer.round[ordinal % frames], settings.mode)
        const buffer = this.context.createBuffer(1, samples.length, MODEM_RATE)
        buffer.copyToChannel(samples, 0)
        const source = this.context.createBufferSource()
        source.buffer = buffer
        source.connect(this.gain)
        const start = Math.max(nextStart, this.context.currentTime)
        let finish!: () => void
        const ended = new Promise<void>((resolve) => {
          finish = resolve
        })
        source.onended = finish
        this.queue.push({ ordinal, start, duration: buffer.duration, source, finish, ended })
        source.start(start)
        nextStart = start + buffer.duration + settings.gap / 1000
        ordinal++
      }
      // One frame plays while the next is prepared. The audio clock controls
      // their boundary, including when the requested silence is zero.
      enqueue()
      enqueue()
      const draw = () => {
        const now = this.context.currentTime
        const current = this.queue[1] && this.queue[1].start <= now ? this.queue[1] : this.queue[0]
        if (!current) return
        const played = Math.max(0, Math.min(1, (now - current.start) / current.duration))
        const index = current.ordinal % frames
        progress({
          round: Math.floor(current.ordinal / frames) + 1,
          index,
          frames,
          imageFrames: Math.max(0, Math.min(transfer.total, index + Math.floor(played) - 2)),
          fraction: (current.ordinal + played) / total,
        })
        this.animation = requestAnimationFrame(draw)
      }
      draw()
      while (!this.cancelled && this.queue.length) {
        const head = this.queue[0]
        await head.ended
        if (this.cancelled) return
        this.queue.shift()
        head.source.onended = null
        head.source.disconnect()
        enqueue()
      }
      if (!this.cancelled)
        progress({
          round: settings.rounds,
          index: frames - 1,
          frames,
          imageFrames: transfer.total,
          fraction: 1,
        })
    } finally {
      modem?.close()
      this.close()
    }
  }
  close() {
    if (this.cancelled) return
    this.cancelled = true
    cancelAnimationFrame(this.animation)
    for (const frame of this.queue) {
      frame.source.onended = null
      frame.source.stop()
      frame.source.disconnect()
      frame.finish()
    }
    this.queue.length = 0
    this.gain.disconnect()
    this.analyser.disconnect()
    if (this.context.state !== 'closed') void this.context.close().catch(() => {})
  }
}
