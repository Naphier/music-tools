import * as React from "react"
import {downloadFile} from "st/browser_download"
import {setTitle} from "st/globals"
import {
  blankMeasure, blankTab, exportTab, exportTabProject, importTabProject, isTabFret, readTabDraft, updateTabFret,
  TAB_LABELS, TAB_LIMIT, TAB_STEPS, TAB_STRINGS, TAB_TITLE_LIMIT,
} from "st/guitar_tab"
import {ActionIcon} from "st/components/control_icons"
import DriveLibrary from "st/components/drive_library"
import Toast from "st/components/toast"
import ui from "../ui.module.css"
import styles from "./guitar_tab_page.module.css"

const storageKey = "napland:guitar-tab:v1"

function loadDraft() {
  try { return readTabDraft(JSON.parse(localStorage.getItem(storageKey))) }
  catch { return blankTab() }
}

export default function GuitarTabPage() {
  const [draft, setDraft] = React.useState(loadDraft)
  const [message, setMessage] = React.useState(null)
  const [storageError, setStorageError] = React.useState(false)
  const [showPreview, setShowPreview] = React.useState(false)
  const editor = React.useRef(null)
  const {title, measures} = draft
  const valid = measures.every(measure => measure.every(row => row.every(isTabFret)))
  const hasDraft = Boolean(title.trim()) || measures.length > 1 ||
    measures.some(measure => measure.some(row => row.some(fret => fret !== "")))

  React.useEffect(() => { setTitle("Guitar Tab") }, [])
  React.useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft))
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }, [draft])

  function addMeasure() {
    setDraft(current => current.measures.length < TAB_LIMIT
      ? {...current, measures: [...current.measures, blankMeasure()]}
      : current)
  }

  function removeMeasure() {
    const last = measures.at(-1)
    if (last.some(row => row.some(fret => fret !== "")) &&
      !window.confirm("Remove the last measure and its notes?")) return
    setDraft(current => ({...current, measures: current.measures.slice(0, -1)}))
  }

  function newTab() {
    if (hasDraft && !window.confirm("Replace this draft with a blank tab? Download it first if you want to keep a copy.")) return
    setDraft(blankTab())
  }

  function openDriveTab(text) {
    const tab = importTabProject(text)
    if (hasDraft && !window.confirm("Replace the current editor with this Drive tab? Drive saves will be kept.")) return false
    setDraft(tab)
    setMessage("Opened a guitar tab from Google Drive.")
    return true
  }

  function moveFocus(event, string, column) {
    const next = {
      ArrowLeft: [string, column - 1], ArrowRight: [string, column + 1],
      ArrowUp: [string - 1, column], ArrowDown: [string + 1, column],
    }[event.key]
    if (!next || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    const target = editor.current.querySelector(`[data-string="${next[0]}"][data-column="${next[1]}"]`)
    if (!target) return
    event.preventDefault()
    target.focus()
    target.select()
  }

  async function copyTab() {
    try {
      await navigator.clipboard.writeText(exportTab(draft))
      setMessage("Tab copied.")
    } catch {
      setMessage("Could not copy the tab. Try downloading it.")
    }
  }

  return <main className={ui.tool_page}>
    <h1 className="visually_hidden">Guitar Tab</h1>
    <section className={`${ui.panel} ${styles.editor}`} aria-label="Guitar tab editor">
      <div className={styles.toolbar}>
        <label className="visually_hidden" htmlFor="guitar-tab-title">Tab title</label>
        <input id="guitar-tab-title" placeholder="Untitled tab" value={title} maxLength={TAB_TITLE_LIMIT}
          onChange={event => setDraft(current => ({...current, title: event.target.value}))} />
        <button type="button" onClick={newTab}>New tab</button>
        <button type="button" aria-controls="guitar-tab-preview" aria-expanded={showPreview}
          onClick={() => setShowPreview(open => !open)}>{showPreview ? "Hide preview" : "Preview"}</button>
        <button type="button" className={ui.icon_button} aria-label="Copy tab" title="Copy tab" disabled={!valid} onClick={copyTab}>
          <ActionIcon name="copy" />
        </button>
        <button type="button" className={ui.icon_button} aria-label="Download tab" title="Download tab" disabled={!valid}
          onClick={() => downloadFile(exportTab(draft), "guitar-tab.txt", "text/plain;charset=utf-8")}>
          <ActionIcon name="download" />
        </button>
        <DriveLibrary kind="guitar-tab" title={title} canSave={valid && hasDraft}
          serialize={() => exportTabProject(draft)} onOpen={openDriveTab} />
      </div>
      <p className={styles.hint}>Standard tuning. Enter frets 0–24. Leave a slot blank for silence.</p>
      {!valid && <p role="alert">Frets must be between 0 and 24.</p>}
      {storageError && <p role="alert">This browser couldn’t save the draft. Download your tab to keep it.</p>}
      <section id="guitar-tab-preview" className={styles.preview_panel} aria-label="Tab preview" hidden={!showPreview}>
        {showPreview && (valid
          ? <pre className={styles.preview} tabIndex={0} aria-label="Formatted tablature">{exportTab(draft)}</pre>
          : <p className={styles.hint}>Fix the highlighted frets to see the preview.</p>)}
      </section>
      <div className={styles.measures} ref={editor}>
        {measures.map((measure, index) => <table className={styles.measure} key={index}>
          <caption>Measure {index + 1}</caption>
          <tbody>
            {measure.map((row, string) => <tr key={string}>
              <th scope="row" title={TAB_STRINGS[string]}>{TAB_LABELS[string]}</th>
              {row.map((fret, step) => {
                const column = index * TAB_STEPS + step
                return <td key={step}><input type="text" inputMode="numeric" maxLength={2} value={fret}
                  aria-label={`Measure ${index + 1}, ${TAB_STRINGS[string]} string, step ${step + 1}`}
                  aria-invalid={!isTabFret(fret) || undefined} data-string={string} data-column={column}
                  onFocus={event => event.target.select()}
                  onKeyDown={event => moveFocus(event, string, column)}
                  onChange={event => setDraft(current => updateTabFret(current, index, string, step, event.target.value))} /></td>
              })}
            </tr>)}
          </tbody>
        </table>)}
      </div>
      <div className={styles.footer}>
        <button type="button" disabled={measures.length >= TAB_LIMIT} onClick={addMeasure}>Add measure</button>
        <button type="button" disabled={measures.length <= 1} onClick={removeMeasure}>Remove last measure</button>
        {!storageError && <span className={styles.hint}>Draft stored in this browser</span>}
      </div>
    </section>
    <Toast message={message} onDismiss={() => setMessage(null)} />
  </main>
}
