import * as React from "react"
import {setTitle} from "st/globals"
import {parseNote} from "st/music"
import PianoSynth, {PIANO_VOICES} from "st/piano_synth"
import Keyboard from "st/components/keyboard"
import SearchSelect from "st/components/search_select"
import Toast from "st/components/toast"
import ui from "../ui.module.css"
import styles from "./piano_synth_page.module.css"

export default function PianoSynthPage() {
  const [voice, setVoice] = React.useState("piano")
  const [message, setMessage] = React.useState(null)
  const synth = React.useRef(null)

  React.useEffect(() => {
    setTitle("Piano Synthesizer")
    const engine = new PianoSynth()
    synth.current = engine
    return () => {
      synth.current = null
      engine.dispose()
    }
  }, [])

  function play(note) {
    const engine = synth.current
    engine?.noteOn(parseNote(note), voice).catch(() => {
      if (synth.current === engine) setMessage("Audio could not start. Tap a key to try again.")
    })
  }

  return <main className={ui.tool_page}>
    <h1 className="visually_hidden">Piano Synthesizer</h1>
    <section className={`${ui.panel} ${styles.panel}`} aria-label="Piano synthesizer">
      <div className={styles.voice}>
        <label id="piano-voice-label" htmlFor="piano-voice">Voice</label>
        <SearchSelect id="piano-voice" value={voice} options={PIANO_VOICES} onChange={setVoice}
          placeholder="Search voices…" emptyMessage="No matching voices" />
      </div>
      <Keyboard className={styles.keyboard} ariaLabel="Piano keyboard, C3 to C5"
        lower={48} upper={72} typingRoot="C4" standardOctaves
        onKeyDown={play} onKeyUp={note => synth.current?.noteOff(parseNote(note))} />
      <p className={styles.shortcuts}>Computer keys <kbd>Z</kbd>–<kbd>M</kbd> and <kbd>Q</kbd>–<kbd>I</kbd></p>
    </section>
    <Toast message={message} onDismiss={() => setMessage(null)} />
  </main>
}
