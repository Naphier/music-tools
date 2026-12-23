import * as React from "react"
import {CardActions, CardHolder} from "st/components/flash_cards/common"
import GuitarFretboard from "st/components/guitar_fretboard"
import {STRING_NAMES} from "st/guitar_chords"
import {FRET_RANGES, GUITAR_ANSWERS, guitarFlashCards, nextGuitarCard} from "st/guitar_flash_cards"
import styles from "./flash_cards.module.css"

export default function GuitarExercise({settings}) {
  const deck = React.useMemo(() => guitarFlashCards(settings), [settings])
  const [card, setCard] = React.useState(() => nextGuitarCard(deck))
  const [mistakes, setMistakes] = React.useState([])

  React.useEffect(() => {
    if (deck.some(question => question.string === card.string && question.fret === card.fret)) return
    setCard(previous => nextGuitarCard(deck, previous))
    setMistakes([])
  }, [deck, card])

  function advance() {
    setCard(previous => nextGuitarCard(deck, previous))
    setMistakes([])
  }

  const position = `${STRING_NAMES[card.string]} string · fret ${card.fret}`
  const answers = settings.naturalsOnly ? GUITAR_ANSWERS.filter(answer => answer.natural) : GUITAR_ANSWERS
  return <div>
    <div className="visually_hidden" role="status">{mistakes.length ? "Try again. " : ""}{position}</div>
    <CardHolder>
      <div key={`${card.string}:${card.fret}`} className={styles.card_row}>
        <div className={`${styles.flash_card} ${styles.guitar_card}`}>
          <p className={styles.guitar_prompt} aria-hidden="true">{position}</p>
          <GuitarFretboard prompt={card} quiet />
        </div>
      </div>
    </CardHolder>
    <CardActions onSkip={advance}>
      <div className={styles.card_options} role="group" aria-label="Note answers">
        {answers.map(({pitch, label}) => {
          const wrong = mistakes.includes(pitch)
          return <button key={pitch} type="button" aria-disabled={wrong || undefined}
            className={wrong ? styles.guitar_wrong : undefined}
            onClick={() => {
              if (wrong) return
              if (pitch === card.pitch) advance()
              else setMistakes([...mistakes, pitch])
            }}>
            {label}
          </button>
        })}
      </div>
    </CardActions>
  </div>
}

GuitarExercise.exerciseName = "Guitar"
GuitarExercise.defaultSettings = () => ({range: "all", naturalsOnly: false})
GuitarExercise.ExerciseOptions = function GuitarOptions({currentSettings, updateSettings}) {
  return <>
    <label>Fret range
      <select value={currentSettings.range}
        onChange={event => updateSettings({...currentSettings, range: event.target.value})}>
        {Object.entries(FRET_RANGES).map(([value, range]) => <option key={value} value={value}>{range.label}</option>)}
      </select>
    </label>
    <label>
      <input type="checkbox" checked={currentSettings.naturalsOnly}
        onChange={event => updateSettings({...currentSettings, naturalsOnly: event.target.checked})} />
      Natural notes only
    </label>
  </>
}
