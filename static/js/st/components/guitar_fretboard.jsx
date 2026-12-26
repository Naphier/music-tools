import * as React from "react"
import IconReset from "st/components/reset_icon"
import {FRET_MARKERS} from "st/chord_diagram_data"
import {chordNote} from "st/chord_lab"
import {OPEN_PITCHES, STRING_NAMES} from "st/guitar_chords"
import styles from "./guitar_visuals.module.css"

export default function GuitarFretboard({frets = Array(6).fill(null), onChange, tones, labels = "notes", showAllNotes = false, onReset, quiet = false, quizRoot, onAnswer, wrongPitches, compact = false}) {
  const lastFret = Math.max(12, ...frets.map(f => f || 0)) > 12 ? 24 : 12
  const select = (string, fret) => onChange?.(frets.map((value, index) => index === string ? (value === fret ? null : fret) : value))
  const [focusPosition, setFocusPosition] = React.useState(null)
  const Cell = onChange || quizRoot ? "button" : "div"
  const rowSize = lastFret + 1
  const fitsWidth = !!quizRoot || compact
  const keyboardGrid = !!quizRoot || (compact && !!onChange)
  const tabPosition = focusPosition ?? (quizRoot ? (5 - quizRoot.string) * rowSize + quizRoot.fret : 0)
  const moveFocus = event => {
    const position = event.target.dataset.position
    const move = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -rowSize, ArrowDown: rowSize}[event.key]
    if (position === undefined || !move) return
    event.preventDefault()
    const index = Number(position)
    const next = index + move
    if (Math.abs(move) === 1 && Math.floor(next / rowSize) !== Math.floor(index / rowSize)) return
    event.currentTarget.querySelector(`[data-position="${next}"]`)?.focus()
  }
  const columns = fitsWidth ? `repeat(${lastFret + 1}, minmax(0, 1fr))` : `48px repeat(${lastFret}, minmax(52px, 1fr))`
  return <section aria-label="Guitar fretboard"
    className={[styles.instrument, fitsWidth && styles.compact, quizRoot && styles.quiz].filter(Boolean).join(" ")}>
    <div className={styles.toolbar}>
      {!quiet && <span className={styles.fretboard_hint}>Standard tuning · E A D G B E · {onChange ? "Tap a fret to place a note; tap it again to mute the string. ○ open · × muted." : "Outlined blue dots mark the tonic."}</span>}
      {onReset && <button type="button" className={styles.reset} aria-label="Reset fretboard" title="Reset fretboard" onClick={onReset}>
        <IconReset width={20} />
      </button>}
    </div>
    <div className={styles.scroll} tabIndex={keyboardGrid ? undefined : 0} role="group"
      aria-label={`${quizRoot ? "Select the target note" : compact ? "Enter a guitar chord" : "Scrollable fretboard"}, frets 0 to ${lastFret}`}
      onKeyDown={keyboardGrid ? moveFocus : undefined}>
      <div className={styles.fretboard} style={lastFret > 12 ? {minWidth: 1700} : undefined}>
        {[5, 4, 3, 2, 1, 0].map(string => <div className={styles.string} style={{gridTemplateColumns: columns}} key={string}>
          {Array.from({length: lastFret + 1}, (_, fret) => {
            const pitch = OPEN_PITCHES[string] + fret
            const tone = tones?.find(note => note.pitchClass === pitch % 12)
            const selected = quizRoot ? quizRoot.string === string && quizRoot.fret === fret : onChange ? frets[string] === fret : !!tone
            const note = tone?.name?.replaceAll("#", "♯").replaceAll("b", "♭") || chordNote(pitch)
            const content = labels === "degrees" && tone ? tone.interval : labels === "both" && tone ? `${note} ${tone.interval}` : note
            const display = selected ? content : showAllNotes ? chordNote(pitch) : fret === 0 ? (onChange && !compact && frets[string] === null ? "×" : STRING_NAMES[string].replace("High ", "").replace("Low ", "")) : ""
            const position = (5 - string) * rowSize + fret
            const wrong = quizRoot && wrongPitches?.[pitch % 12]
            const location = `${STRING_NAMES[string]} ${fret === 0 ? "open" : `fret ${fret}`}`
            return <Cell key={fret} type={Cell === "button" ? "button" : undefined} role={Cell === "div" ? "img" : undefined}
              data-position={keyboardGrid ? position : undefined}
              tabIndex={keyboardGrid ? (position === tabPosition ? 0 : -1) : undefined}
              onFocus={keyboardGrid ? () => setFocusPosition(position) : undefined}
              className={fret === 0 ? styles.open : undefined}
              aria-pressed={onChange ? selected : undefined}
              aria-disabled={wrong || undefined}
              aria-label={quizRoot ? `${location}${selected ? `, root ${quizRoot.label}` : ""}${wrong ? ", incorrect" : ""}` : `${location}, ${note}${tone ? `, degree ${tone.interval}` : ""}${selected ? ", highlighted" : ""}`}
              onClick={quizRoot ? () => onAnswer(pitch) : onChange ? () => select(string, fret) : undefined}>
              <span className={`${selected ? styles.selected_note : styles.note} ${selected && tone?.degree === 1 ? styles.root_note : ""}`}>{quizRoot && (selected || fret !== 0) ? "" : display}</span>
            </Cell>
          })}
        </div>)}
        <div className={styles.fret_numbers} style={{gridTemplateColumns: columns}}>{Array.from({length: lastFret + 1}, (_, fret) => <span key={fret}>
          {fitsWidth && fret ? fret : FRET_MARKERS.includes(fret) ? fret : ""}{FRET_MARKERS.includes(fret) && <small>{fret === 12 ? "••" : "•"}</small>}
        </span>)}</div>
      </div>
    </div>
  </section>
}
