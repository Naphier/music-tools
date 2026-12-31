import * as React from "react"
import {Link} from "react-router-dom"

import {getSession} from "st/app"
import {authUrl} from "st/auth"
import {setTitle} from "st/globals"
import {availableToolGroups} from "st/tool_navigation"
import {AuthLink} from "st/components/auth_navigation"
import Lightbox from "st/components/lightbox"
import PianoVolume from "st/components/piano_volume"
import {ActionIcon, IconChordLab} from "st/components/control_icons"

import styles from "./home_page.module.css"

export default function HomePage({outputType, output, onChangeOutput, pianoVolume, onPianoVolumeChange}) {
  const [testing, setTesting] = React.useState(false)
  const [error, setError] = React.useState("")
  const [showStatsPrompt, setShowStatsPrompt] = React.useState(false)
  const session = getSession()
  const user = session?.currentUser
  const name = user && (user.displayName || user.defaultDisplayName || user.username)
  const outputName = outputType === "internal" ? "Internal piano" :
    outputType === "none" ? "Off" : output?.output?.name || "MIDI device unavailable"

  React.useEffect(() => { setTitle() }, [])
  React.useEffect(() => { setError("") }, [output])

  async function testNote() {
    setTesting(true)
    setError("")
    try {
      await output.testNote()
    } catch {
      setError("Could not play a test note. Try again or change the output.")
    } finally {
      setTesting(false)
    }
  }

  function warmAudio(path) {
    if (outputType === "internal" && /^\/(staff|ear-training|play-along)$/.test(path)) {
      output?.ready().catch(() => {})
    }
  }

  return <main className={styles.page}>
    <section className={styles.start} aria-labelledby="home-heading">
      <div className={styles.intro}>
        <h1 id="home-heading">{user ? `Welcome back, ${name}` : "Welcome to Napland Music Tools"}</h1>
        <div className={styles.actions}>
          {user ? <Link to="/stats" className={styles.action}><ActionIcon name="stats" size={16} /> View stats</Link> : <>
            <AuthLink to="/login" className={styles.primary}>Log in</AuthLink>
            <AuthLink to="/register" className={styles.action}>Create account</AuthLink>
            <button type="button" className={`${styles.action} ${styles.gated}`} aria-haspopup="dialog"
              onClick={() => setShowStatsPrompt(true)}><ActionIcon name="stats" size={16} /> View stats</button>
          </>}
          <Link to="/account" className={styles.action} aria-label="Account" title="Account">
            <ActionIcon name="account" size={18} />
          </Link>
        </div>
      </div>
      <section className={styles.output} aria-labelledby="home-output-heading">
        <h2 id="home-output-heading"><ActionIcon name="volume" size={18} /> Sound output</h2>
        <p>{outputName}</p>
        <div className={styles.actions}>
          <button type="button" disabled={!output || testing} onClick={testNote}>
            {testing ? "Preparing audio…" : "Play test note"}
          </button>
          <button type="button" className={styles.action} onClick={onChangeOutput}>
            <ActionIcon name="plug" size={16} /> Change output
          </button>
        </div>
        {outputType === "internal" && <PianoVolume value={pianoVolume} onChange={onPianoVolumeChange} />}
        {error && <p role="alert">{error}</p>}
      </section>
    </section>

    <nav className={styles.tools} aria-label="Browse tools">
      {availableToolGroups(session?.features).map(([title, links]) => <section key={title} aria-label={title}>
        <h2>{title}</h2>
        <ul className={styles.tiles}>
          {links.map(([path, label, icon]) => <li key={path}>
            <Link to={path} onClick={() => warmAudio(path)}>{icon === "lab" ? <IconChordLab /> : <ActionIcon name={icon} />}<span>{label}</span></Link>
          </li>)}
        </ul>
      </section>)}
    </nav>

    {showStatsPrompt && <Lightbox ariaLabelledby="stats-account-heading" onClose={() => setShowStatsPrompt(false)}>
      <h2 id="stats-account-heading">View stats</h2>
      <p>You need an account to view your practice stats.</p>
      <div className={styles.actions}>
        <Link to={authUrl("/register", {pathname: "/stats"})} className={styles.primary}>Create account</Link>
        <button type="button" onClick={() => setShowStatsPrompt(false)}>Close</button>
      </div>
    </Lightbox>}
  </main>
}
