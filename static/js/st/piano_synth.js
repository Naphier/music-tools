// Voices are generated locally. Harmonic amplitudes feed Web Audio's periodic wave.
const voices = {
  piano: {name: "Grand Piano", harmonics: [1, .57, .32, .26, .14, .08], attack: .004, decay: .45, sustain: .12, release: .07},
  electric: {name: "Electric Piano", harmonics: [1, .48, .09, .03, .19, .02, .09], attack: .009, decay: .38, sustain: .25, release: .12},
  organ: {name: "Drawbar Organ", harmonics: [1, .73, .36, .44, .08, .11], attack: .015, decay: .14, sustain: .9, release: .035},
  marimba: {name: "Marimba", harmonics: [1, .08, .05, .32], attack: .003, decay: .19, sustain: .02, release: .055},
  bell: {name: "Synth Bell", harmonics: [1, .02, .29, .03, .26, .12, .12], attack: .006, decay: .36, sustain: .06, release: .19},
  strings: {name: "Slow Strings", harmonics: [1, .48, .36, .29, .21, .19, .14, .12], attack: .23, decay: .28, sustain: .7, release: .25},
  square: {name: "Square Lead", harmonics: [1, 0, .33, 0, .2, 0, .14, 0, .11], attack: .008, decay: .18, sustain: .64, release: .06},
  bass: {name: "Triangle Bass", harmonics: [1, 0, .11, 0, .04, 0, .02], attack: .005, decay: .2, sustain: .32, release: .05},
  pad: {name: "Soft Pad", harmonics: [1, .18, .06, .05], attack: .35, decay: .32, sustain: .8, release: .39},
}

export const PIANO_VOICES = Object.entries(voices).map(([value, voice]) => ({value, name: voice.name}))

export default class PianoSynth {
  notes = new Map()
  waves = new Map()
  phrase = 0
  phraseNodes = new Set()

  async noteOn(pitch, voiceId) {
    this.noteOff(pitch)
    const request = {}
    this.notes.set(pitch, request)
    try {
      const context = await this.ready()
      if (this.notes.get(pitch) !== request) return
      Object.assign(request, this.startVoice(pitch, voiceId, context.currentTime))
    } catch (error) {
      if (this.notes.get(pitch) !== request) return
      this.notes.delete(pitch)
      throw error
    }
  }

  async ready() {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (!AudioContext) throw new Error("Web Audio is unavailable")
      this.context = new AudioContext()
      this.output = this.context.createDynamicsCompressor()
      this.output.connect(this.context.destination)
    }
    const context = this.context
    if (context.state !== "running") await context.resume()
    return context
  }

  startVoice(pitch, voiceId, start, duration) {
    const context = this.context
    const {harmonics, attack, decay, sustain, release} = voices[voiceId]
    if (!this.waves.has(voiceId)) {
      const imaginary = Float32Array.of(0, ...harmonics)
      this.waves.set(voiceId, context.createPeriodicWave(new Float32Array(imaginary.length), imaginary))
    }
    const key = context.createOscillator()
    const envelope = context.createGain()
    key.setPeriodicWave(this.waves.get(voiceId))
    key.frequency.value = 440 * 2 ** ((pitch - 69) / 12)
    key.connect(envelope).connect(this.output)
    const gain = envelope.gain
    gain.setValueAtTime(0, start)
    gain.linearRampToValueAtTime(.15, start + attack)
    gain.exponentialRampToValueAtTime(.15 * sustain, start + (duration ? Math.min(attack + decay, duration) : attack + decay))
    key.start(start)
    if (duration) {
      gain.setTargetAtTime(0, start + duration, release / 4)
      key.stop(start + duration + release * 2)
      this.phraseNodes.add(key)
    }
    key.onended = () => {
      this.phraseNodes.delete(key)
      key.disconnect()
      envelope.disconnect()
    }
    return {key, envelope, release}
  }

  async playPhrase(groups) {
    this.stopPhrase()
    const phrase = this.phrase
    const context = await this.ready()
    if (phrase !== this.phrase) return
    const start = context.currentTime + .02
    const duration = groups.length > 1 ? .52 : .92
    const spacing = duration + .1
    groups.forEach((pitches, index) => {
      for (const pitch of pitches) this.startVoice(pitch, "piano", start + index * spacing, duration)
    })
  }

  stopPhrase() {
    this.phrase++
    for (const key of this.phraseNodes) key.stop()
    this.phraseNodes.clear()
  }

  noteOff(pitch) {
    const note = this.notes.get(pitch)
    this.notes.delete(pitch)
    if (!note?.key) return
    const now = this.context.currentTime
    const gain = note.envelope.gain
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now)
    else gain.cancelScheduledValues(now)
    gain.setTargetAtTime(0, now, note.release / 4)
    note.key.stop(now + note.release * 2)
  }

  dispose() {
    this.stopPhrase()
    this.notes.clear()
    this.waves.clear()
    this.output?.disconnect()
    this.context?.close().catch(() => {})
    this.context = null
    this.output = null
  }
}
