import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, ChevronLeft, CircleAlert, AudioLines } from 'lucide-react'

export function bytes(n: number) {
  return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`
}
export function time(seconds: number) {
  if (seconds < 60) return `${Math.ceil(seconds)}s`
  return `${Math.floor(seconds / 60)}m ${Math.ceil(seconds % 60)}s`
}
export function useBlobURL(blob?: Blob) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) {
      setUrl(undefined)
      return
    }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div className="alert" role="alert">
      <CircleAlert size={17} />
      <span>{children}</span>
    </div>
  )
}
export function PortalHeading({ receiver = false }: { receiver?: boolean }) {
  return (
    <div className="portal-heading">
      <a href="/" className="back">
        <ChevronLeft size={16} /> Workspace
      </a>
      <div className="eyebrow">
        <span className="short-line" />
        {receiver ? 'MICROPHONE INPUT / RX' : 'SPEAKER OUTPUT / TX'}
      </div>
      <h1>
        {receiver ? 'Receive an image' : 'Send an image'}
        <i>.</i>
      </h1>
      <p>
        {receiver
          ? 'Listen for acoustic packets and reconstruct a verified image.'
          : 'Prepare an image and transmit its bytes through your speaker.'}
      </p>
    </div>
  )
}
export function Monitor({ analyser, label }: { analyser?: AnalyserNode; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const data = new Uint8Array(analyser?.fftSize ?? 1024)
    let raf = 0
    function paint() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      const dpr = Math.min(2, window.devicePixelRatio)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (analyser) analyser.getByteTimeDomainData(data)
      else data.fill(128)
      ctx.strokeStyle = getComputedStyle(canvas).color
      ctx.lineWidth = 1.7
      ctx.beginPath()
      for (let i = 0; i < data.length; i++) {
        const x = (i * w) / (data.length - 1)
        const y = h / 2 - ((data[i] - 128) / 128) * h * 0.9
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      if (analyser) raf = requestAnimationFrame(paint)
    }
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      paint()
    })
    observer.observe(canvas)
    paint()
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [analyser])
  return (
    <div className="monitor">
      <div className="monitor-label">
        <AudioLines size={13} />
        {label}
      </div>
      <canvas ref={ref} aria-label={label} />
    </div>
  )
}
export function Progress({ value }: { value: number }) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label="Transfer progress"
      aria-valuenow={Math.round(value * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div style={{ width: `${value * 100}%` }} />
    </div>
  )
}
export function Status({ children }: { children: ReactNode }) {
  return (
    <p className="status" role="status">
      <Activity size={15} />
      {children}
    </p>
  )
}
