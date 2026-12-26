import * as React from "react"
import {useNavigate, useSearchParams} from "react-router-dom"

import PianoSynth from "st/piano_synth"
import {setTitle} from "st/globals"
import ToolOptions from "st/components/tool_options"
import ui from "st/components/ui.module.css"
import styles from "st/components/flash_cards/flash_cards.module.css"
import NoteMathExercise from "st/components/flash_cards/note_math_exercise"
import ChordIdentificationExercise from "st/components/flash_cards/chord_identification_exercise"

const exercises = {
  "note-math": NoteMathExercise,
  "chord-identification": ChordIdentificationExercise,
}

export default function FlashCardPage({mode = "note-math"}) {
  const navigate = useNavigate()
  const Exercise = exercises[mode] || NoteMathExercise
  const [settings, setSettings] = React.useState(() => Exercise.defaultSettings())
  const ExerciseOptions = Exercise.ExerciseOptions
  const [searchParams, setSearchParams] = useSearchParams()
  const noteMath = mode === "note-math"
  const requestedInstrument = searchParams.get("instrument")
  const guitar = requestedInstrument === "guitar"
  const piano = noteMath && requestedInstrument === "piano"
  const instrument = guitar ? "guitar" : piano ? "piano" : ""

  const [audio] = React.useState(() => new PianoSynth())
  React.useEffect(() => {
    setTitle("Flash Cards")
    return () => audio.dispose()
  }, [audio])
  React.useEffect(() => () => audio.stopPhrase(), [audio, instrument])

  function playAnswer(groups) {
    // Browser audio availability should never interrupt grading or navigation.
    audio.playPhrase(groups).catch(() => {})
  }

  return <main className={`${ui.tool_page} ${styles.flash_card_page}`}>
    <h1 className="visually_hidden">Flash Cards</h1>
    <div className={styles.exercise_controls}>
      <select aria-label="Flash card exercise" value={mode}
        onChange={event => navigate({pathname: `/flash-cards/${event.target.value}`, search: guitar ? "?instrument=guitar" : ""})}>
        {Object.entries(exercises).map(([id, item]) => <option key={id} value={id}>{item.exerciseName}</option>)}
      </select>
      <ToolOptions title="Settings">
        <ExerciseOptions currentSettings={settings} updateSettings={setSettings} />
      </ToolOptions>
      <select aria-label="Flash card instrument" value={instrument}
        onChange={event => setSearchParams(params => {
          const next = new URLSearchParams(params)
          if (event.target.value) next.set("instrument", event.target.value)
          else next.delete("instrument")
          return next
        }, {replace: true})}>
        <option value="">{noteMath ? "Notes" : "Staff"}</option>
        <option value="guitar">Guitar</option>
        {noteMath && <option value="piano">Piano</option>}
      </select>
    </div>
    <Exercise settings={settings} guitar={guitar} piano={piano} playAnswer={playAnswer} />
  </main>
}
