import { CHUNK, DATA, END, MIME, parse, START, type ImageMime } from './packets'
import { sameBytes, sha256 } from './integrity'

import { pixelRange, readPreview, type PreviewFormat } from './preview'

export type Phase = 'waiting' | 'receiving' | 'incomplete' | 'checksum-failed' | 'verified'
export class Assembly {
  id: number | null = null
  total = 0
  duplicates = 0
  rejected = 0
  phase: Phase = 'waiting'
  file?: { bytes: Uint8Array<ArrayBuffer>; mime: ImageMime }
  version?: 1 | 2
  preview?: PreviewFormat
  readonly strips = new Map<number, Uint8Array>()
  latestFrame?: number
  private metadata?: Uint8Array
  private parts = new Map<number, Uint8Array>()

  get count() {
    return this.parts.size
  }
  get missing() {
    return Array.from({ length: this.total }, (_, i) => i).filter((i) => !this.parts.has(i))
  }
  get hasMetadata() {
    return Boolean(this.metadata)
  }

  private stripFits(seq: number, strip: Uint8Array) {
    if (!this.preview) return true
    const { from, to } = pixelRange(this.preview, seq, this.total)
    return strip.length === Math.ceil((to - from) / 2)
  }
  private discard(seq: number) {
    this.rejected++
    this.parts.delete(seq)
    this.strips.delete(seq)
    if (this.latestFrame === seq) this.latestFrame = undefined
  }

  // The caller serializes acceptance while a digest is pending.
  async accept(bytes: Uint8Array) {
    const p = parse(bytes)
    if (!p) {
      this.rejected++
      return
    }
    if (this.id !== null && this.id !== p.id) return
    if (this.phase === 'verified') return
    if (this.id === null) {
      this.id = p.id
      this.total = p.total
      this.version = p.version
      this.phase = 'receiving'
    }
    if (p.total !== this.total || p.version !== this.version) {
      this.rejected++
      return
    }
    if (p.type === START) {
      if (this.metadata && !sameBytes(this.metadata, p.payload)) {
        this.rejected++
        return
      }
      if (!this.metadata && p.version === 2) {
        this.preview = readPreview(p.payload, this.total)
        for (const [seq, strip] of this.strips) {
          if (!this.stripFits(seq, strip)) this.discard(seq)
        }
      }
      this.metadata = p.payload
      if (this.phase === 'incomplete') this.phase = 'receiving'
    }
    if (p.type === DATA) {
      if (this.parts.has(p.seq)) {
        this.duplicates++
        return
      }
      if (p.strip) {
        if (!this.stripFits(p.seq, p.strip)) {
          this.rejected++
          return
        }
        this.strips.set(p.seq, p.strip)
      }
      this.latestFrame = p.seq
      this.parts.set(p.seq, p.payload)
      this.phase = 'receiving'
    }
    if (p.type === END && this.phase !== 'checksum-failed') this.phase = 'incomplete'
    if (!this.metadata || this.count !== this.total) return
    const size = new DataView(this.metadata.buffer, this.metadata.byteOffset).getUint32(0)
    const lastLength = size - (this.total - 1) * CHUNK
    if (this.parts.get(this.total - 1)?.length !== lastLength) {
      this.discard(this.total - 1)
      this.phase = 'incomplete'
      return
    }
    const joined = new Uint8Array(size)
    for (const [seq, part] of this.parts) joined.set(part, seq * CHUNK)
    if (!sameBytes(await sha256(joined), this.metadata.subarray(5, 37))) {
      this.phase = 'checksum-failed'
      this.parts.clear()
      this.strips.clear()
      this.latestFrame = undefined
      return
    }
    this.file = { bytes: joined, mime: MIME[this.metadata[4]] }
    this.phase = 'verified'
  }
}
