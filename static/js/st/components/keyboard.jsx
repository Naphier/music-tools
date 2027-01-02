
import * as React from "react"
import classNames from "classnames"

import {parseNote, noteName, LETTER_OFFSETS, OCTAVE_SIZE} from "st/music"
import {MiddleCOctaveContext, keyboardOctaveOffset} from "st/keyboard_labels"
import {keyCodeToChar, noteForKey} from "st/keyboard_input"
import * as types from "prop-types"

import styles from "./keyboard.module.css"

const BLACK_KEY_RATIO = 0.8

export default class Keyboard extends React.PureComponent {
  static contextType = MiddleCOctaveContext

  static propTypes = {
    lower: types.oneOfType([types.string, types.number]),
    upper: types.oneOfType([types.string, types.number]),
    heldNotes: types.object,
    className: types.string,
    ariaLabel: types.string,
    keyButtons: types.bool,
    inputDisabled: types.bool,
    announceRange: types.bool,
    typingRoot: types.string,
  }

  defaultLower = "C5"
  defaultUpper = "B6"

  constructor(props) {
    super(props);
    this.state = {activeNotes: {}}
    this.inputs = new Map()
  }

  isBlack(pitch) {
    return LETTER_OFFSETS[pitch % 12] === undefined;
  }

  isC(pitch) {
    return LETTER_OFFSETS[pitch % 12] === 0;
  }

  componentDidMount() {
    this.downListener = event => {
      if (this.props.inputDisabled || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
        event.target.closest?.("input, button, textarea, select, [contenteditable], dialog") ||
        document.querySelector("dialog[open]")) return

      const key = keyCodeToChar(event.keyCode)
      const note = noteForKey(this.props.typingRoot || "C5", key)
      if (!note) return
      if (this.props.typingRoot) {
        const [lower, upper] = this.pitchRange()
        const pitch = parseNote(note)
        if (pitch < lower || pitch > upper) return
      }
      this.pressInput(key, note)
    }

    this.upListener = event => this.releaseInput(keyCodeToChar(event.keyCode))
    window.addEventListener("keydown", this.downListener)
    window.addEventListener("keyup", this.upListener)
    window.addEventListener("blur", this.releaseAll)
  }

  componentWillUnmount() {
    window.removeEventListener("keydown", this.downListener)
    window.removeEventListener("keyup", this.upListener)
    window.removeEventListener("blur", this.releaseAll)
    for (const note of new Set(this.inputs.values())) {
      this.props.midiOutput?.noteOff(parseNote(note), 100)
    }
  }

  pressInput(id, note) {
    if (this.inputs.has(id)) return
    const alreadyHeld = [...this.inputs.values()].includes(note)
    this.inputs.set(id, note)
    if (alreadyHeld) return
    this.setState(state => ({activeNotes: {...state.activeNotes, [note]: true}}))
    this.triggerNoteDown(note)
  }

  releaseInput(id) {
    const note = this.inputs.get(id)
    if (!note) return
    this.inputs.delete(id)
    if ([...this.inputs.values()].includes(note)) return
    this.setState(state => {
      const activeNotes = {...state.activeNotes}
      delete activeNotes[note]
      return {activeNotes}
    })
    this.triggerNoteUp(note)
  }

  releaseAll = () => {
    for (const id of this.inputs.keys()) this.releaseInput(id)
  }

  triggerNoteDown(note) {
    if (this.props.onKeyDown) {
      this.props.onKeyDown(note);
    }

    if (this.props.midiOutput) {
      this.props.midiOutput.noteOn(parseNote(note), 100)
    }
  }

  triggerNoteUp(note) {
    if (this.props.onKeyUp) {
      this.props.onKeyUp(note);
    }

    if (this.props.midiOutput) {
      this.props.midiOutput.noteOff(parseNote(note), 100)
    }
  }

  onPointerDown = event => {
    if (this.props.inputDisabled || event.button !== 0) return
    event.preventDefault()
    const key = event.currentTarget
    key.setPointerCapture(event.pointerId)
    this.pressInput(event.pointerId, key.dataset.note)
  }

  onPointerEnd = event => this.releaseInput(event.pointerId)

  pitchRange() {
    return [this.props.lower ?? this.defaultLower, this.props.upper ?? this.defaultUpper]
      .map(note => typeof note === "string" ? parseNote(note) : note)
  }

  render() {
    let keys = [];
    const Key = this.props.keyButtons ? "button" : "div"
    const [lower, upper] = this.pitchRange()
    const labelForPitch = pitch => noteName(pitch + keyboardOctaveOffset(this.context) * OCTAVE_SIZE)
    const ariaLabel = this.props.announceRange && this.props.ariaLabel
      ? `${this.props.ariaLabel}, ${labelForPitch(lower)} to ${labelForPitch(upper)}` : this.props.ariaLabel

    if (lower >= upper) {
      throw "lower must be less than upper for keyboard";
    }

    // Reserve half a black key at each end that starts or ends on an accidental.
    let position = this.isBlack(lower) ? BLACK_KEY_RATIO / 2 : 0
    for (let pitch = lower; pitch <= upper; pitch++) {
      let black = this.isBlack(pitch);
      let name = noteName(pitch);


      let classes = classNames(styles.key, {
        [styles.labeled]: this.isC(pitch),
        [styles.white]: !black,
        [styles.black]: black,
        [styles.held]: this.props.heldNotes && this.props.heldNotes[name],
        [styles.active]: this.state.activeNotes[name]
      })

      const label = labelForPitch(pitch)
      keys.push(<Key key={pitch}
        type={this.props.keyButtons ? "button" : undefined}
        disabled={this.props.keyButtons ? this.props.inputDisabled : undefined}
        aria-label={this.props.keyButtons ? label : undefined}
        onClick={this.props.keyButtons ? event => {
          // Pointer input already submits on press; native keyboard and assistive clicks have no click count.
          if (event.detail === 0) {
            this.triggerNoteDown(name)
            this.triggerNoteUp(name)
          }
        } : undefined}
        style={{"--key-position": black ? position - BLACK_KEY_RATIO / 2 : position}}
        onPointerDown={this.onPointerDown}
        onPointerUp={this.onPointerEnd}
        onPointerCancel={this.onPointerEnd}
        onLostPointerCapture={this.onPointerEnd}
        data-note={name}
        data-key-label={label}
        className={classes} />)
      if (!black) position += 1
    }

    const widthUnits = position + (this.isBlack(upper) ? BLACK_KEY_RATIO / 2 : 0)
    return <div className={classNames(styles.keyboard, "keyboard", this.props.className)}
      onContextMenu={event => event.preventDefault()}
      aria-label={ariaLabel}
      role={ariaLabel ? "group" : undefined}
      tabIndex={ariaLabel && !this.props.keyButtons ? 0 : undefined}
      style={{"--keyboard-units": widthUnits, "--black-key-ratio": BLACK_KEY_RATIO}}>{keys}</div>
  }

}
