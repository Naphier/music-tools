import * as React from "react"
import styles from "./midi_instrument_picker.module.css"

import MidiSelector from "st/components/midi_selector"
import Slider from "st/components/slider"
import Select from "st/components/select"

import {MidiChannel} from "st/midi"

import * as types from "prop-types"

export default class MidiInstrumentPicker extends React.PureComponent {
  static propTypes = {
    midi: types.object.isRequired,
    channel: types.object,
    onChange: types.func.isRequired,
  }

  constructor(props) {
    super(props)
    this.state = {
      outputIdx: null,
      outChannel: 0,
      outInstrument: 0,
    }

    let c = this.props.channel
    if (c) {
      this.state.outChannel = c.channel
      this.state.outInstrument = c.lastProgramNumber
      this.midiOutputs().map((output, idx) => {
        if (output == c.output) {
          this.state.outputIdx = idx
        }
      })
    }
  }

  updateSelection(changes) {
    this.setState(changes, () => {
      const {outputIdx, outChannel, outInstrument} = this.state
      const output = this.midiOutputs()[outputIdx]
      if (output) {
        const channel = new MidiChannel(output, outChannel)
        channel.setInstrument(outInstrument)
        this.props.onChange(channel)
      } else if (changes.outputIdx === null) {
        this.props.onChange(null)
      }
    })
  }

  render() {
    return <div className={styles.midi_instrument_picker_component}>
      <div className={styles.midi_options}>
        <label>
          <span>Channel</span>
          <Slider
            min={1}
            max={16}
            onChange={(value) => {
              this.updateSelection({outChannel: value - 1})
            }}
            value={this.state.outChannel + 1} />
          <span>{this.state.outChannel + 1}</span>
        </label>
        <label>
          <span>Instrument</span>
          <Select
            className={styles.select_component}
            value={this.state.outInstrument}
            onChange={v => this.updateSelection({outInstrument: Number(v)})}
            options={[
              { name: "Piano", value: 0 },
              { name: "Celesta", value: 8 },
              { name: "Organ", value: 16 },
              { name: "Guitar", value: 24 },
              { name: "Acoustic Bass", value: 32 },
              { name: "Violin", value: 40 },
              { name: "String Ensamble", value: 48 },
              { name: "Trumpet", value: 56 },
              { name: "Sax", value: 64 },
              { name: "Piccolo", value: 72 },
              { name: "Square Synth", value: 80 },
              { name: "Pad", value: 88 },
              { name: "Brightness", value: 100 },
            ]}/>
        </label>
      </div>

      <MidiSelector
        selectedIdx={this.state.outputIdx}
        onChange={idx => this.updateSelection({outputIdx: idx})}
        midiOptions={this.midiOutputs()} />

      <div className={styles.midi_instrument_test_buttons}>
        <button
          type="button"
          onClick={() => this.props.channel?.testNote()}
          disabled={!this.props.channel}>Play test note</button>
      </div>
    </div>
  }

  midiOutputs() {
    if (!this.props.midi) return []
    return [...this.props.midi.outputs.values()]
  }

}
