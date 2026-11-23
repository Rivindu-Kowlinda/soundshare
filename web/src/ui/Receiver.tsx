import { useEffect, useRef, useState } from 'react'
import { Download, FileImage, Mic, RadioReceiver, RotateCcw, ScanLine, Square } from 'lucide-react'
import { Capture, microphoneError } from '../audio/capture'
import { Assembly } from '../protocol/reassembly'
import { Alert, bytes, Monitor, PortalHeading, Progress, Status, useBlobURL } from './shared'

import { ProgressiveImage } from './ProgressiveImage'

type MicInfo = NonNullable<Awaited<ReturnType<Capture['start']>>>
export function Receiver() {
  const capture = useRef<Capture | undefined>(undefined)
  const assembly = useRef(new Assembly())
  const pending = useRef(Promise.resolve())
  const silenceTimer = useRef<number | undefined>(undefined)
  const mounted = useRef(true)
  const [state, setState] = useState<'idle' | 'starting' | 'listening'>('idle')
  const [info, setInfo] = useState<MicInfo>()
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [device, setDevice] = useState('')
  const [blob, setBlob] = useState<Blob>()
  const [, refresh] = useState(0)
  const url = useBlobURL(blob)
  const a = assembly.current
  const busy = state !== 'idle'
  async function enumerate() {
    try {
      const list = await navigator.mediaDevices?.enumerateDevices()
      if (mounted.current)
        setDevices(
          (list ?? []).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default'),
        )
    } catch {
      /* The default input remains selectable before permission is granted. */
    }
  }
  useEffect(() => {
    mounted.current = true
    void enumerate()
    const close = () => {
      clearTimeout(silenceTimer.current)
      capture.current?.close()
      capture.current = undefined
    }
    navigator.mediaDevices?.addEventListener('devicechange', enumerate)
    window.addEventListener('pagehide', close)
    return () => {
      mounted.current = false
      close()
      window.removeEventListener('pagehide', close)
      navigator.mediaDevices?.removeEventListener('devicechange', enumerate)
    }
  }, [])
  function stop() {
    clearTimeout(silenceTimer.current)
    capture.current?.close()
    capture.current = undefined
    setState('idle')
    if (assembly.current.phase === 'receiving') assembly.current.phase = 'incomplete'
  }
  async function start() {
    if (capture.current) return
    setError('')
    setState('starting')
    let active: Capture | undefined
    try {
      active = new Capture()
      capture.current = active
      const result = await active.start(
        device,
        (packet) => {
          const target = assembly.current
          pending.current = pending.current
            .then(async () => {
              if (target !== assembly.current || !mounted.current) return
              const hadFile = Boolean(target.file)
              await target.accept(packet)
              if (!mounted.current || target !== assembly.current) return
              if (!hadFile && target.file)
                setBlob(new Blob([target.file.bytes], { type: target.file.mime }))
              clearTimeout(silenceTimer.current)
              if (target.phase === 'receiving' && capture.current === active) {
                // Longer than two full Normal frames. An unheard END must leave
                // remaining chunks available for recovery, never imply success.
                silenceTimer.current = window.setTimeout(() => {
                  if (target !== assembly.current || target.phase !== 'receiving') return
                  target.phase = 'incomplete'
                  refresh((n) => n + 1)
                }, 30000)
              }
              refresh((n) => n + 1)
            })
            .catch((e) => {
              if (mounted.current) {
                setError(microphoneError(e))
                stop()
              }
            })
        },
        (message) => {
          if (capture.current === active) {
            stop()
            setError(message)
          }
        },
      )
      if (capture.current !== active || !result || !mounted.current) return
      setInfo(result)
      setState('listening')
      void enumerate()
    } catch (e) {
      if (mounted.current && capture.current === active) {
        stop()
        setError(microphoneError(e))
      }
    }
  }
  function reset() {
    stop()
    assembly.current = new Assembly()
    setError('')
    setBlob(undefined)
    setInfo(undefined)
    refresh((n) => n + 1)
  }
  const fraction = a.total ? a.count / a.total : 0
  const status =
    a.phase === 'verified'
      ? 'Verified · SHA-256 matched'
      : a.phase === 'checksum-failed'
        ? 'Checksum failed. Repeat the round to replace the damaged data.'
        : a.phase === 'incomplete'
          ? a.hasMetadata
            ? 'Incomplete transfer. Repeat the round to fill missing packets.'
            : 'Incomplete transfer. Repeat to recover START metadata.'
          : a.phase === 'receiving'
            ? 'Transmission detected · collecting packets'
            : state === 'starting'
              ? 'Opening microphone and decoder…'
              : state === 'listening'
                ? 'Listening for a transmission'
                : 'Microphone idle'
  return (
    <div className="receiver-view">
      <PortalHeading receiver />
      {error && <Alert>{error}</Alert>}
      <div className="work-grid">
        <div className="panel">
          <div className="panel-title">
            <Mic />
            <h2>Microphone input</h2>
          </div>
          <label>
            Input device
            <select disabled={busy} value={device} onChange={(e) => setDevice(e.target.value)}>
              <option value="">System default microphone</option>
              {devices.map((d, i) => (
                <option value={d.deviceId} key={d.deviceId}>
                  {d.label || `Microphone ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
          <Monitor
            label="LIVE INPUT WAVEFORM"
            analyser={state === 'listening' ? capture.current?.analyser : undefined}
          />
          <div className="actions">
            <button className="button primary" disabled={busy} onClick={start}>
              <Mic size={16} />
              {state === 'starting'
                ? 'Starting…'
                : state === 'listening'
                  ? 'Listening'
                  : 'Start Listening'}
            </button>
            <button className="button secondary" disabled={!busy} onClick={stop}>
              <Square size={14} />
              Stop listening
            </button>
          </div>
          <Status>
            {state === 'listening'
              ? 'Microphone active · decoder ready'
              : state === 'starting'
                ? 'Requesting microphone access'
                : 'Microphone off'}
          </Status>
          {info && (
            <details>
              <summary>Capture settings</summary>
              <dl className="detail-list">
                <dt>Device</dt>
                <dd>{info.label || 'Default input'}</dd>
                <dt>Decoder input</dt>
                <dd>{info.rate} Hz</dd>
                <dt>Track sample rate</dt>
                <dd>{info.settings.sampleRate ? `${info.settings.sampleRate} Hz` : 'Unreported'}</dd>
                {(['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const).map((key, i) => (
                  <div className="contents" key={key}>
                    <dt>{['Echo cancellation', 'Noise suppression', 'Automatic gain'][i]}</dt>
                    <dd>
                      {info.settings[key] === undefined
                        ? 'Unreported'
                        : info.settings[key]
                          ? 'On'
                          : 'Off'}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
          <div className="rx-stats">
            <div className="panel-title">
              <RadioReceiver />
              <h2>Packet reception</h2>
            </div>
            <div className="stats three">
              <div>
                <span>Received</span>
                <strong>{a.count}</strong>
              </div>
              <div>
                <span>Missing</span>
                <strong>{a.total ? a.total - a.count : '—'}</strong>
              </div>
              <div>
                <span>Rejected</span>
                <strong>{a.rejected}</strong>
              </div>
            </div>
          </div>
          <div className="progress-line">
            <span>Reconstruction</span>
            <span>{Math.floor(fraction * 100)}%</span>
          </div>
          <Progress value={fraction} />
          <Status>{status}</Status>
          {a.id !== null && (
            <details>
              <summary>Packet details</summary>
              <p className="packet-details">
                Session {a.id.toString(16).padStart(8, '0')} · {a.duplicates} duplicates
                <br />
                Missing sequences: {a.missing.join(', ') || 'none'}
              </p>
            </details>
          )}
        </div>
        <div className="panel result-panel">
          <div className="panel-title">
            <ScanLine />
            <h2>{url ? 'Reconstructed image' : 'Live reconstruction'}</h2>
          </div>
          <div className={'result-preview ' + (url ? 'has-image' : '')}>
            {url ? (
              <img src={url} alt="Verified reconstructed image" />
            ) : a.preview ? (
              <ProgressiveImage
                format={a.preview}
                strips={a.strips}
                total={a.total}
                completed={a.count}
              />
            ) : (
              <div>
                <FileImage size={36} strokeWidth={1.2} />
                <strong>Waiting for an image</strong>
                <p>
                  {a.version === 1
                    ? 'Older sender detected. The image will appear after file verification.'
                    : a.count
                      ? 'Image frames buffered. Waiting for the preview header.'
                      : 'Each incoming image frame fills in part of the preview.'}
                </p>
              </div>
            )}
          </div>
          {a.preview && !url && (
            <p className="footnote" role="status">
              {a.latestFrame !== undefined
                ? `Image frame ${a.latestFrame + 1} of ${a.total} received. Full image available after verification.`
                : 'Preview ready. Waiting for image frames.'}
            </p>
          )}
          {blob && (
            <p className="footnote">
              {blob.type} · {bytes(blob.size)} · SHA-256 verified
            </p>
          )}
          <div className="actions">
            {url && blob ? (
              <a
                className="button primary"
                href={url}
                download={`soundshare-${a.id?.toString(16)}.${blob.type.split('/')[1]}`}
              >
                <Download size={16} />
                Download image
              </a>
            ) : (
              <button className="button primary" disabled>
                <Download size={16} />
                Download image
              </button>
            )}
            <button
              className="button secondary"
              onClick={reset}
              disabled={!busy && !a.total && !error && !a.rejected}
            >
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
