import * as React from "react"
import {useNavigate, useSearchParams} from "react-router-dom"

import PianoSynth from "st/piano_synth"
import NoteStats from "st/note_stats"
import {getSession} from "st/app"
import {readConfig, writeConfig} from "st/config"
import {setTitle} from "st/globals"
import {ActionIcon} from "st/components/control_icons"
import ToolOptions from "st/components/tool_options"
import ui from "st/components/ui.module.css"
import styles from "st/components/flash_cards/flash_cards.module.css"
import NoteMathExercise from "st/components/flash_cards/note_math_exercise"
import ChordIdentificationExercise from "st/components/flash_cards/chord_identification_exercise"

const exercises = {
  "note-math": NoteMathExercise,
  "chord-identification": ChordIdentificationExercise,
}
const mutePreference = "napland:flash-cards:muted"

export default function FlashCardPage({mode = "note-math"}) {
  const navigate = useNavigate()
  const Exercise = exercises[mode] || NoteMathExercise
  const [settings, setSettings] = React.useState(() => Exercise.defaultSettings())
  const ExerciseOptions = Exercise.ExerciseOptions
  const [searchParams, setSearchParams] = useSearchParams()
  const noteMath = mode === "note-math"
  const requestedInstrument = searchParams.get("instrument")
  const guitar = requestedInstrument === "guitar"
  const piano = requestedInstrument === "piano"
  const instrument = guitar ? "guitar" : piano ? "piano" : ""
  const staffView = !noteMath && !instrument
  const requestedAnswer = searchParams.get("answer")
  const answerInput = staffView && (requestedAnswer === "piano" || requestedAnswer === "guitar") ? requestedAnswer : ""

  const [audio] = React.useState(() => new PianoSynth())
  const [stats] = React.useState(() => new NoteStats(getSession().currentUser, {tool: "flash-cards"}))
  React.useEffect(() => () => stats.dispose(), [stats])

  function recordAnswer(correct) {
    if (correct) stats.hitNotes([])
    else stats.missNotes([])
  }
  const [muted, setMuted] = React.useState(() => readConfig(mutePreference) === true)
  React.useEffect(() => {
    setTitle("Flash Cards")
    return () => audio.dispose()
  }, [audio])
  React.useEffect(() => () => audio.stopPhrase(), [audio, instrument])

  function playAnswer(groups) {
    if (muted) return
    // Browser audio availability should never interrupt grading or navigation.
    audio.playPhrase(groups).catch(() => {})
  }

  function toggleMute() {
    const next = !muted
    if (next) audio.stopPhrase()
    setMuted(next)
    writeConfig(mutePreference, next)
  }

  return <main className={`${ui.tool_page} ${styles.flash_card_page}`}>
    <h1 className="visually_hidden">Flash Cards</h1>
    <div className={styles.exercise_controls}>
      <select aria-label="Flash card exercise" value={mode}
        onChange={event => navigate({pathname: `/flash-cards/${event.target.value}`, search: instrument ? `?instrument=${instrument}` : ""})}>
        {Object.entries(exercises).map(([id, item]) => <option key={id} value={id}>{item.exerciseName}</option>)}
      </select>
      <ToolOptions title="Settings">
        <ExerciseOptions currentSettings={settings} updateSettings={setSettings} />
      </ToolOptions>
      <button type="button" className={`${ui.icon_button} ${styles.mute_button}`} aria-label="Mute answer audio"
        aria-pressed={muted} title={muted ? "Unmute answer audio" : "Mute answer audio"} onClick={toggleMute}>
        <ActionIcon name={muted ? "volumeMuted" : "volume"} />
      </button>
      <select aria-label="Flash card instrument" value={instrument}
        onChange={event => setSearchParams(params => {
          const next = new URLSearchParams(params)
          if (event.target.value) next.set("instrument", event.target.value)
          else next.delete("instrument")
          next.delete("answer")
          return next
        }, {replace: true})}>
        <option value="">{noteMath ? "Notes" : "Staff"}</option>
        <option value="guitar">Guitar</option>
        <option value="piano">Piano</option>
      </select>
      {staffView && <select aria-label="Chord answer input" value={answerInput}
        onChange={event => setSearchParams(params => {
          const next = new URLSearchParams(params)
          if (event.target.value) next.set("answer", event.target.value)
          else next.delete("answer")
          return next
        }, {replace: true})}>
        <option value="">Chord name</option>
        <option value="piano">Piano input</option>
        <option value="guitar">Guitar input</option>
      </select>}
    </div>
    <Exercise settings={settings} guitar={guitar} piano={piano} answerInput={answerInput} playAnswer={playAnswer} recordAnswer={recordAnswer} />
  </main>
}
