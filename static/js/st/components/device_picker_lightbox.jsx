import * as React from "react"
import classNames from "classnames"
import * as types from "prop-types"
import {Link} from "react-router-dom"

import Lightbox from "st/components/lightbox"
import MidiSelector from "st/components/midi_selector"
import MidiInstrumentPicker from "st/components/midi_instrument_picker"
import PianoVolume from "st/components/piano_volume"
import {ActionIcon} from "st/components/control_icons"
import Select from "st/components/select"
import {MidiChannel} from "st/midi"
import {MIDDLE_C_OPTIONS} from "st/keyboard_labels"
import styles from "./device_picker_lightbox.module.css"

export default class DevicePickerLightbox extends Lightbox {
  static className = styles.device_picker_lightbox

  static propTypes = {
    midi: types.object,
  }

  midiInputs() {
    if (!this.props.midi) return []
    return [...this.props.midi.inputs.values()]
  }

  renderOutputPicker() {
    const {midi, selectedOutputDeviceType, selectedOutputChannel} = this.props
    let outputDetails

    if (selectedOutputDeviceType === "midi" && midi) {
      outputDetails = <MidiInstrumentPicker
        midi={midi}
        channel={selectedOutputChannel instanceof MidiChannel ? selectedOutputChannel : null}
        onChange={this.props.onMidiOutputChange}
      />
    }

    let devices = [
      {value: "internal", name: "Internal piano"},
      {value: "none", name: "None"},
    ]

    if (midi || selectedOutputDeviceType === "midi") {
      devices.push({value: "midi", name: "MIDI Device"})
    }

    return <section>
      <h4>Select Output Device</h4>
      <p>Used for the on-screen keyboard, ear training, and play-along mode.</p>
      <div className={classNames(styles.input_row, styles.device_type_picker)}>
        <label className={styles.label} htmlFor="device-output-type">Output type</label>
        {" "}
        <Select
          id="device-output-type"
          value={selectedOutputDeviceType}
          onChange={this.props.onOutputTypeChange}
          options={devices}
        />
      </div>

      {selectedOutputDeviceType === "internal" && <PianoVolume value={this.props.pianoVolume}
        onChange={this.props.onPianoVolumeChange} />}
      {selectedOutputDeviceType === "midi" && !midi && <p>MIDI output is unavailable in this browser.</p>}
      {outputDetails}
    </section>
  }

  renderContent() {
    let midiSetup

    if (this.props.midi) {
      midiSetup = <div>
        <h4>Select MIDI input device</h4>
        <p>An input device will allow you to play notes and chords on your
        keyboard into this website.</p>

        <MidiSelector
          selectedIdx={this.props.selectedInputIdx ?? null}
          onChange={this.props.onInputChange}
          midiOptions={this.midiInputs()} />
        <div className={styles.input_row}>
          <label>
            <input
              onChange={e => this.props.onForwardMidiChange(e.target.checked)}
              type="checkbox" checked={this.props.forwardMidi}
            />
            {" "}
            <span className={styles.label}>Forward MIDI input to output</span>
          </label>
        </div>
      </div>
    } else {
      midiSetup = <div>
        <h4>Select MIDI input device</h4>
        <p><strong>MIDI support unavailable.</strong> You can still use the on-screen keyboard and internal piano.</p>
      </div>

    }

    return <div>
      <div className={styles.heading}>
        <h2 id="device-setup-heading">Device Setup</h2>
        <button type="button" onClick={() => this.close()} aria-label="Close device setup" title="Close device setup">
          <ActionIcon name="close" size={18} />
        </button>
      </div>

      {midiSetup}
      {this.renderOutputPicker()}

      <div className={styles.input_row}>
        <label className={styles.label} htmlFor="keyboard-labels">Keyboard labels</label>
        {" "}
        <Select id="keyboard-labels" value={this.props.middleCOctave}
          onChange={this.props.onMiddleCOctaveChange} options={MIDDLE_C_OPTIONS} />
      </div>

      {this.props.midi ?
        <p className={styles.monitor_link}>
          Not seeing anything from your device?
          {" "}
          <Link to="/midi-monitor" onClick={() => this.close()}>Open the MIDI monitor</Link>
        </p> : null}
    </div>
  }

}
