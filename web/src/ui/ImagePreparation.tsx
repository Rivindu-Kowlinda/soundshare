import { useState, useRef, useEffect } from 'react'
import { FileImage, ImagePlus } from 'lucide-react'
import { prepareImage, presets, type Prepared, type Preset } from '../image/prepare'
import { bytes, useBlobURL } from './shared'

interface Props {
  playing: boolean
  prepared?: Prepared
  setPrepared: (image?: Prepared) => void
  setPreparing: (busy: boolean) => void
  setError: (error: string) => void
}
export function ImagePreparation({ playing, prepared, setPrepared, setPreparing, setError }: Props) {
  const [file, setFile] = useState<File>()
  const [preset, setPreset] = useState<Preset>('Balanced')
  const [limit, setLimit] = useState(128)
  const [quality, setQuality] = useState(0.55)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const originalURL = useBlobURL(file),
    compressedURL = useBlobURL(prepared?.blob)
  useEffect(() => {
    let current = true
    setPrepared(undefined)
    setError('')
    setPreparing(Boolean(file))
    if (file)
      prepareImage(file, limit, quality)
        .then((result) => {
          if (current) setPrepared(result)
        })
        .catch((e) => {
          if (current) setError(String(e.message || e))
        })
        .finally(() => {
          if (current) setPreparing(false)
        })
    return () => {
      current = false
    }
  }, [file, limit, quality, setPrepared, setError, setPreparing])
  function choose(next?: File) {
    if (playing || !next) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(next.type)) {
      setError('Choose a PNG, JPEG or WebP image.')
      return
    }
    setError('')
    setPrepared(undefined)
    setFile(next)
  }
  return (
    <div className="panel">
      <div className="panel-title">
        <FileImage />
        <h2>Image preparation</h2>
      </div>
      <input
        type="file"
        className="sr-only"
        ref={input}
        accept="image/png,image/jpeg,image/webp"
        disabled={playing}
        aria-label="Choose image file"
        onChange={(e) => {
          choose(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <button
        className={'drop-zone ' + (drag ? 'dragging' : '')}
        disabled={playing}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          choose(e.dataTransfer.files[0])
        }}
      >
        <ImagePlus size={28} />
        <strong>{file ? 'Choose another image' : 'Drop an image or browse files'}</strong>
        <span>{file ? file.name : 'PNG, JPEG or WebP'}</span>
      </button>
      <fieldset disabled={playing}>
        <legend>Compression preset</legend>
        <div className="segmented">
          {(Object.keys(presets) as Preset[]).map((p) => (
            <button
              key={p}
              aria-pressed={preset === p}
              onClick={() => {
                setPreset(p)
                setLimit(presets[p].limit)
                setQuality(presets[p].quality)
              }}
            >
              {p}
            </button>
          ))}
        </div>
        <details>
          <summary>Image settings</summary>
          <div className="settings-fields">
            <label>
              Maximum edge
              <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                {[32, 64, 96, 128, 192, 256].map((n) => (
                  <option key={n} value={n}>
                    {n} px
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quality · {Math.round(quality * 100)}%
              <input
                type="range"
                min="0.1"
                max="0.9"
                step="0.01"
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
              />
            </label>
          </div>
        </details>
      </fieldset>
      <div className="preview-grid">
        {[
          {
            title: 'Original',
            url: originalURL,
            size: file?.size,
            w: prepared?.originalWidth,
            h: prepared?.originalHeight,
          },
          {
            title: 'Compressed',
            url: compressedURL,
            size: prepared?.blob.size,
            w: prepared?.width,
            h: prepared?.height,
          },
        ].map((p) => (
          <figure key={p.title}>
            <div className="image-frame">
              {p.url ? <img src={p.url} alt={p.title + ' image preview'} /> : <FileImage size={24} />}
            </div>
            <figcaption>
              <strong>{p.title}</strong>
              <span>
                {p.size !== undefined ? bytes(p.size) : '—'}
                {p.w ? ` · ${p.w} × ${p.h}` : ''}
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  )
}
