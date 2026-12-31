import SightReadingPage from "st/components/pages/sight_reading_page"
import AccountPage from "st/components/pages/account_page"
import {getSession} from "st/app"
import LoginPage from "st/components/pages/login_page"
import RegisterPage from "st/components/pages/register_page"
import {guideRoutes} from "st/components/pages/guide_pages"
import StatsPage from "st/components/pages/stats"
import FlashCardPage from "st/components/pages/flash_card_page"
import EarTrainingPage from "st/components/pages/ear_training_page"
import {PlayAlongPageWithParams as PlayAlongPage} from "st/components/pages/play_along_page"
import LatencyPage from "st/components/pages/latency"
import FeedbackPage from "st/components/pages/feedback_page"
import MidiMonitorPage from "st/components/pages/midi_monitor"
import SongsPage from "st/components/pages/songs"
import NotFoundPage from "st/components/pages/not_found"
import PianoSynthPage from "st/components/pages/piano_synth_page"
import DrumMachinePage from "st/components/pages/drum_machine_page"
import GuitarTabPage from "st/components/pages/guitar_tab_page"
import GuitarScalesPage from "st/components/pages/guitar_scales_page"
import ChordLabPage from "st/components/pages/chord_lab_page"
import ChordSheetPage from "st/components/pages/chord_sheet_page"
import ChordReferencePage from "st/components/pages/chord_reference_page"
import Header from "st/components/header"
import HomePage from "st/components/pages/home_page"

import DevicePickerLightbox from "st/components/device_picker_lightbox"

import {dispatch, trigger} from "st/events"
import {readConfig, writeConfig} from "st/config"
import {postAuth, completeAuth} from "st/auth"
import Toast from "st/components/toast"
import PracticeTimer from "st/components/practice_timer"

import * as React from "react"
import {BrowserRouter, Route, Routes, Navigate} from "react-router-dom"

import {SampleOutput} from "st/sample_output"
import {MidiChannel} from "st/midi"

class Layout extends React.Component {
  constructor(props) {
    super(props)
    const savedOutput = readConfig("defaults:outputDeviceType")
    const device = ["internal", "none", "midi"].includes(savedOutput) ? savedOutput : "internal"
    let midiOutputChannel
    if (device == "internal") {
      midiOutputChannel = SampleOutput.getInstance()
    }

    this.state = {
      outputDeviceType: device,
      forwardMidi: readConfig("defaults:forwardMidi") == 1,
      midiOutputChannel
    }

    if (navigator.requestMIDIAccess) {
      navigator.requestMIDIAccess().then(
        midi => {
          this.setState({midi}, () => {
            this.loadDefaultSettings()
          })
        },
        error => console.warn("failed to get MIDI")) // TODO: we shoudl show some kind of error lightbox possibly?
    }
  }

  loadDefaultSettings() {
    const savedOutput = readConfig("defaults:midiOutput")
    if (this.state.outputDeviceType === "midi" && savedOutput &&
        Number.isInteger(savedOutput.channel) && savedOutput.channel >= 0 && savedOutput.channel <= 15 &&
        Number.isInteger(savedOutput.program) && savedOutput.program >= 0 && savedOutput.program <= 127) {
      const outputs = [...this.state.midi.outputs.values()]
      const midiOutputIdx = outputs.findIndex(output => output.id === savedOutput.id)
      if (midiOutputIdx >= 0) {
        const midiOutputChannel = new MidiChannel(outputs[midiOutputIdx], savedOutput.channel)
        midiOutputChannel.setInstrument(savedOutput.program)
        this.setState({midiOutputChannel, midiOutputIdx})
      }
    }

    const defaultMidiInput = readConfig("defaults:midiIn")
    if (defaultMidiInput) {
      const inputs = this.midiInputs()
      if (inputs) {
        let idx = 0
        for (let input of this.midiInputs()) {
          if (input.name == defaultMidiInput) {
            this.setInput(idx)
          }
          idx++
        }
      }
    }
  }

  unlockInternalAudio = event => {
    if (event.isTrusted && this.state.outputDeviceType === "internal" &&
        /^\/(staff2?|ear-training|play-along|song|new-song)(\/|$)/.test(window.location.pathname)) {
      this.state.midiOutputChannel?.ready().catch(() => {})
    }
  }

  componentDidMount() {
    window.addEventListener("pointerup", this.unlockInternalAudio, true)
    window.addEventListener("keydown", this.unlockInternalAudio, true)
    dispatch(this, {
      "lightboxClosed": e => this.setState({currentLightbox: null}),
      "closeLightbox": e => this.refs.currentLightbox.close(),
      "showLightbox": (e, lb) => {
        this.setState({
          currentLightbox: lb
        })
      },
      "pickMidi": (e) => {
        this.setState({
          currentLightbox: this.renderMidiLightbox()
        })
      }
    })
  }

  componentWillUnmount() {
    window.removeEventListener("pointerup", this.unlockInternalAudio, true)
    window.removeEventListener("keydown", this.unlockInternalAudio, true)
    if (this.state.midiInput) {
      console.log(`Unbinding: ${this.state.midiInput.name}`)
      this.state.midiInput.onmidimessage = undefined
    }
  }

  midiProps() {
    return {
      midi: this.state.midi,
      midiInput: this.state.midiInput,
      midiOutput: this.state.midiOutputChannel,
    }
  }

  // these are mixed into all children's props (lightboxes included)
  pageProps() {
    return {
      ...this.midiProps(),
      ref: this.currentPageRef ||= React.createRef()
    }
  }

  render() {
    let pageProps = this.pageProps()

    return <div className="page_layout">
      <div className="header_spacer">
        {this.renderHeader()}
      </div>

      <Routes>
        <Route path="/" element={<HomePage outputType={this.state.outputDeviceType} output={this.state.midiOutputChannel}
          onChangeOutput={() => this.setState({currentLightbox: this.renderMidiLightbox()})} />} />
        <Route path="/staff" element={<SightReadingPage {...pageProps} />} />
        <Route path="/staff2" element={<SightReadingPage useStaffTwo={true} {...pageProps} />} />
        <Route path="/login" element={<LoginPage/>} />
        <Route path="/register" element={<RegisterPage/>} />
        <Route path="/account" element={<AccountPage onSave={displayName => {
          getSession().currentUser.displayName = displayName
          this.forceUpdate()
        }} />} />

        <Route path="/ear-training">
          <Route path="interval-melodies" element={<EarTrainingPage exercise="melody_recognition" {...pageProps} />} />
          <Route path="melody-playback" element={<EarTrainingPage exercise="melody_playback" {...pageProps} />} />
          <Route index element={<Navigate replace to="/ear-training/interval-melodies" />} />
        </Route>

        <Route path="/flash-cards">
          <Route path="note-math" element={<FlashCardPage key="note-math" mode="note-math" />} />
          <Route path="chord-identification" element={<FlashCardPage key="chord-identification" mode="chord-identification" />} />
          <Route path="guitar" element={<Navigate replace to="/flash-cards/note-math?instrument=guitar" />} />
          <Route index element={<Navigate replace to="/flash-cards/note-math" />} />
        </Route>

        <Route path="/play-along">
          <Route index element={<SongsPage {...pageProps} />} />
          <Route path="beginner/:preset_id" element={<PlayAlongPage {...pageProps} />} />
          <Route path="recent" element={<SongsPage filter="recent" {...pageProps} />} />
          <Route path="*" element={<SongsPage filter="invalid" {...pageProps} />} />
        </Route>

        <Route path="/piano-synth" element={<PianoSynthPage />} />
        <Route path="/drum-machine" element={<DrumMachinePage {...pageProps} />} />
        <Route path="/scales" element={<GuitarScalesPage {...pageProps} />} />
        <Route path="/guitar-scales" element={<Navigate replace to="/scales" />} />
        <Route path="/chord-lab" element={<ChordLabPage {...pageProps} />} />
        {getSession()?.features?.guitarTab === true && <Route path="/guitar-tab" element={<GuitarTabPage />} />}
        <Route path="/chord-sheet" element={<ChordSheetPage {...pageProps} />} />
        <Route path="/chord-reference" element={<ChordReferencePage {...pageProps} />} />
        <Route path="/stats" element={<StatsPage {...pageProps} />} />
        <Route path="/latency" element={<LatencyPage {...pageProps} />} />
        <Route path="/feedback" element={<FeedbackPage />} />
        <Route path="/midi-monitor" element={<MidiMonitorPage {...pageProps} />} />
        <Route path="/new-song" element={<PlayAlongPage newSong={true} editorOpen={true} {...pageProps} />} />

        <Route path="/song/:song_id/:song_slug" element={<PlayAlongPage {...pageProps} />} />

        {guideRoutes()}

        <Route path="*" element={<NotFoundPage/>} />
      </Routes>

      <PracticeTimer />
      {this.renderCurrentLightbox()}
      <Toast message={this.state.authError} notificationId={this.state.authErrorId}
        onDismiss={() => this.setState({authError: null})} />
    </div>
  }

  renderCurrentLightbox() {
    if (!this.state.currentLightbox) { return }

    let lb = React.cloneElement(this.state.currentLightbox, {
      ref: "currentLightbox",
      ...this.midiProps()
    })

    return lb
  }

  async doLogout(event) {
    event?.preventDefault()
    if (this.loggingOut) return
    this.loggingOut = true
    try {
      const result = await postAuth("/logout.json")
      if (!completeAuth(result)) throw new Error("Logout failed")
    } catch (error) {
      this.setState(state => ({
        authError: "Could not log out. Refresh the page and try again.",
        authErrorId: (state.authErrorId || 0) + 1,
      }))
    } finally {
      this.loggingOut = false
    }
  }

  renderHeader() {
    return <Header
      features={getSession()?.features}
      midiInput={this.state.midiInput}
      doLogout={this.doLogout.bind(this)}
      />
  }

  midiInputs() {
    if (!this.state.midi) return;
    return [...this.state.midi.inputs.values()];
  }

  setInput(idx) {
    if (idx === undefined) {
      return
    }

    let input = this.midiInputs()[idx]

    if (!input) {
      this.setState({
        midiInput: null,
        midiInputIdx: null,
      })
      return
    }

    if (this.state.midiInput) {
      console.log(`Unbinding: ${this.state.midiInput.name}`)
      this.state.midiInput.onmidimessage = undefined
    }

    console.log(`Binding to: ${input.name}`)
    input.onmidimessage = this.onMidiMessage.bind(this)

    this.setState({
      midiInput: input,
      midiInputIdx: idx,
    })

    return input
  }

  onMidiMessage(message) {
    // forward to output if necessary
    if (this.state.forwardMidi && this.state.midiOutputChannel) {
      this.state.midiOutputChannel.sendMessage(message.data)
    }

    const page = this.currentPageRef && this.currentPageRef.current

    // proxy message to the current page
    if (page && page.onMidiMessage) {
      page.onMidiMessage(message)
    }
  }

  renderMidiLightbox() {
    return <DevicePickerLightbox ariaLabelledby="device-setup-heading"
      forwardMidi={this.state.forwardMidi}
      selectedInputIdx={this.state.midiInputIdx}
      selectedOutputChannel={this.state.midiOutputChannel}
      selectedOutputIdx={this.state.midiOutputIdx}
      selectedOutputDeviceType={this.state.outputDeviceType}

      onClose={lb => {
        let config = lb.midiConfiguration()
        let input = this.setInput(config.inputIdx)

        let output = config.outputChannel

        if (config.outputDeviceType == "internal") {
          output = SampleOutput.getInstance()
        }

        this.setState({
          forwardMidi: config.forwardMidi,
          midiOutputChannel: output,
          midiOutputIdx: config.outputIdx,
          outputDeviceType: config.outputDeviceType,
        })

        writeConfig("defaults:midiIn", input ? input.name : undefined)
        writeConfig("defaults:forwardMidi", config.forwardMidi ? "1" : undefined)
        writeConfig("defaults:outputDeviceType", config.outputDeviceType)
        if (output instanceof MidiChannel) {
          writeConfig("defaults:midiOutput", {
            id: output.output.id, channel: output.channel, program: output.lastProgramNumber,
          })
        }
      }} />
  }
}

export default class App extends React.Component {
  static Layout = Layout

  render() {
    return <BrowserRouter>
      <Layout />
    </BrowserRouter>
  }
}
