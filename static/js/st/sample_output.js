
import {noteName, parseNote} from "st/music"

import Soundfont from "soundfont-player"

import {BaseOutputChannel, MidiInput} from "st/midi"

export class SampleOutput extends BaseOutputChannel {
  static getInstance() {
    if (!this.instance) {
      this.instance = new SampleOutput()
    }
    return this.instance
  }

  constructor(instrumentName="acoustic_grand_piano") {
    super()
    this.instrumentName = instrumentName
    this.volume = 1
    this.currentlyPlaying = new Map()
    this.pendingNotes = new Map()
  }

  setVolume(volume) {
    this.volume = volume
    if (this.volumeGain) {
      const {currentTime} = this.volumeGain.context
      this.volumeGain.gain.setTargetAtTime(volume, currentTime, 0.01)
    }
  }

  ready() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext
      const context = SampleOutput.context ||= new Audio()
      const resumed = context.state === "running" ? Promise.resolve() : context.resume()
      if (!this.promise) {
        if (!this.volumeGain) {
          this.volumeGain = context.createGain()
          this.volumeGain.gain.value = this.volume
          this.volumeGain.connect(context.destination)
        }
        this.promise = Soundfont.instrument(context, `/static/soundfonts/MusyngKite/${this.instrumentName}-mp3.js`, {
          destination: this.volumeGain,
        })
          .then(instrument => { this.instrument = instrument })
          .catch(error => {
            this.promise = undefined
            throw error
          })
      }
      return Promise.all([resumed, this.promise])
    } catch (error) {
      return Promise.reject(error)
    }
  }

  async testNote() {
    await this.ready()
    super.testNote()
  }

  async playNoteList(list, delay) {
    try {
      await this.ready()
    } catch {
      return
    }
    return super.playNoteList(list, delay)
  }

  sendMessage(message) {
    if (!this.midiInput) {
      this.midiInput = new MidiInput({
        noteOn: (note, v) => this.noteOn(parseNote(note), v),
        noteOff: (note) => this.noteOff(parseNote(note))
      })
    }

    this.midiInput.onMidiMessage({ data: message })
  }

  noteOn(pitch, velocity) {
    this.noteOff(pitch)
    if (!velocity) return

    const play = () => {
      const node = this.instrument.play(noteName(pitch - 12), 0, {gain: velocity / 127})
      if (node) this.currentlyPlaying.set(pitch, node)
    }
    if (this.instrument && SampleOutput.context?.state === "running") {
      play()
      return
    }

    // A key released while the soundfont is loading must never sound late.
    const pending = {}
    this.pendingNotes.set(pitch, pending)
    this.ready().then(() => {
      if (this.pendingNotes.get(pitch) === pending) play()
    }).catch(() => {}).finally(() => {
      if (this.pendingNotes.get(pitch) === pending) this.pendingNotes.delete(pitch)
    })
  }

  noteOff(pitch) {
    this.pendingNotes.delete(pitch)
    const node = this.currentlyPlaying.get(pitch)
    if (node) {
      this.currentlyPlaying.delete(pitch)
      node.stop()
    }
  }

  getMetronome() {
    if (!this.metronome) {
      this.metronome = new SampleOutputMetronome()
    }
    return this.metronome
  }
}

export class SampleOutputMetronome extends SampleOutput {
  constructor() {
    super("woodblock")
  }

  tick() {
    this.noteOn(parseNote("G5"), 100)
  }

  tock() {
    this.noteOn(parseNote("C5"), 70)
  }
}
