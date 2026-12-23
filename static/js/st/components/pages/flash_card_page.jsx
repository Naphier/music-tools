import * as React from "react"
import {useNavigate} from "react-router-dom"

import {setTitle} from "st/globals"
import ToolOptions from "st/components/tool_options"
import ui from "st/components/ui.module.css"
import styles from "st/components/flash_cards/flash_cards.module.css"
import NoteMathExercise from "st/components/flash_cards/note_math_exercise"
import ChordIdentificationExercise from "st/components/flash_cards/chord_identification_exercise"
import GuitarExercise from "st/components/flash_cards/guitar_exercise"

const exercises = {
  "note-math": NoteMathExercise,
  "chord-identification": ChordIdentificationExercise,
  guitar: GuitarExercise,
}

export default function FlashCardPage({mode = "note-math"}) {
  const navigate = useNavigate()
  const Exercise = exercises[mode] || NoteMathExercise
  const [settings, setSettings] = React.useState(() => Exercise.defaultSettings())
  const ExerciseOptions = Exercise.ExerciseOptions

  React.useEffect(() => { setTitle("Flash Cards") }, [])

  return <main className={`${ui.tool_page} ${styles.flash_card_page}`}>
    <h1 className="visually_hidden">Flash Cards</h1>
    <div className={styles.exercise_controls}>
      <select aria-label="Flash card exercise" value={mode}
        onChange={event => navigate(`/flash-cards/${event.target.value}`)}>
        {Object.entries(exercises).map(([id, item]) => <option key={id} value={id}>{item.exerciseName}</option>)}
      </select>
      <ToolOptions title="Settings">
        <ExerciseOptions currentSettings={settings} updateSettings={setSettings} />
      </ToolOptions>
    </div>
    <Exercise settings={settings} />
  </main>
}
