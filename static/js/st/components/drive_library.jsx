import * as React from "react"
import {getSession} from "st/app"
import Lightbox from "st/components/lightbox"
import {authorizeDrive, createDriveLibrary, loadGoogleIdentity} from "st/google_drive"
import styles from "./drive_library.module.css"

export default function DriveLibrary({kind, title, canSave, serialize, onOpen}) {
  const [open, setOpen] = React.useState(false)
  const clientId = getSession()?.googleDriveClientId
  if (!clientId) return null
  return <>
    <button type="button" onClick={() => setOpen(true)}>Google Drive</button>
    {open && <DriveDialog clientId={clientId} kind={kind} title={title}
      canSave={canSave} serialize={serialize} onOpen={onOpen} onClose={() => setOpen(false)} />}
  </>
}

function DriveDialog({clientId, kind, title, canSave, serialize, onOpen, onClose}) {
  const [oauth, setOAuth] = React.useState(null)
  const [library, setLibrary] = React.useState(null)
  const [files, setFiles] = React.useState([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [status, setStatus] = React.useState("")
  const controller = React.useRef(null)

  React.useEffect(() => {
    const request = new AbortController()
    controller.current = request
    loadGoogleIdentity().then(api => {
      if (!request.signal.aborted) setOAuth(api)
    }, failure => {
      if (!request.signal.aborted) setError(failure.message)
    })
    return () => request.abort()
  }, [])

  async function run(action) {
    const {signal} = controller.current
    setBusy(true)
    setError("")
    setStatus("")
    try { await action(signal) }
    catch (failure) { if (!signal.aborted) setError(failure.message) }
    finally { if (!signal.aborted) setBusy(false) }
  }

  return <Lightbox ariaLabelledby="drive-dialog-title" onClose={onClose}>
    <h2 id="drive-dialog-title">Google Drive</h2>
    {library ? <div className={styles.library}>
      <button type="button" disabled={!canSave || busy} onClick={() => run(async signal => {
        await library.save(title, serialize())
        if (!signal.aborted) setStatus("Saved a copy to Google Drive.")
        const updated = await library.list()
        if (!signal.aborted) setFiles(updated)
      })}>Save a copy to Drive</button>
      {files.length ? <ul className={styles.files} aria-label="Drive files">
        {files.map(file => <li key={file.id}>
          <button type="button" disabled={busy} onClick={() => run(async signal => {
            const text = await library.open(file)
            if (!signal.aborted && onOpen(text) !== false) onClose()
          })}>{file.name}</button>
        </li>)}
      </ul> : <p>No files saved from this editor yet.</p>}
    </div> : <button type="button" disabled={!oauth || busy} onClick={() => run(async signal => {
      const token = await authorizeDrive(oauth, clientId)
      if (signal.aborted) return
      const drive = createDriveLibrary(token, kind, signal)
      const available = await drive.list()
      if (!signal.aborted) {
        setFiles(available)
        setLibrary(drive)
      }
    })}>Connect Google Drive</button>}
    {busy && <p role="status">Working with Google Drive…</p>}
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={onClose}>Close</button>
  </Lightbox>
}
