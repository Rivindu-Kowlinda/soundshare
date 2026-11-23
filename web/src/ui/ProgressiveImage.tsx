import { memo, useEffect, useRef } from 'react'
import { paintStrip, type PreviewFormat } from '../protocol/preview'

interface Props {
  format: PreviewFormat
  strips: ReadonlyMap<number, Uint8Array>
  total: number
  completed: number
  sender?: boolean
}
export const ProgressiveImage = memo(function ProgressiveImage({
  format,
  strips,
  total,
  completed,
  sender = false,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const pixels = ctx.createImageData(format.columns, format.rows)
    for (const [seq, strip] of strips) {
      if (!sender || seq < completed) paintStrip(pixels.data, format, seq, total, strip)
    }
    ctx.putImageData(pixels, 0, 0)
  }, [format, strips, total, completed, sender])
  return (
    <figure className="live-image">
      <canvas
        ref={canvas}
        width={format.columns}
        height={format.rows}
        style={{ aspectRatio: format.width + ' / ' + format.height }}
        role="img"
        aria-label={
          sender
            ? 'Image frames played through the speaker'
            : 'Image frames received through the microphone'
        }
      />
      <figcaption>
        {completed} / {total} image {total === 1 ? 'frame' : 'frames'} {sender ? 'played' : 'received'}
      </figcaption>
    </figure>
  )
})
