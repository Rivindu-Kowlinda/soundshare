import { packStrip, type PreviewSource } from './preview'
import { crc32, sha256 } from './integrity'

export const CHUNK = 100
export const MAX_BYTES = 65536
const MAX_COUNT = Math.ceil(MAX_BYTES / CHUNK)
const HEADER = 13
const TRAILER = 4
export const MIME = ['image/webp', 'image/jpeg', 'image/png'] as const
export type ImageMime = (typeof MIME)[number]
export const START = 1,
  DATA = 2,
  END = 3
export interface Packet {
  version: 1 | 2
  strip?: Uint8Array
  type: number
  id: number
  seq: number
  total: number
  payload: Uint8Array
}
function view(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}
function valid(p: Packet) {
  if (!p.total || p.total > MAX_COUNT) return false
  if (p.type === START) {
    if (p.seq !== 0 || p.payload.length !== (p.version === 2 ? 105 : 37) || !MIME[p.payload[4]])
      return false
    if (p.version === 2) {
      const v = view(p.payload)
      if ([v.getUint16(37), v.getUint16(39)].some((n) => n < 1 || n > 256)) return false
    }
    const size = view(p.payload).getUint32(0)
    return size > 0 && size <= MAX_BYTES && Math.ceil(size / CHUNK) === p.total
  }
  if (p.type === END) return p.seq === p.total && p.payload.length === 0
  return (
    p.type === DATA &&
    (p.version === 1 || (p.strip !== undefined && p.strip.length <= 22)) &&
    p.seq < p.total &&
    p.payload.length > 0 &&
    (p.seq === p.total - 1 ? p.payload.length <= CHUNK : p.payload.length === CHUNK)
  )
}
export function serialize(p: Packet) {
  if (!valid(p)) throw new Error('Invalid SoundShare packet.')
  let body = p.payload
  if (p.version === 2 && p.type === DATA) {
    body = new Uint8Array(1 + p.payload.length + p.strip!.length)
    body[0] = p.payload.length
    body.set(p.payload, 1)
    body.set(p.strip!, 1 + p.payload.length)
  }
  const bytes = new Uint8Array(HEADER + body.length + TRAILER)
  const v = view(bytes)
  bytes.set([0x53, 0x53, p.version, p.type])
  v.setUint32(4, p.id)
  v.setUint16(8, p.seq)
  v.setUint16(10, p.total)
  bytes[12] = body.length
  bytes.set(body, HEADER)
  v.setUint32(bytes.length - TRAILER, crc32(bytes.subarray(0, -TRAILER)))
  return bytes
}
export function parse(bytes: Uint8Array): Packet | null {
  if (
    bytes.length < HEADER + TRAILER ||
    bytes[0] !== 0x53 ||
    bytes[1] !== 0x53 ||
    (bytes[2] !== 1 && bytes[2] !== 2) ||
    bytes.length !== HEADER + bytes[12] + TRAILER
  )
    return null
  const v = view(bytes)
  if (v.getUint32(bytes.length - TRAILER) !== crc32(bytes.subarray(0, -TRAILER))) return null
  const p: Packet = {
    version: bytes[2],
    type: bytes[3],
    id: v.getUint32(4),
    seq: v.getUint16(8),
    total: v.getUint16(10),
    payload: bytes.slice(HEADER, -TRAILER),
  }
  if (p.version === 2 && p.type === DATA) {
    const body = p.payload
    const split = 1 + body[0]
    if (!body.length || split > body.length) return null
    p.payload = body.subarray(1, split)
    p.strip = body.subarray(split)
  }
  return valid(p) ? p : null
}
export async function makeTransfer(bytes: Uint8Array, mime: ImageMime, preview?: PreviewSource) {
  if (!bytes.length || bytes.length > MAX_BYTES)
    throw new Error('Choose a smaller image or lower the compression resolution.')
  const id = crypto.getRandomValues(new Uint32Array(1))[0]
  const total = Math.ceil(bytes.length / CHUNK)
  const version = preview ? 2 : 1
  const metadata = new Uint8Array(preview ? 105 : 37)
  view(metadata).setUint32(0, bytes.length)
  metadata[4] = MIME.indexOf(mime)
  metadata.set(await sha256(bytes), 5)
  if (preview) {
    const v = view(metadata)
    v.setUint16(37, preview.width)
    v.setUint16(39, preview.height)
    metadata.set(preview.palette, 41)
  }
  const strips = new Map<number, Uint8Array>()
  const pack = (type: number, seq: number, payload: Uint8Array) => {
    const strip = preview && type === DATA ? packStrip(preview, seq, total) : undefined
    if (strip) strips.set(seq, strip)
    return serialize({ version, type, id, seq, total, payload, strip })
  }
  const start = pack(START, 0, metadata)
  const data = Array.from({ length: total }, (_, i) =>
    pack(DATA, i, bytes.subarray(i * CHUNK, (i + 1) * CHUNK)),
  )
  const end = pack(END, total, new Uint8Array())
  return { id, total, preview, strips, round: [start, start, ...data, end] }
}
export type Transfer = Awaited<ReturnType<typeof makeTransfer>>
