import {postAuth} from "st/auth"

const DRIVE = "https://www.googleapis.com/drive/v3/files"
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
const FOLDER = "application/vnd.google-apps.folder"
const ROOT_NAME = "Napland Music Tools Saves"
const README = `These files were created by Napland Music Tools (https://music-tools.naplandgames.com/).

Each subfolder holds saves from a different tool. To open a save, visit the tool
that created it and choose Google Drive. Guitar tabs and chord sheets are
readable text files. Play Along drafts are editable JSON files.
`
const collections = {"chord-sheet": "Chord Sheets", "guitar-tab": "Guitar Tabs", "song-draft": "Play Along"}
export const DRIVE_FILE_LIMIT = 1024 * 1024

async function driveAuth(endpoint, accountId) {
  const data = new FormData()
  data.set("account_id", accountId)
  const result = await postAuth(`/auth/drive/${endpoint}.json`, data)
  if (result.errors?.length) throw new Error(result.errors[0])
  return result
}

export async function driveAccess(accountId) {
  const result = await driveAuth("token", accountId)
  return result.connected ? result.accessToken : null
}

export async function connectDrive(accountId, signal) {
  const popup = window.open("about:blank", "_blank", "popup,width=560,height=720")
  if (!popup) throw new Error("Allow popups to connect Google Drive.")
  popup.document.title = "Connecting Google Drive"
  try {
    const result = await driveAuth("start", accountId)
    if (signal.aborted) return
    const url = new URL(result.authorizationUrl)
    if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth") {
      throw new Error("Could not start Google Drive sign-in.")
    }
    await new Promise((resolve, reject) => {
      const finish = error => {
        window.removeEventListener("message", message)
        signal.removeEventListener("abort", cancel)
        window.clearInterval(closed)
        window.clearTimeout(timeout)
        error ? reject(error) : resolve()
      }
      const message = event => {
        if (event.origin !== window.location.origin || event.source !== popup) return
        if (event.data?.googleDrive === "connected") finish()
        if (event.data?.googleDrive === "failed") finish(new Error("Google Drive access was not granted."))
      }
      const cancel = () => finish(signal.reason)
      // A close may race the completion message. Confirm the server connection afterward.
      const closed = window.setInterval(() => { if (popup.closed) finish() }, 500)
      const timeout = window.setTimeout(() => finish(new Error("Google Drive sign-in timed out.")), 300_000)
      window.addEventListener("message", message)
      signal.addEventListener("abort", cancel, {once: true})
      popup.location.href = url.href
    })
  } finally {
    popup.close()
  }
}

export class DriveReconnectRequired extends Error {
  constructor() { super("Reconnect Google Drive to continue.") }
}

const quote = value => "'" + value.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'"
const property = (key, value) => `appProperties has { key=${quote(key)} and value=${quote(value)} }`
const parent = id => `${quote(id)} in parents`

export function createDriveLibrary(accessToken, kind, signal, refresh) {
  const collection = collections[kind]
  if (!Object.hasOwn(collections, kind)) throw new Error("Unsupported Drive file type")
  const isText = kind !== "song-draft"
  const mimeType = isText ? "text/plain" : "application/json"
  const extension = isText ? "txt" : "json"

  async function request(url, options = {}, raw = false) {
    const send = () => fetch(url, {
      ...options, signal, headers: {...options.headers, Authorization: `Bearer ${accessToken}`},
    })
    let response = await send()
    if (response.status === 401) {
      accessToken = await refresh()
      if (!accessToken) throw new DriveReconnectRequired()
      response = await send()
    }
    if (!response.ok) throw new Error("Google Drive could not complete the request. Try again.")
    return raw ? response : response.json()
  }

  function lookup(filter, fields, pageSize, orderBy) {
    const query = new URLSearchParams({
      q: `trashed = false and ${filter}`, fields: `nextPageToken,files(${fields})`, pageSize,
    })
    if (orderBy) query.set("orderBy", orderBy)
    return query
  }

  async function find(filter) {
    const query = lookup(filter, "id", "1")
    return (await request(`${DRIVE}?${query}`)).files?.[0]?.id
  }

  async function createFolder(name, role, parentId) {
    const props = property("naplandSaveFolder", role)
    const id = await find(`mimeType = ${quote(FOLDER)} and ${props} and ${parent(parentId)}`)
    if (id) return id
    const result = await request(`${DRIVE}?fields=id`, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({name, mimeType: FOLDER, parents: [parentId], appProperties: {naplandSaveFolder: role}}),
    })
    return result.id
  }

  async function upload(metadata, content) {
    const boundary = crypto.randomUUID()
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
      `--${boundary}\r\nContent-Type: ${metadata.mimeType}; charset=utf-8\r\n\r\n`,
      content, `\r\n--${boundary}--\r\n`,
    ])
    return request(`${UPLOAD}?uploadType=multipart&fields=id`, {
      method: "POST", body, headers: {"Content-Type": `multipart/related; boundary=${boundary}`},
    })
  }

  async function prepareFolder() {
    const rootId = await createFolder(ROOT_NAME, "root", "root")
    if (!await find(`${property("naplandSaveFile", "readme")} and ${parent(rootId)}`)) {
      await upload({
        name: "readme.txt", mimeType: "text/plain", parents: [rootId], appProperties: {naplandSaveFile: "readme"},
      }, README)
    }
    return createFolder(collection, kind, rootId)
  }

  return {
    async list() {
      // Include saves made before folders were introduced.
      const query = lookup(property("musicToolsKind", kind), "id,name,mimeType,size,modifiedTime", "100", "modifiedTime desc")
      const files = []
      do {
        const page = await request(`${DRIVE}?${query}`)
        files.push(...(page.files || []))
        if (!page.nextPageToken) break
        query.set("pageToken", page.nextPageToken)
      } while (!signal.aborted)
      return files
    },

    async save(title, data) {
      const backup = new Blob([data], {type: mimeType})
      if (backup.size > DRIVE_FILE_LIMIT) throw new Error("The draft exceeds the 1 MB Drive file limit.")
      const folder = navigator.locks
        ? await navigator.locks.request("napland-drive-folders", {signal}, prepareFolder)
        : await prepareFolder()
      await upload({
        name: `${title.trim().slice(0, 120) || "Untitled"}.${extension}`,
        mimeType,
        parents: [folder],
        appProperties: {musicToolsKind: kind},
      }, backup)
    },

    async open({id, size}) {
      if (Number(size) > DRIVE_FILE_LIMIT) throw new Error("This Drive file exceeds 1 MB.")
      const response = await request(`${DRIVE}/${encodeURIComponent(id)}?alt=media`, {}, true)
      const reader = response.body.getReader()
      const chunks = []
      let bytes = 0
      for (;;) {
        const {value, done} = await reader.read()
        if (done) break
        bytes += value.length
        if (bytes > DRIVE_FILE_LIMIT) {
          await reader.cancel()
          throw new Error("This Drive file exceeds 1 MB.")
        }
        chunks.push(value)
      }
      return new Blob(chunks).text()
    },
  }
}
