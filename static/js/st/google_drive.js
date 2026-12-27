const DRIVE = "https://www.googleapis.com/drive/v3/files"
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
const SCOPE = "https://www.googleapis.com/auth/drive.file"
export const DRIVE_FILE_LIMIT = 1024 * 1024

let identityLoading
export function loadGoogleIdentity() {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2)
  identityLoading ||= new Promise((resolve, reject) => {
    const script = document.createElement("script")
    script.src = "https://accounts.google.com/gsi/client"
    script.async = true
    const failed = () => {
      identityLoading = null
      script.remove()
      reject(new Error("Could not load Google sign-in."))
    }
    script.onerror = failed
    script.onload = () => {
      const oauth = window.google?.accounts?.oauth2
      if (oauth) resolve(oauth)
      else failed()
    }
    document.head.append(script)
  })
  return identityLoading
}

export function authorizeDrive(oauth, clientId) {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error("Google Drive access was not granted."))
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      include_granted_scopes: false,
      callback: response => {
        if (response.access_token && oauth.hasGrantedAllScopes(response, SCOPE)) resolve(response.access_token)
        else fail()
      },
      error_callback: fail,
    })
    client.requestAccessToken({prompt: "select_account"})
  })
}

export function createDriveLibrary(token, kind, signal) {
  if (!["chord-sheet", "song-draft"].includes(kind)) throw new Error("Unsupported Drive file type")

  async function request(url, options = {}) {
    const response = await fetch(url, {
      ...options, signal, headers: {...options.headers, Authorization: `Bearer ${token}`},
    })
    if (response.status === 401) throw new Error("Google Drive access expired. Close this window and reconnect.")
    if (!response.ok) throw new Error("Google Drive could not complete the request. Try again.")
    return response
  }

  return {
    async list() {
      const query = new URLSearchParams({
        q: `trashed = false and appProperties has { key='musicToolsKind' and value='${kind}' }`,
        fields: "nextPageToken,files(id,name,size,modifiedTime)", orderBy: "modifiedTime desc", pageSize: "100",
      })
      const files = []
      do {
        const page = await (await request(`${DRIVE}?${query}`)).json()
        files.push(...(page.files || []))
        if (!page.nextPageToken) break
        query.set("pageToken", page.nextPageToken)
      } while (!signal.aborted)
      return files
    },

    async save(title, data) {
      const backup = new Blob([data], {type: "application/json"})
      if (backup.size > DRIVE_FILE_LIMIT) throw new Error("The draft exceeds the 1 MB Drive file limit.")
      const boundary = crypto.randomUUID()
      const metadata = JSON.stringify({
        name: `${title.trim().slice(0, 120) || "Untitled"}.json`,
        mimeType: "application/json",
        appProperties: {musicToolsKind: kind},
      })
      const body = new Blob([
        `--${boundary}\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${metadata}\r\n`,
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n`, backup, `\r\n--${boundary}--\r\n`,
      ])
      await request(`${UPLOAD}?uploadType=multipart&fields=id`, {
        method: "POST", body, headers: {"Content-Type": `multipart/related; boundary=${boundary}`},
      })
    },

    async open({id, size}) {
      if (Number(size) > DRIVE_FILE_LIMIT) throw new Error("This Drive file exceeds 1 MB.")
      const response = await request(`${DRIVE}/${encodeURIComponent(id)}?alt=media`)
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
