// One DATA frame has room for 22 bytes of palette indices beside 100 file bytes.
const PIXELS_PER_FRAME = 44
export interface PreviewFormat {
  width: number
  height: number
  columns: number
  rows: number
  palette: Uint8Array
}
export interface PreviewSource extends PreviewFormat {
  indices: Uint8Array
}
export function gridSize(width: number, height: number, total: number) {
  const capacity = total * PIXELS_PER_FRAME
  const scale = Math.min(1, Math.sqrt(capacity / (width * height)))
  const columns = Math.max(1, Math.min(capacity, Math.floor(width * scale)))
  const rows = Math.max(1, Math.min(Math.floor(capacity / columns), Math.floor(height * scale)))
  return { columns, rows }
}
export function pixelRange(grid: PreviewFormat, seq: number, total: number) {
  const pixels = grid.columns * grid.rows
  return { from: Math.floor((seq * pixels) / total), to: Math.floor(((seq + 1) * pixels) / total) }
}
export function packStrip(grid: PreviewSource, seq: number, total: number) {
  const { from, to } = pixelRange(grid, seq, total)
  const packed = new Uint8Array(Math.ceil((to - from) / 2))
  for (let i = from; i < to; i++) {
    const j = i - from
    packed[j >> 1] |= grid.indices[i] << ((j % 2) * 4)
  }
  return packed
}
export function readPreview(metadata: Uint8Array, total: number): PreviewFormat {
  const view = new DataView(metadata.buffer, metadata.byteOffset, metadata.byteLength)
  const width = view.getUint16(37),
    height = view.getUint16(39)
  return { width, height, ...gridSize(width, height, total), palette: metadata.slice(41, 105) }
}
export function paintStrip(
  rgba: Uint8ClampedArray,
  grid: PreviewFormat,
  seq: number,
  total: number,
  strip: Uint8Array,
) {
  const { from, to } = pixelRange(grid, seq, total)
  for (let i = from; i < to; i++) {
    const j = i - from
    const color = ((strip[j >> 1] >> ((j % 2) * 4)) & 15) * 4
    rgba.set(grid.palette.subarray(color, color + 4), i * 4)
  }
}
