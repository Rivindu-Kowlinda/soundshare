import { useEffect, useRef } from 'react'

// A perspective study of a sine wave with a Gaussian envelope. Static artwork.
export function WaveField() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    function draw() {
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      const dpr = Math.min(window.devicePixelRatio, 2)
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.scale(dpr, dpr)
      function point(x: number, z: number) {
        const center = x - 0.14 * z
        const envelope = Math.exp(-3.8 * center * center) * (0.79 + 0.21 * Math.cos(z * 2.4))
        const wave =
          Math.sin(11.5 * center + z * 1.8 + 0.4) * envelope +
          0.13 * Math.sin(24 * center + z * 2.7) * envelope
        return [(0.5 + x * 0.42 + z * 0.105) * w, (0.55 + z * 0.15 - x * 0.088 - wave * 0.39) * h, wave]
      }
      // A fine mesh and luminous sample points keep the folded surface legible at small sizes.
      for (let row = 0; row <= 64; row++) {
        const z = row / 32 - 1
        const t = row / 64
        const grad = ctx.createLinearGradient(0, 0, w, 0)
        grad.addColorStop(0, 'rgba(73,94,255,0)')
        grad.addColorStop(0.12, `rgba(75,98,255,${0.29 + t * 0.24})`)
        grad.addColorStop(0.42, `rgba(128,102,255,${0.42 + t * 0.35})`)
        grad.addColorStop(0.68, `rgba(188,141,255,${0.56 + t * 0.28})`)
        grad.addColorStop(0.88, 'rgba(156,123,255,.50)')
        grad.addColorStop(1, 'rgba(122,110,255,0)')
        ctx.strokeStyle = grad
        ctx.lineWidth = 0.7
        ctx.beginPath()
        for (let i = 0; i <= 210; i++) {
          const x = i / 105 - 1,
            [px, py] = point(x, z)
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.stroke()
        for (let i = 0; i <= 150; i++) {
          const x = i / 75 - 1,
            [px, py, wave] = point(x, z)
          ctx.fillStyle = `rgba(${Math.round(133 + x * 69)},${Math.round(132 + 67 * Math.max(wave, 0))},255,${(0.25 + Math.abs(wave) * 0.55) * (1 - x * x)})`
          ctx.fillRect(px, py, 1, 1)
        }
      }
    }
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    draw()
    return () => observer.disconnect()
  }, [])
  return (
    <div
      className="wave-field"
      role="img"
      aria-label="Illustrated three-dimensional acoustic waveform in violet and blue"
    >
      <div className="plot-grid" />
      <div className="plot-top">
        <span className="cross">+</span>
        <span>AMPLITUDE / TIME</span>
      </div>
      <canvas ref={ref} />
      <div className="plot-bottom">
        <span>WAVEFORM MODEL</span>
        <span className="calibration" />
      </div>
    </div>
  )
}
