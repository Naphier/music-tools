import * as React from "react"
import classNames from "classnames"

import MersenneTwister from "mersennetwister"

import NoteList from "st/note_list"
import {SongNote, SongNoteList} from "st/song_note_list"
import Slider from "st/components/slider"
import Select from "st/components/select"

import {MajorScale, noteName, parseNote, OCTAVE_SIZE} from "st/music"
import {MiddleCOctaveContext, keyboardOctaveOffset} from "st/keyboard_labels"

import {parseMidiMessage} from "st/midi"

import {RandomNotes} from "st/generators"
import {STAVES} from "st/data"

import Keyboard from "st/components/keyboard"

import {setTitle} from "st/globals"

import pageContainerStyles from "../page_container.module.css"
import parentStyles from "../pages/ear_training_page.module.css"
import styles from "./melody_playback_exercise.module.css"
import sharedStyles from "st/components/shared.module.css"

export default class MelodyPlaybackExercise extends React.Component {
  static contextType = MiddleCOctaveContext
  static exerciseName = "Melody Playback"
  static exerciseId = "melody_playback"

  static ROOTS = [
    "C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"
  ]

  constructor(props) {
    super(props)
    this.setNotesPerMelody = value => this.setState({ notesPerMelody: value })

    this.state = {
      noteHistory: new NoteList([]),
      touchedNotes: {},
      keyboardHeldNotes: {},
      notesPerMelody: 3,
      notesPerColumn: 1,
      continuousMelody: false,
      melodyDirection: "any",

      melodyRange: ["C4", "C6"],
      melodyScaleRoot: "random",

      rand: new MersenneTwister(),
      successes: 0,
    }

    this.attemptColumns = 0
    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
  }

  componentDidMount() {
    setTitle("Play Back Melodies Ear Training Exercise")
  }

  componentWillUnmount() {
    this.disposed = true
    this.playback?.stop()
    clearTimeout(this.nextMelodyTimer)
  }

  onMidiMessage(message) {
    let parsed = parseMidiMessage(message)

    if (!parsed) { return }

    let [e, note] = parsed

    if (e == "dataEntry") {
      if (!this.state.playing) {
        // use the pitch wheel to trigger new melody or replay
        if (this.state.currentNotes) {
          this.playMelody()
        } else {
          this.pushMelody()
        }
      }
    }

    if (e == "noteOn") {
      this.pressNote(note)
    }

    if (e == "noteOff") {
      this.releaseNote(note)
    }
  }


  // see if the pressed notes buffer matches the melody
  checkForMatch() {
    if (this.state.locked || !this.state.currentNotes || !this.state.noteHistory) {
      return
    }

    this.attemptColumns += 1
    if (this.state.noteHistory.length < this.state.currentNotes.length) {
      return
    }

    while (this.state.noteHistory.length > this.state.currentNotes.length) {
      this.state.noteHistory.shift()
    }

    const columnsMatch = this.state.currentNotes.every((column, index) =>
      column.map(parseNote).sort().join() === this.state.noteHistory[index].map(parseNote).sort().join())
    if (columnsMatch) {
      this.attemptColumns = 0
      this.props.recordAnswer(true)
      this.setState({
        noteHistory: new NoteList([]),
        locked: true,
        successes: this.state.successes + 1,
        statusMessage: "You got it"
      })

      this.nextMelodyTimer = setTimeout(() => {
        this.setState({locked: false}, () => this.pushMelody())
      }, 1000)
    } else if (this.attemptColumns >= this.state.currentNotes.length) {
      this.attemptColumns = 0
      this.props.recordAnswer(false)
      this.setState({statusMessage: "Try again, or replay the melody."})
    }
  }

  async playMelody(notes=this.state.currentNotes) {
    if (!notes?.length || this.state.playing) return
    this.attemptColumns = 0
    this.pressedNotes = {}
    this.setState({currentNotes: notes, playing: true, canAnswer: false, statusMessage: "Listening…",
      noteHistory: new NoteList([]), keyboardHeldNotes: {}})
    try {
      await this.props.midiOutput.ready?.()
      if (this.disposed) return
      const song = new SongNoteList()
      notes.forEach((column, beat) => column.forEach(note => song.push(new SongNote(note, beat, 1))))
      this.playback = song.play(this.props.midiOutput, {bpm: 120})
      await this.playback.getPromise()
      this.playback = null
      if (!this.disposed) this.setState({playing: false, canAnswer: true, statusMessage: "Play the notes you heard."})
    } catch {
      if (!this.disposed) this.setState({playing: false, statusMessage: "Could not play audio. Check your sound output and try again."})
    }
  }

  pushMelody() {
    if (this.state.playing || this.state.locked) return
    let scaleRoot = null

    if (this.state.melodyScaleRoot == "random") {
      scaleRoot = MelodyPlaybackExercise.ROOTS[this.state.rand.int() % MelodyPlaybackExercise.ROOTS.length]
    } else {
      scaleRoot = this.state.melodyScaleRoot
    }

    let notes = new MajorScale(scaleRoot).getLooseRange(...this.state.melodyRange)

    let generator
    if (this.state.continuousMelody && this.state.currentNotes) {
      // reuse the same generator so the melody is smooth
      generator = this.state.currentNotes.generator
      generator.notes = notes // replace notes with the new set generated
      generator.notesPerColumn = this.state.notesPerColumn
    } else {
      generator = new RandomNotes(notes, {
        smoothness: 6,
        notes: this.state.notesPerColumn,
        hands: 1,
      })
    }

    // create a test melody
    let list = new NoteList([], { generator })
    list.fillBuffer(this.state.notesPerMelody)

    if (this.state.melodyDirection == "asc") {
      console.warn("sorted asc")
      list.sort((rowA, rowB) => parseNote(rowA[0]) - parseNote(rowB[0]))
    }

    if (this.state.melodyDirection == "desc") {
      console.warn("sorted desc")
      list.sort((rowA, rowB) => parseNote(rowB[0]) - parseNote(rowA[0]))
    }

    this.playMelody(list)
  }

  render() {
    let locked = this.state.playing || this.state.locked || false

    let ranges = [
      {
        name: "singing",
        range: ["C4", "C6"]
      },
      ...STAVES.filter(s => s.mode == "notes")
    ]


    let page = <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
      <p className={styles.instructions}>Start a new melody, then play it back on the piano below or on your connected MIDI keyboard.</p>
      <div className={styles.stat_controls}>
        <button type="button" disabled={locked} onClick={() => this.pushMelody()}>New melody</button>
        <button type="button" disabled={locked || !this.state.currentNotes} onClick={() => this.playMelody()}>Repeat melody</button>

        <div className={styles.stats_row}>
          <div className={sharedStyles.stat_container}>
            <div className={sharedStyles.value}>{this.state.successes}</div>
            <div className={sharedStyles.label}>Melodies</div>
          </div>
        </div>
      </div>
      <p role="status" className={styles.status}>{this.state.statusMessage || "Press New melody to begin."}</p>
      {this.renderKeyboard()}
      {this.state.canAnswer && <details className={styles.hint}>
        <summary>First note hint</summary>
        {this.state.currentNotes[0].map(note => noteName(parseNote(note) + keyboardOctaveOffset(this.context) * OCTAVE_SIZE)).join(" · ")}
      </details>}

      <details className={styles.exercise_options}>
      <summary>Exercise settings</summary>
      <fieldset>
        <legend>Notes per melody</legend>
        <div className={parentStyles.slider_group}>
          <Slider
            min={2}
            max={8}
            onChange={this.setNotesPerMelody}
            value={this.state.notesPerMelody} />
          <code>{this.state.notesPerMelody}</code>
        </div>

        <span className={styles.spacer}></span>

        <label>
          <input
            type="checkbox"
            checked={this.state.continuousMelody}
            onChange={e => {
              this.setState({continuousMelody: e.target.checked})
            }} />

          <span className="label">Continuous melody</span>
        </label>
      </fieldset>

      <fieldset>
        <legend>Notes per column</legend>
        <div className={parentStyles.slider_group}>
          <Slider
            min={1}
            max={4}
            onChange={(value) => {
              this.setState({ notesPerColumn: value })
            }}
            value={this.state.notesPerColumn} />
          <code>{this.state.notesPerColumn}</code>
        </div>
      </fieldset>

      <fieldset className={parentStyles.range_picker}>
        <legend>Range</legend>
        {ranges.map(r => {
          return <button
            className={classNames({
              [parentStyles.active]: r.range.join(",") == this.state.melodyRange.join(",")
            })}
            onClick={e => {
              e.preventDefault();
              this.setState({melodyRange: r.range, currentNotes: null, canAnswer: false, statusMessage: null})
            }}
            disabled={locked}
            aria-pressed={r.range.join(",") === this.state.melodyRange.join(",")}
            key={r.name}>{r.name}</button>
        })}
      </fieldset>

      <fieldset>
        <legend>Direction</legend>
        <Select
          value={this.state.melodyDirection}
          onChange={(val) => {
            this.setState({
              melodyDirection: val
            })
          }}
          options={[
            {name: "Any", value: "any"},
            {name: "Ascending", value: "asc"},
            {name: "Descending", value: "desc"},
          ]}
      />

      </fieldset>

      <fieldset>
        <legend>Scale</legend>
        {this.renderScalePicker()}
      </fieldset>
      </details>
    </div>

    return <div className={styles.melody_playback_exercise}>
      <div className={parentStyles.exercise_header}>
        {this.props.toggleSidebarButton}
        <h1 className="visually_hidden">Melody Playback</h1>
      </div>
      {page}
    </div>
  }

  renderScalePicker() {
    return <label>
      <Select
        value={this.state.melodyScaleRoot}
        onChange={(val) => this.setState({ melodyScaleRoot: val})}
        options={[
          { name: "Random", value: "random"},
          ...MelodyPlaybackExercise.ROOTS.map((r) => ({ name: `${r} major`, value: r }))
        ]}/>
    </label>
  }

  pressNote(note) {
    if (!this.state.canAnswer || this.state.playing || this.state.locked) return
    this.setState({
      keyboardHeldNotes: {
        ...this.state.keyboardHeldNotes,
        [note]: true
      }
    })

    this.pressedNotes = this.pressedNotes || {}

    let newColumn = Object.keys(this.pressedNotes).length === 0

    if (newColumn) {
      this.state.noteHistory.push([note])
    } else {
      this.state.noteHistory[this.state.noteHistory.length - 1].push(note)
    }

    this.pressedNotes[note] = this.pressedNotes[note] || 0
    this.pressedNotes[note] += 1
  }

  releaseNote(note) {
      if (!this.pressedNotes) { return }
      if (!this.pressedNotes[note]) { return }
      this.pressedNotes[note] -= 1

      if (this.pressedNotes[note] < 1) {
        delete this.pressedNotes[note]
      }

      if (Object.keys(this.pressedNotes).length == 0) {
        this.checkForMatch()
      }

    this.setState({
      keyboardHeldNotes: {
        ...this.state.keyboardHeldNotes,
        [note]: false
      }
    })
  }

  renderKeyboard() {
    return <Keyboard
      lower={this.state.melodyRange[0]}
      upper={this.state.melodyRange[1]}
      heldNotes={this.state.keyboardHeldNotes}
      midiOutput={this.props.midiOutput}
      className={styles.keyboard}
      ariaLabel="Melody answer keyboard"
      announceRange
      keyButtons
      inputDisabled={this.state.playing}
      onKeyDown={this.pressNote}
      onKeyUp={this.releaseNote} />
  }
}
