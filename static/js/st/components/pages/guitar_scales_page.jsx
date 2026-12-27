import * as React from "react"
import ui from "../ui.module.css"
import {setTitle} from "st/globals"
import {guitarScale, ROOTS, SCALE_TYPES} from "st/guitar_scales"
import {scalesState, readToolState, persistToolPage} from "st/tool_preferences"
import GuitarFretboard from "st/components/guitar_fretboard"
import PianoVisual from "st/components/piano_visual"
import SearchSelect from "st/components/search_select"
import Toast from "st/components/toast"
import styles from "./guitar_scales_page.module.css"

const displayNote = note => note.replaceAll("#", "♯").replaceAll("b", "♭")
const SCALE_OPTIONS = Object.keys(SCALE_TYPES).map(value => ({
  value, name: value === "Melodic minor" ? "Melodic minor (ascending / jazz)" : value,
}))

export default class GuitarScalesPage extends React.Component {
  state = readToolState("scales", scalesState)
  componentDidMount() { setTitle("Scales") }
  componentDidUpdate(previousProps, previousState) { persistToolPage(this, "scales", scalesState, previousState) }
  render() {
    const {root, type, instrument, labels} = this.state
    const {notes} = guitarScale(root, type, 12)
    return <main className={`${ui.tool_page} ${styles.page}`}>
      <h1 className="visually_hidden">Scales</h1>
      <div className={styles.controls}>
        <label>Instrument<select value={instrument} onChange={event => this.setState({instrument: event.target.value})}>
          <option value="guitar">Guitar</option><option value="piano">Piano</option>
        </select></label>
        <label>Root<select value={root} onChange={event => this.setState({root: event.target.value})}>
          {ROOTS.map(note => <option key={note} value={note}>{displayNote(note)}</option>)}
        </select></label>
        <div className={styles.scale_picker}>
          <label id="scale-type-label" htmlFor="scale-type">Scale</label>
          <SearchSelect id="scale-type" value={type} options={SCALE_OPTIONS}
            onChange={type => this.setState({type})} placeholder="Search scales…" emptyMessage="No matching scales" />
        </div>
        <label>Labels<select value={labels} onChange={event => this.setState({labels: event.target.value})}>
          <option value="notes">Notes</option><option value="degrees">Intervals</option><option value="both">Notes and intervals</option>
        </select></label>
      </div>
      <section className={styles.instrument_panel} aria-labelledby="scale-heading">
        <h2 id="scale-heading">{displayNote(root)} {type.toLowerCase()}</h2>
        {instrument === "piano" ? <PianoVisual tones={notes} labels={labels} /> : <GuitarFretboard tones={notes} labels={labels} quiet />}
        {instrument === "guitar" && <p aria-live="polite">{notes.map(note => `${displayNote(note.name)} (${note.interval})`).join(" · ")}</p>}
      </section>
      <Toast message={this.state.storageWarning} onDismiss={() => this.setState({storageWarning: null})} />
    </main>
  }
}
