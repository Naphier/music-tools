import * as React from "react"
import {getSession} from "st/app"
import {AuthLink} from "st/components/auth_navigation"
import Lightbox from "st/components/lightbox"
import Toast from "st/components/toast"
import {connectDrive, createDriveLibrary, driveAccess, DriveReconnectRequired} from "st/google_drive"
import styles from "./drive_library.module.css"

export default function DriveLibrary({kind, title, canSave, serialize, onOpen}) {
  const [open, setOpen] = React.useState(false)
  const session = getSession()
  if (!session?.googleDriveEnabled) return null
  return <>
    <button type="button" className={styles.drive_button} onClick={() => setOpen(true)}>
      <img src="/static/img/google-drive.svg" alt="" width="16" height="16" />
      Google Drive
    </button>
    {open && <DriveDialog accountId={session.currentUser?.id} kind={kind} title={title}
      canSave={canSave} serialize={serialize} onOpen={onOpen} onClose={() => setOpen(false)} />}
  </>
}

function DriveDialog({accountId, kind, title, canSave, serialize, onOpen, onClose}) {
  const [library, setLibrary] = React.useState(null)
  const [files, setFiles] = React.useState([])
  const [needsConnect, setNeedsConnect] = React.useState(false)
  const [busy, setBusy] = React.useState(Boolean(accountId))
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")
  const controller = React.useRef(null)

  const run = React.useCallback(async action => {
    const {signal} = controller.current
    setBusy(true)
    setError("")
    try { await action(signal) }
    catch (failure) {
      if (signal.aborted) return
      if (failure instanceof DriveReconnectRequired) {
        setLibrary(null)
        setNeedsConnect(true)
      } else {
        setError(failure.message)
      }
    } finally { if (!signal.aborted) setBusy(false) }
  }, [])

  const load = React.useCallback(async signal => {
    const refresh = () => driveAccess(accountId)
    const token = await refresh()
    if (signal.aborted) return false
    if (!token) throw new DriveReconnectRequired()
    const drive = createDriveLibrary(token, kind, signal, refresh)
    const available = await drive.list()
    if (!signal.aborted) {
      setLibrary(drive)
      setFiles(available)
      setNeedsConnect(false)
    }
    return true
  }, [accountId, kind])

  React.useEffect(() => {
    const request = new AbortController()
    controller.current = request
    if (accountId) void run(load)
    return () => request.abort()
  }, [accountId, load, run])

  return <Lightbox ariaLabelledby="drive-dialog-title" onClose={onClose}>
    <h2 id="drive-dialog-title">Google Drive</h2>
    {!accountId && <p><AuthLink to="/login">Sign in to Music Tools</AuthLink> to keep your Drive connection.</p>}
    {library && <div className={styles.library}>
      <button type="button" disabled={!canSave || busy} onClick={() => run(async signal => {
        await library.save(title, serialize())
        if (!signal.aborted) setNotice("Saved a copy to Google Drive.")
        const updated = await library.list()
        if (!signal.aborted) setFiles(updated)
      })}>Save a copy to Drive</button>
      {files.length ? <ul className={styles.files} aria-label="Drive files">
        {files.map(file => <li key={file.id}>
          <button type="button" disabled={busy} onClick={() => run(async signal => {
            const text = await library.open(file)
            if (!signal.aborted && onOpen(text, file) !== false) onClose()
          })}>{file.name}</button>
        </li>)}
      </ul> : <p>No files saved from this editor yet.</p>}
    </div>}
    {accountId && !library && (needsConnect ?
      <button type="button" disabled={busy} onClick={() => run(async signal => {
        await connectDrive(accountId, signal)
        await load(signal)
      })}>Connect Google Drive</button> :
      error && <button type="button" disabled={busy} onClick={() => run(load)}>Retry</button>)}
    {busy && <p role="status">Working with Google Drive…</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={onClose}>Close</button>
    <Toast message={notice} onDismiss={() => setNotice("")} />
  </Lightbox>
}
