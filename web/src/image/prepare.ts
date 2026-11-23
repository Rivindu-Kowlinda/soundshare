import { makePreview } from './preview'
import { CHUNK, makeTransfer, type ImageMime } from '../protocol/packets'

export const presets = {
  Fast: { limit: 64, quality: 0.34 },
  Balanced: { limit: 128, quality: 0.55 },
  Quality: { limit: 192, quality: 0.78 },
}
export type Preset = keyof typeof presets
function encodeCanvas(canvas: HTMLCanvasElement, format: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, format, quality))
}
export async function prepareImage(file: File, limit: number, quality: number) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Choose a PNG, JPEG or WebP image.')
  const source = URL.createObjectURL(file)
  const image = new Image()
  try {
    image.src = source
    try {
      await image.decode()
    } catch {
      throw new Error('This image could not be opened. Try another PNG, JPEG or WebP file.')
    }
    const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Image preparation requires browser canvas support.')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    let blob = await encodeCanvas(canvas, 'image/webp', quality)
    if (blob?.type !== 'image/webp') {
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      blob = await encodeCanvas(canvas, 'image/jpeg', quality)
      if (blob?.type !== 'image/jpeg')
        throw new Error('This browser could not compress the image as WebP or JPEG.')
    }
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const preview = await makePreview(blob, canvas.width, canvas.height, Math.ceil(bytes.length / CHUNK))
    const transfer = await makeTransfer(bytes, blob.type as ImageMime, preview)
    return {
      file,
      blob,
      transfer,
      width: canvas.width,
      height: canvas.height,
      originalWidth: image.naturalWidth,
      originalHeight: image.naturalHeight,
    }
  } finally {
    URL.revokeObjectURL(source)
  }
}
export type Prepared = Awaited<ReturnType<typeof prepareImage>>
