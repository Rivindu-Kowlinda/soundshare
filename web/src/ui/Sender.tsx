import { useEffect, useRef, useState } from 'react'
import { AudioLines, Play, Radio, Repeat2, Square, Volume2 } from 'lucide-react'
import type { Prepared } from '../image/prepare'
import { ProgressiveImage } from './ProgressiveImage'
import { ImagePreparation } from './ImagePreparation'
import { measureRound, Playback, type PlayProgress } from '../audio/playback'
import type { Mode } from '../audio/modem'
import { Alert, Monitor, PortalHeading, Progress, Status, time } from './shared'

export function Sender() {
  const [prepared, setPrepared] = useState<Prepared>()
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<Mode>('normal')
  const [rounds, setRounds] = useState(1)
  const [gap, setGap] = useState(350)
  const [volume, setVolume] = useState(0.5)
  const [duration, setDuration] = useState<number>()
  const [progress, setProgress] = useState<PlayProgress>()
  const [state, setState] = useState<'idle' | 'playing' | 'sent' | 'stopped'>('idle')
  const player = useRef<Playback | undefined>(undefined)
  const playing = state === 'playing'

  useEffect(() => {
    setProgress(undefined)
    setState('idle')
  }, [prepared, mode, rounds, gap])
  useEffect(() => {
    let current = true
    setDuration(undefined)
    if (prepared)
      measureRound(prepared.transfer, mode)
        .then((d) => {
          if (current) setDuration(d)
        })
        .catch((e) => {
          if (current) setError(String(e.message || e))
        })
    return () => {
      current = false
    }
  }, [prepared, mode])
  useEffect(() => {
    const close = () => {
      player.current?.close()
      player.current = undefined
    }
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [])
  async function start() {
    if (!prepared || player.current) return
    let active: Playback | undefined
    try {
      if (!window.AudioContext) throw new Error('Web Audio is unavailable. Try desktop Chrome or Edge.')
      active = new Playback(volume)
      player.current = active
      setError('')
      setProgress(undefined)
      setState('playing')
      await active.play(prepared.transfer, { mode, rounds, gap, volume }, setProgress)
      if (player.current === active) setState('sent')
    } catch (e) {
      if (!active || player.current === active) {
        setError(e instanceof Error ? e.message : String(e))
        setState('stopped')
      }
    } finally {
      if (player.current === active) player.current = undefined
    }
  }
  function stop() {
    const active = player.current
    player.current = undefined
    active?.close()
    setState('stopped')
  }
  const estimated =
    duration !== undefined && prepared
      ? duration * rounds + ((prepared.transfer.round.length * rounds - 1) * gap) / 1000
      : undefined
  const fraction = progress?.fraction ?? 0
  return (
    <div className="sender-view">
      <PortalHeading />
      {error && <Alert>{error}</Alert>}
      <div className="work-grid">
        <ImagePreparation
          playing={playing}
          prepared={prepared}
          setPrepared={setPrepared}
          setPreparing={setPreparing}
          setError={setError}
        />
        <div className="panel">
          <div className="panel-title">
            <Radio />
            <h2>Transmission</h2>
          </div>
          <Monitor label="SPEAKER OUTPUT" analyser={playing ? player.current?.analyser : undefined} />
          <fieldset className="settings-fields" disabled={playing}>
            <label>
              Transmission mode
              <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
                <option value="normal">Audible Normal</option>
                <option value="fast">Audible Fast</option>
              </select>
            </label>
            <label>
              Redundancy
              <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'round' : 'rounds'}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <div className="volume-field">
            <label htmlFor="volume">
              <Volume2 size={16} />
              Output volume
            </label>
            <span>{Math.round(volume * 100)}%</span>
            <input
              id="volume"
              type="range"
              min="0.05"
              max="0.8"
              step="0.01"
              value={volume}
              onChange={(e) => {
                const v = Number(e.target.value)
                setVolume(v)
                player.current?.volume(v)
              }}
            />
          </div>
          <div className="packet-spacing">
            <label>
              Gap between packets
              <select disabled={playing} value={gap} onChange={(e) => setGap(Number(e.target.value))}>
                {[0, 20, 250, 350, 500, 750].map((n) => (
                  <option value={n} key={n}>
                    {n === 0 ? '0 ms · Gapless' : n + ' ms'}
                  </option>
                ))}
              </select>
            </label>
            {gap <= 20 && (
              <p className="footnote">
                Short gaps save silence between frames. Increase spacing if the receiver misses frames.
              </p>
            )}
          </div>
          <div className="stats">
            <div>
              <span>Data packets</span>
              <strong>{prepared?.transfer.total ?? '—'}</strong>
            </div>
            <div>
              <span>Estimated time</span>
              <strong>{estimated === undefined ? '—' : time(estimated)}</strong>
            </div>
          </div>
          {estimated !== undefined && (estimated > 180 || (prepared?.blob.size ?? 0) > 8192) && (
            <Alert>
              This transfer takes about {time(estimated)}. A smaller edge or the Fast preset shortens the
              round.
            </Alert>
          )}
          <div className="progress-line">
            <span>
              {progress
                ? `Frame ${progress.index + 1}/${progress.frames} · Round ${progress.round}/${rounds}`
                : 'Playback progress'}
            </span>
            <span>{Math.floor(fraction * 100)}%</span>
          </div>
          <Progress value={fraction} />
          {progress && prepared?.transfer.preview && (
            <ProgressiveImage
              format={prepared.transfer.preview}
              strips={prepared.transfer.strips}
              total={prepared.transfer.total}
              completed={progress.imageFrames}
              sender
            />
          )}
          <Status>
            {playing
              ? 'Transmitting through speaker'
              : state === 'sent'
                ? 'Playback complete. Check the receiver for verification.'
                : state === 'stopped'
                  ? 'Playback stopped. Repeat to send the same session.'
                  : preparing
                    ? 'Preparing image…'
                    : prepared
                      ? 'Ready. Start listening on the receiver first.'
                      : 'Waiting for an image'}
          </Status>
          <div className="actions">
            <button
              className="button primary"
              disabled={!prepared || playing || duration === undefined}
              onClick={start}
            >
              {state === 'sent' || state === 'stopped' ? <Repeat2 size={16} /> : <Play size={16} />}{' '}
              {state === 'sent' || state === 'stopped' ? 'Repeat transmission' : 'Start Transmission'}
            </button>
            <button className="button secondary" disabled={!playing} onClick={stop}>
              <Square size={14} />
              Stop
            </button>
          </div>
        </div>
      </div>
      <p className="footnote">
        <AudioLines size={15} />
        Keep this tab open to repeat rounds with the same transfer ID.
      </p>
    </div>
  )
}
