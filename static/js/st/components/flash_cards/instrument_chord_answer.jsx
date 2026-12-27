import * as React from "react"
import {CardActions} from "st/components/flash_cards/common"
import GuitarFretboard from "st/components/guitar_fretboard"
import PianoVisual from "st/components/piano_visual"
import {guitarPitches, OPEN_PITCHES} from "st/guitar_chords"
import styles from "./flash_cards.module.css"

const mutedStrings = OPEN_PITCHES.map(() => null)

export default function InstrumentChordAnswer({input, onSkip, onSubmit}) {
  const guitar = input === "guitar"
  const [selection, setSelection] = React.useState(() => guitar ? mutedStrings : [])
  const [feedback, setFeedback] = React.useState(null)
  const pitches = guitar ? guitarPitches(selection) : selection

  function updateSelection(next) {
    setSelection(next)
    setFeedback(null)
  }

  return <CardActions onSkip={onSkip} controls={<>
    <button type="button" disabled={!pitches.length} onClick={() => setFeedback(onSubmit(pitches))}>Check chord</button>
    <button type="button" disabled={!pitches.length} onClick={() => updateSelection(guitar ? mutedStrings : [])}>Clear</button>
  </>}>
    {guitar
      ? <GuitarFretboard compact quiet frets={selection} onChange={updateSelection} />
      : <PianoVisual className={styles.chord_piano} selected={selection} labels="pitch"
        onToggle={pitch => updateSelection(selection.includes(pitch) ? selection.filter(note => note !== pitch) : [...selection, pitch])} />}
    <div className={styles.answer_feedback} role="status">{feedback}</div>
  </CardActions>
}
