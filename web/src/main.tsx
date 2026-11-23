import { createRoot } from 'react-dom/client'
import { AudioLines, BookOpen, Cpu, PanelsTopLeft } from 'lucide-react'
import '@fontsource-variable/geist'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import { Guide, Home } from './ui/Home'
import { Sender } from './ui/Sender'
import { Receiver } from './ui/Receiver'

const path = window.location.pathname.replace(/\/+$/, '') || '/'
const guide = path === '/guide'
function App() {
  return (
    <>
      <header className="site-head">
        <div className="head-inner">
          <a className="brand" href="/" aria-label="SoundShare workspace">
            <img src="/mark.svg" alt="" />
            SoundShare
          </a>
          <nav aria-label="Main navigation">
            <a href="/" className={!guide ? 'active' : ''}>
              <PanelsTopLeft />
              Workspace
            </a>
            <a href="/guide" className={guide ? 'active' : ''}>
              <BookOpen />
              Field guide
            </a>
          </nav>
          <div className="local-label">
            <span />
            Local processing
          </div>
        </div>
      </header>
      <main>
        {path === '/' ? (
          <Home />
        ) : path === '/sender' ? (
          <Sender />
        ) : path === '/receiver' ? (
          <Receiver />
        ) : guide ? (
          <Guide />
        ) : (
          <article className="guide">
            <h1>Page unavailable.</h1>
            <a className="button secondary" href="/">
              Open workspace
            </a>
          </article>
        )}
      </main>
      <footer>
        <div>
          <span>
            <AudioLines size={16} />
            SoundShare
          </span>
          <span className="footer-detail">
            <Cpu size={13} />
            ggwave modem
            <i />
            Protocol v2.0
          </span>
        </div>
      </footer>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
