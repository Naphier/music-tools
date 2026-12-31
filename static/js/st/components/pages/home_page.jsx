import * as React from "react"
import {Link} from "react-router-dom"

import {getSession} from "st/app"
import {setTitle} from "st/globals"
import {availableToolGroups} from "st/tool_navigation"
import {AuthLink} from "st/components/auth_navigation"
import {ActionIcon, IconChordLab} from "st/components/control_icons"

import styles from "./home_page.module.css"

export default function HomePage({outputType, output, onChangeOutput}) {
  const [testing, setTesting] = React.useState(false)
  const [error, setError] = React.useState("")
  const session = getSession()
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
        <h1 id="home-heading">Napland Music Tools</h1>
        <p>Read music, train your ear, and play along.</p>
        <div className={styles.actions}>
          <Link to="/staff" className={styles.primary} onClick={() => warmAudio("/staff")}>Start Staff training</Link>
          {session?.currentUser ? <Link to="/stats" className={styles.action}>View stats</Link> : <>
            <AuthLink to="/login" className={styles.action}>Sign in</AuthLink>
            <AuthLink to="/register" className={styles.action}>Create account</AuthLink>
          </>}
        </div>
      </div>
      <section className={styles.output} aria-labelledby="home-output-heading">
        <h2 id="home-output-heading"><ActionIcon name="volume" size={18} /> Sound output</h2>
        <p>{outputName}</p>
        <div className={styles.actions}>
          <button type="button" disabled={!output || testing} onClick={testNote}>
            {testing ? "Preparing audio…" : "Play test note"}
          </button>
          <button type="button" onClick={onChangeOutput}>Change output</button>
        </div>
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
  </main>
}
