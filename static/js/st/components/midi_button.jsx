
import * as React from "react"

import {ActionIcon} from "./control_icons"
import styles from "./midi_button.module.css"

export default function MidiButton(props) {
  if (props.compact) {
    const label = props.midiInput ? `MIDI device: ${props.midiInput.name || "Connected"}` : "MIDI device setup"
    return <button type="button" onClick={props.pickMidi} className={styles.compact} aria-label={label} title={label}>
      <ActionIcon name="plug" size={18} />
    </button>
  }

  return <button type="button"
    onClick={(e) => {
      e.preventDefault()
      props.pickMidi()
    }}
    className={styles.midi_button}>
      <div>
        <span className={styles.midi_label}>MIDI</span>
        <span className={styles.current_input_name}>
          {props.midiInput ? props.midiInput.name : "Select device"}
        </span>
      </div>
  </button>
}


