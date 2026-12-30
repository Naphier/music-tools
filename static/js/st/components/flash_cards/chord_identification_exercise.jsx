
import InstrumentChordAnswer from "st/components/flash_cards/instrument_chord_answer"
import {CardActions, CardHolder} from "st/components/flash_cards/common"

import * as React from "react"
import classNames from "classnames"
import MersenneTwister from "mersennetwister"

import * as types from "prop-types"

import flashCardStyles from "st/components/flash_cards/flash_cards.module.css"
import staffStyles from "st/components/staff.module.css"

import NoteList from "st/note_list"

import {KeySignature, parseNote} from "st/music"
import {ChordGenerator} from "st/chord_generators"

import PianoVisual from "st/components/piano_visual"
import ChordDiagram from "st/components/chord_diagram"
import {guitarChordVoicings, guitarPitches, noteClass} from "st/guitar_chords"
import {GStaff} from "st/components/staves"

export default class ChordIdentificationExercise extends React.PureComponent {
  static exerciseName = "Chord Identification"

  static notes = ["C", "D", "E", "F", "G", "A", "B"]
  static chordTypes = [
    {value: "M", label: "Maj", accessibleName: "Major"},
    {value: "m", label: "Min", accessibleName: "Minor"},
    {value: "dim", label: "Dim", accessibleName: "Diminished"},
  ]

  static propTypes = {
    settings: types.object.isRequired,
    guitar: types.bool,
    piano: types.bool,
    answerInput: types.string,
    playAnswer: types.func.isRequired,
    recordAnswer: types.func.isRequired,
  }

  static defaultSettings() {
    return {
      keySignatures: { "0": true }
    }
  }

  static ExerciseOptions = class extends React.PureComponent {
    static propTypes = {
      updateSettings: types.func.isRequired,
    }

    render() {
      const {currentSettings: settings, updateSettings} = this.props
      const signatures = KeySignature.allKeySignatures()

      return <>
        <section className={flashCardStyles.settings_group}>
          <h4>Key signatures</h4>
          <div className={flashCardStyles.bulk_actions}>
            <button type="button" aria-label="Select all key signatures"
              onClick={() => updateSettings({...settings, keySignatures: Object.fromEntries(signatures.map(({count}) => [count, true]))})}>Select all</button>
            <button type="button" aria-label="Deselect all key signatures"
              onClick={() => updateSettings({...settings, keySignatures: {}})}>Deselect all</button>
          </div>
          <div className={flashCardStyles.settings_grid}>
            {signatures.map(ks => {
              let count = "" + ks.count
              return <label key={ks.name()}>
                <input
                  checked={settings.keySignatures[count] || false}
                  onChange={e =>
                    this.props.updateSettings({
                      ...settings,
                      keySignatures: {
                        ...settings.keySignatures,
                        [count]: !settings.keySignatures[count]
                      }
                    })
                  }
                  type="checkbox" />
                {" "}
                {ks.name()}
              </label>
            })}
          </div>
        </section>
        <section className={flashCardStyles.settings_group}>
          <h4>Inversions</h4>
          <label>
            <input
              checked={settings.inversions || false}
              onChange={e =>
                this.props.updateSettings({
                  ...settings,
                  inversions: !settings.inversions
                })
              }
              type="checkbox" />
            {" "}
            Enabled
          </label>
        </section>
      </>
    }
  }

  constructor(props) {
    super(props)
    this.rand = new MersenneTwister()

    this.state = {
      cardNumber: 1,
    }

  }

  componentDidMount() {
    this.setState(this.generateNext())
  }

  componentDidUpdate(prevProps) {
    if (prevProps.settings != this.props.settings) {
      this.setState(this.generateNext())
    } else if (prevProps.answerInput !== this.props.answerInput) {
      this.setState({partialAnswer: null, cardError: false})
    }
  }

  render() {
    let card = this.state.currentCard
    let errorMessage = card ? null : <p className={flashCardStyles.no_cards_error} role="status">Select at least one key signature in Settings.</p>

    return <div className={classNames(flashCardStyles.chord_identification_exercise, "flash_card_exercise")}>
      {errorMessage}
      <CardHolder>{this.renderCurrentCard()}</CardHolder>
      {card && this.renderAnswerInput()}
    </div>
  }

  renderAnswerInput() {
    const {answerInput, guitar, piano} = this.props
    const skip = () => this.setState(this.generateNext())
    if (answerInput && !guitar && !piano) {
      return <InstrumentChordAnswer key={`${answerInput}-${this.state.cardNumber}`}
        input={answerInput} onSkip={skip} onSubmit={pitches => this.checkVoicing(pitches)} />
    }
    return <CardActions onSkip={skip}>{this.renderCardOptions()}</CardActions>
  }

  checkVoicing(pitches) {
    const card = this.state.currentCard
    const expected = card.chord.getRange(card.octave, card.notes, card.inversion).map(parseNote)
    const targetClasses = new Set(expected.map(pitch => pitch % 12))
    const selectedClasses = new Set(pitches.map(pitch => pitch % 12))
    if (selectedClasses.size !== targetClasses.size || [...selectedClasses].some(pitch => !targetClasses.has(pitch))) {
      this.props.recordAnswer(false)
      return "Check the chord tones."
    }
    if (this.props.settings.inversions && Math.min(...pitches) % 12 !== Math.min(...expected) % 12) {
      this.props.recordAnswer(false)
      return "Match the lowest note on the staff."
    }
    this.props.recordAnswer(true)
    this.props.playAnswer([expected])
    this.setState(this.generateNext())
    return null
  }

  generateNext() {
    let sigs = KeySignature.allKeySignatures().filter(ks =>
      this.props.settings.keySignatures["" + ks.count]
    )

    let notes = 3
    if (!sigs.length) {
      return {
        currentCard: null
      }
    }

    const keySignature = sigs[this.rand.int() % sigs.length]
    if (!this.generators) {
      this.generators = {}
    }

    let generatorKey = `${keySignature.count}-${notes}`
    if (!this.generators[generatorKey]) {
      this.generators[generatorKey] = new ChordGenerator(keySignature, { notes })
    }

    let chord = this.generators[generatorKey].nextChord()

    let inversion = this.props.settings.inversions ? this.rand.int() % 3 : 0

    return {
      cardNumber: this.state.cardNumber + 1,
      cardError: false,
      cardMistakes: null,
      partialAnswer: null,

      currentCard: {
        notes,
        octave: 5,
        keySignature,
        chord,
        inversion
      }
    }
  }

  guitarVoicing(notes) {
    if (!this.props.guitar) return
    return guitarChordVoicings(notes.map(note => note.replace(/\d+$/, "")), 1)[0]
  }

  renderCurrentCard() {
    let card = this.state.currentCard

    if (!card) {
      return
    }

    const notes = card.chord.getRange(card.octave, card.notes, card.inversion)
    const prompt = this.renderPrompt(card, notes)

    return <div key={this.state.cardNumber} className={flashCardStyles.card_row}>
      <div className={classNames(flashCardStyles.flash_card, {
        [staffStyles.errorshake]: this.state.cardError,
      })}>
        {prompt}
      </div>
    </div>
  }

  renderPrompt(card, notes) {
    if (this.props.piano) {
      const pitches = notes.map(parseNote)
      const startOctave = Math.floor(Math.min(...pitches) / 12) - 1
      return <PianoVisual className={flashCardStyles.chord_piano}
        startOctave={startOctave} selected={pitches} labels="pitch" />
    }
    const voicing = this.guitarVoicing(notes)
    if (voicing) return <ChordDiagram frets={voicing.frets} fingers={voicing.fingers} quiz />

    // Preserve the key's written spelling, for example C-flat in G-flat major.
    const spelledNotes = new Map(card.keySignature.defaultScale().getRange(card.octave - 1, 21)
      .map(note => [parseNote(note), note]))
    const writtenNotes = notes.map(note => spelledNotes.get(parseNote(note)) ?? note)
    return <GStaff
      heldNotes={{}}
      notes={new NoteList([writtenNotes])}
      keySignature={card.keySignature}
      noteWidth={100}
      noteShaking={false}
      keySignatureSpacing={14}
      scale={0.7}
    />
  }

  renderCardOptions() {
    if (!this.state.currentCard) {
      return
    }

    let levels = [
      this.constructor.notes,
      [
        ...this.constructor.chordTypes,
        {value: "b", label: <span style={{ transform: "scale(1.5, 1.5)", display: "inline-block"}}>♭</span>},
        {value: "#", label: <span style={{ transform: "scale(1.5, 1.5)", display: "inline-block"}}>♯</span>},
      ],
      this.constructor.chordTypes,
    ]

    let partialAnswer = this.state.partialAnswer || []

    let isCompleteAnswer = v => this.constructor.chordTypes.some(({value}) => v.endsWith(value))

    let options = levels[partialAnswer.length].map(value => {
      let displayLabel = typeof value == "string" ? value : value.label
      let pushValue = typeof value == "string" ? value : value.value

      let newAnswer = [...partialAnswer, pushValue]
      let newAnswerStr = newAnswer.join("")

      return <button
        key={`${partialAnswer.length}-${pushValue}`}
        type="button"
        aria-label={value.accessibleName}
        disabled={this.state.cardMistakes && this.state.cardMistakes[newAnswerStr]}
        onClick={e => {
          if (isCompleteAnswer(newAnswerStr)) {
            this.checkAnswer(newAnswerStr)
          } else {
            this.setState({ partialAnswer: newAnswer })
          }
        }}
      >{displayLabel}</button>
    })

    if (partialAnswer.length) {
      options.push(
        <button
          key={`${partialAnswer.length} back`}
          type="button"
          className="outline"
          onClick={e => {
            let newAnswer = [...partialAnswer]
            newAnswer.pop()
            this.setState({
              partialAnswer: newAnswer
            })
          }}
        >Back</button>
      )
    }

    return <div className={flashCardStyles.card_options} ref="cardOptions">
      {options}
    </div>
  }

  checkAnswer(answer) {
    if (!this.state.currentCard) {
      return
    }

    let card = this.state.currentCard

    const shape = card.chord.chordShapeName()
    const [, root, quality] = answer.match(/^([A-G][#b]?)(M|m|dim)$/) || []
    const correctRoot = root && noteClass(root) === noteClass(card.chord.root)

    const correct = Boolean(correctRoot && quality === shape)
    this.props.recordAnswer(correct)
    if (correct) {
      const notes = card.chord.getRange(card.octave, card.notes, card.inversion)
      const voicing = this.guitarVoicing(notes)
      const pitches = voicing
        ? guitarPitches(voicing.frets)
        : notes.map(parseNote)
      this.props.playAnswer([pitches])
      this.setState(this.generateNext())
    } else {
      let mistakes = this.state.cardMistakes || {}
      mistakes[answer] = true

      this.setState({
        cardMistakes: mistakes,
        cardError: true,
        partialAnswer: null,
      })

      let cardNumber = this.state.cardNumber

      window.setTimeout(() => {
        if (this.state.cardNumber == cardNumber) {
          this.setState({ cardError: false })
        }
      }, 600)
    }

  }
}
