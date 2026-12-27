import * as React from "react"
import {useLocation} from "react-router-dom"
import {getSession} from "st/app"
import {postAuth} from "st/auth"
import formStyles from "./form.module.css"
import styles from "./google_login.module.css"

const messages = {
  restart: "Start Google sign-in again from this page.",
  cancelled: "Google sign-in was cancelled.",
  existing_account: "This email already belongs to an account. Log in as usual, then link Google in Account.",
  link_conflict: "Choose the Google account with the same email as this account.",
  unavailable: "Could not complete Google sign-in. Please try again.",
}

export default function GoogleLogin({returnTo, linkAccount}) {
  const location = useLocation()
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const reason = new URLSearchParams(location.search).get("google")
  const message = error || (Object.hasOwn(messages, reason) ? messages[reason] : null)
  if (!getSession()?.googleLoginEnabled) return null

  async function begin() {
    setBusy(true)
    setError("")
    const fields = new FormData()
    fields.set("return_to", returnTo)
    if (linkAccount) {
      fields.set("link", "true")
      fields.set("account_id", linkAccount.id)
    }
    try {
      const result = await postAuth("/auth/google/start.json", fields)
      if (result.errors?.length) {
        setError(result.errors[0])
        return
      }
      const url = new URL(result.authorizationUrl)
      if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth") {
        throw new Error("Unexpected sign-in URL")
      }
      window.location.assign(url.href)
    } catch {
      setError(messages.unavailable)
    } finally {
      setBusy(false)
    }
  }

  return <section className={styles.options} aria-label="Google sign-in">
    {message && <div className={formStyles.form_error} role="alert">{message}</div>}
    {linkAccount?.googleLinked ? <p>Google account linked</p>
      : <button type="button" disabled={busy} onClick={begin}>
        {busy ? "Opening Google…" : linkAccount ? "Link Google account" : "Continue with Google"}
      </button>}
  </section>
}
