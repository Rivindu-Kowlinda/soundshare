import {
  AudioLines,
  Binary,
  CircuitBoard,
  Image as ImageIcon,
  Layers3,
  Mic,
  Radio,
  ScanLine,
  Upload,
  Volume2,
  Waves,
  Waypoints,
} from 'lucide-react'
import { WaveField } from './WaveField'

function MiniSignal({ rx }: { rx: boolean }) {
  return (
    <div className={'mini-signal ' + (rx ? 'rx' : '')} aria-hidden="true">
      {Array.from({ length: 31 }, (_, i) => {
        const envelope = Math.sin((Math.PI * i) / 30) ** 1.3
        const value = rx
          ? Math.abs(Math.sin(i * 0.37) * Math.cos(i / 8))
          : Math.abs(Math.cos(i * 0.39) * Math.sin(i / 7))
        return <b key={i} style={{ height: 2 + 31 * envelope * value }} />
      })}
    </div>
  )
}
function PortalCard({ rx = false }: { rx?: boolean }) {
  const Icon = rx ? Mic : Upload
  return (
    <a className={'portal-card ' + (rx ? 'blue' : 'violet')} href={rx ? '/receiver' : '/sender'}>
      <div className="card-top flex items-center justify-between">
        <span className="portal-symbol">
          <Icon size={25} strokeWidth={1.7} />
        </span>
        <MiniSignal rx={rx} />
      </div>
      <div className="card-type">
        <span />
        {rx ? 'RX / INPUT' : 'TX / OUTPUT'}
      </div>
      <h3>{rx ? 'Receive an image' : 'Send an image'}</h3>
      <p>
        {rx
          ? 'Listen with your microphone and reconstruct an incoming image.'
          : 'Encode an image into sound and broadcast it through your speaker.'}
      </p>
      <span className="open-portal">
        {rx ? <Mic size={16} /> : <Radio size={16} />}Open {rx ? 'receiver' : 'sender'}
      </span>
    </a>
  )
}
export function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="short-line" />
            ACOUSTIC WORKSPACE
          </div>
          <h1>
            Image transfer,
            <br />
            <em>over sound.</em>
          </h1>
          <p>Move images between nearby devices using only a speaker and a microphone.</p>
          <div className="hero-meta">
            <span>
              <Waves />
              Audible FSK
            </span>
            <b />
            <span>
              <CircuitBoard />
              Browser-based
            </span>
          </div>
        </div>
        <WaveField />
      </section>
      <section className="portals">
        <div className="section-title">
          <h2>Transfer portals</h2>
          <span className="section-rule" />
          <span className="section-caption">
            <Waypoints size={14} />
            ONE-WAY LINK
          </span>
        </div>
        <div className="portal-grid">
          <PortalCard />
          <PortalCard rx />
        </div>
      </section>
      <section className="signal-path">
        <div className="path-heading">
          <Layers3 size={19} />
          <h2>Signal path</h2>
        </div>
        <div className="path-stages">
          <span>
            <ImageIcon />
            Image
          </span>
          <i />
          <span>
            <Binary />
            Packets
          </span>
          <i />
          <span className="signal-stage">
            <AudioLines />
            Sound
          </span>
          <i />
          <span>
            <ScanLine />
            Verified image
          </span>
        </div>
      </section>
    </>
  )
}
export function Guide() {
  return (
    <article className="guide">
      <div className="eyebrow">
        <span className="short-line" />
        FIELD GUIDE
      </div>
      <h1>
        Through the air<span>.</span>
      </h1>
      <p className="guide-intro">
        A first transfer takes two computers, a speaker, a microphone and a quiet room.
      </p>
      <div className="guide-grid">
        {[
          [
            Mic,
            'Start the receiver',
            'Open the receiver in desktop Chrome or Edge over HTTPS or localhost. Choose the built-in microphone, click Start Listening and grant access. Wait for the listening status.',
          ],
          [
            ImageIcon,
            'Prepare a small image',
            'Open the sender on the other computer. Choose a simple PNG, JPEG or WebP. The Fast preset or the 32-pixel test card keeps the first round short.',
          ],
          [
            Volume2,
            'Play the transmission',
            'Use physical speakers and begin with moderate system volume. Place the microphone about 20–50 cm away. Keep both tabs active and start transmission in Audible Normal mode.',
          ],
          [
            ScanLine,
            'Verify and download',
            'Each data frame paints a strip of the live preview. The full image appears after SHA-256 verification. If packets are missing, repeat the same transmission with the prepared image still loaded. Leave the receiver open to keep its packets.',
          ],
        ].map(([Icon, title, body]) => {
          const Glyph = Icon as typeof Mic
          return (
            <section className="panel guide-card" key={String(title)}>
              <Glyph size={23} />
              <h2>{String(title)}</h2>
              <p>{String(body)}</p>
            </section>
          )
        })}
      </div>
      <section className="panel guide-notes">
        <h2>Reading the signal</h2>
        <p>
          <strong>No packets yet?</strong> Check the microphone trace and the selected output. Move away
          from fans or music, disable audio enhancements where available, and try a lower volume if the
          signal clips.
        </p>
        <p>
          <strong>How long will it take?</strong> A 100-byte image chunk takes several seconds to
          transmit. The sender estimates the full duration using the actual modem waveform lengths,
          including repeated headers and gaps.
        </p>
        <p>
          <strong>Who can receive it?</strong> Any compatible microphone within earshot can decode the
          signal. CRC and SHA-256 check integrity. The audio carries the image in the clear.
        </p>
      </section>
      <p className="footnote">
        <a className="guide-download" href="/test-card.png" download="soundshare-test-card.png">
          Download the 32 × 32 test image
        </a>
      </p>
      <div className="actions">
        <a className="button primary" href="/receiver">
          <Mic size={16} />
          Open receiver
        </a>
        <a className="button secondary" href="/sender">
          <Upload size={16} />
          Open sender
        </a>
      </div>
    </article>
  )
}
