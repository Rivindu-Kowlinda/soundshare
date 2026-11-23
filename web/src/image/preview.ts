import { gridSize, type PreviewSource } from '../protocol/preview'

// Median-cut on the actual thumbnail samples gives the image its own 16 RGBA colors.
export function quantize(rgba: Uint8ClampedArray) {
  const offsets = Array.from({ length: rgba.length / 4 }, (_, i) => i * 4)
  function bucket(members: number[]) {
    const lo = [255, 255, 255, 255],
      hi = [0, 0, 0, 0]
    for (const i of members)
      for (let c = 0; c < 4; c++) {
        lo[c] = Math.min(lo[c], rgba[i + c])
        hi[c] = Math.max(hi[c], rgba[i + c])
      }
    const ranges = hi.map((v, c) => v - lo[c])
    const widest = Math.max(...ranges)
    return { members, channel: ranges.indexOf(widest), score: widest * Math.sqrt(members.length) }
  }
  const buckets = [bucket(offsets)]
  while (buckets.length < 16) {
    const best = buckets.reduce((a, b) => (a.score >= b.score ? a : b))
    if (!best.score) break
    const { members, channel } = best
    members.sort((a, b) => rgba[a + channel] - rgba[b + channel])
    const middle = Math.floor(members.length / 2)
    buckets.splice(
      buckets.indexOf(best),
      1,
      bucket(members.slice(0, middle)),
      bucket(members.slice(middle)),
    )
  }
  const palette = new Uint8Array(64),
    indices = new Uint8Array(offsets.length)
  buckets.forEach(({ members }, index) => {
    const sum = [0, 0, 0, 0]
    for (const i of members) {
      indices[i / 4] = index
      for (let c = 0; c < 4; c++) sum[c] += rgba[i + c]
    }
    palette.set(
      sum.map((v) => Math.round(v / members.length)),
      index * 4,
    )
  })
  return { palette, indices }
}
export async function makePreview(
  blob: Blob,
  width: number,
  height: number,
  total: number,
): Promise<PreviewSource> {
  const { columns, rows } = gridSize(width, height, total)
  const canvas = document.createElement('canvas')
  canvas.width = columns
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('The browser could not prepare a progressive preview.')
  const bitmap = await createImageBitmap(blob)
  try {
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, columns, rows)
    return { width, height, columns, rows, ...quantize(ctx.getImageData(0, 0, columns, rows).data) }
  } finally {
    bitmap.close()
  }
}
