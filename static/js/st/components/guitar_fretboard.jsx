import * as React from "react"
import IconReset from "st/components/reset_icon"
import {FRET_MARKERS} from "st/chord_diagram_data"
import {chordNote} from "st/chord_lab"
import {OPEN_PITCHES, STRING_NAMES} from "st/guitar_chords"
import styles from "./guitar_visuals.module.css"

export default function GuitarFretboard({frets = Array(6).fill(null), onChange, tones, labels = "notes", showAllNotes = false, onReset, quiet = false, prompt}) {
  const lastFret = Math.max(12, ...frets.map(f => f || 0)) > 12 ? 24 : 12
  const select = (string, fret) => onChange?.(frets.map((value, index) => index === string ? (value === fret ? null : fret) : value))
  const Cell = onChange ? "button" : "div"
  const columns = prompt ? `repeat(${lastFret + 1}, minmax(0, 1fr))` : `48px repeat(${lastFret}, minmax(52px, 1fr))`
  return <section aria-label="Guitar fretboard" aria-hidden={prompt ? true : undefined}
    className={prompt ? `${styles.instrument} ${styles.quiz}` : styles.instrument}>
    <div className={styles.toolbar}>
      {!quiet && <span className={styles.fretboard_hint}>Standard tuning · E A D G B E · {onChange ? "Tap a fret to place a note; tap it again to mute the string. ○ open · × muted." : "Outlined blue dots mark the tonic."}</span>}
      {onReset && <button type="button" className={styles.reset} aria-label="Reset fretboard" title="Reset fretboard" onClick={onReset}>
        <IconReset width={20} />
      </button>}
    </div>
    <div className={styles.scroll} tabIndex={prompt ? undefined : 0} role="group" aria-label={`Scrollable fretboard, frets 0 to ${lastFret}`}>
      <div className={styles.fretboard} style={lastFret > 12 ? {minWidth: 1700} : undefined}>
        {[5, 4, 3, 2, 1, 0].map(string => <div className={styles.string} style={{gridTemplateColumns: columns}} key={string}>
          {Array.from({length: lastFret + 1}, (_, fret) => {
            const pitch = OPEN_PITCHES[string] + fret
            const tone = tones?.find(note => note.pitchClass === pitch % 12)
            const selected = prompt ? prompt.string === string && prompt.fret === fret : onChange ? frets[string] === fret : !!tone
            const note = tone?.name?.replaceAll("#", "♯").replaceAll("b", "♭") || chordNote(pitch)
            const content = labels === "degrees" && tone ? tone.interval : labels === "both" && tone ? `${note} ${tone.interval}` : note
            const display = selected ? content : showAllNotes ? chordNote(pitch) : fret === 0 ? (onChange && frets[string] === null ? "×" : STRING_NAMES[string].replace("High ", "").replace("Low ", "")) : ""
            return <Cell key={fret} type={onChange ? "button" : undefined} role={onChange || prompt ? undefined : "img"}
              className={fret === 0 ? styles.open : undefined}
              aria-pressed={onChange ? selected : undefined}
              aria-label={prompt ? undefined : `${STRING_NAMES[string]} ${fret === 0 ? "open" : `fret ${fret}`}, ${note}${tone ? `, degree ${tone.interval}` : ""}${selected ? ", highlighted" : ""}`}
              onClick={onChange ? () => select(string, fret) : undefined}>
              <span className={`${selected ? styles.selected_note : styles.note} ${selected && tone?.degree === 1 ? styles.root_note : ""}`}>{prompt && fret !== 0 ? "" : display}</span>
            </Cell>
          })}
        </div>)}
        <div className={styles.fret_numbers} style={{gridTemplateColumns: columns}}>{Array.from({length: lastFret + 1}, (_, fret) => <span key={fret}>
          {prompt && fret ? fret : FRET_MARKERS.includes(fret) ? fret : ""}{FRET_MARKERS.includes(fret) && <small>{fret === 12 ? "••" : "•"}</small>}
        </span>)}</div>
      </div>
    </div>
  </section>
}
