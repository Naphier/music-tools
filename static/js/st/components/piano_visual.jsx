import * as React from "react"
import {chordNote} from "st/chord_lab"
import {MiddleCOctaveContext, keyboardOctaveOffset} from "st/keyboard_labels"
import {OCTAVE_SIZE} from "st/music"
import styles from "./piano_visual.module.css"

export const PIANO_PITCHES = Array.from({length: 25}, (_, index) => 48 + index)
const accidental = pitch => [1, 3, 6, 8, 10].includes(pitch % 12)
export default function PianoVisual({tones, labels = "notes", onToggle, selected = [], noteLabels, startOctave = 3, className}) {
  const octaveOffset = keyboardOctaveOffset(React.useContext(MiddleCOctaveContext))
  const pitchName = pitch => `${chordNote(pitch)}${Math.floor(pitch / OCTAVE_SIZE) + octaveOffset}`
  let whites = 0
  const pitches = PIANO_PITCHES.map(pitch => pitch + (startOctave - 3) * 12)
  return <div className={className ? `${styles.surface} ${className}` : styles.surface}>
    <div className={styles.keyboard} role="group" aria-label={`Two-octave piano, ${pitchName(pitches[0])} to ${pitchName(pitches.at(-1))}`}>
      {pitches.map(pitch => {
        const black = accidental(pitch)
        const position = black ? whites - .32 : whites++
        const tone = (tones || noteLabels)?.find(note => note.pitchClass === pitch % 12)
        const active = tones ? !!tone : selected.includes(pitch)
        const name = pitchName(pitch)
        const noteLabel = tone?.name?.replaceAll("#", "♯").replaceAll("b", "♭") || chordNote(pitch)
        const text = labels === "pitch" ? name : labels === "degrees" ? tone?.interval : labels === "both" ? `${noteLabel} ${tone?.interval || ""}` : noteLabel
        const className = `${black ? styles.black : styles.white} ${active ? styles.active : ""} ${tone?.degree === 1 ? styles.root : ""}`
        const props = {className, "data-pitch": pitch, style: {left: `${position * 100 / 15}%`}, "aria-label": `${name}${tone ? `, degree ${tone.interval}` : ""}${active ? ", highlighted" : ""}`}
        return onToggle ? <button {...props} type="button" key={pitch} aria-pressed={active} onClick={() => onToggle(pitch)}><span>{active ? text : ""}</span></button>
          : <div {...props} role="img" key={pitch}><span>{active ? text : ""}</span></div>
      })}
    </div>
  </div>
}
