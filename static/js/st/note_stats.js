
import {csrfToken, FRONTEND_ONLY} from "st/globals"

export default class NoteStats {
  static TIMER_SIZE = 30*1000

  constructor(currentUser, {tool = "staff"} = {}) {
    this.currentUser = currentUser
    this.tool = tool
    this.noteHitStats = {}
    this.lastStreak = 0
    this.streak = 0
    this.hits = 0
    this.misses = 0

    this.lastHitTime = undefined
    this.averageHitTime = 0

    this.resetBuffer()
  }

  // Reset session displays without dropping pending account-history updates.
  reset() {
    this.hits = 0
    this.misses = 0
    this.streak = 0
    this.lastStreak = 0
    this.noteHitStats = {}
    this.lastHitTime = undefined
    this.averageHitTime = 0
  }

  resetBuffer() {
    this.buffer = {
      hits: 0,
      misses: 0,
      activity: 0,
    }
  }

  setTimerUrl(url) {
    this.flushTimer()
    this.timerUrl = url
  }

  startTimer() {
    if (!this.timerUrl) {
      return
    }

    this.lastActivity = +new Date

    if (this.timerFlushTimeout) {
      return
    }

    const timerStart = +new Date
    this.timerStartedAt = timerStart
    this.timerFlushTimeout = setTimeout(() => {
      let now = +new Date
      let activityTime = this.lastActivity - timerStart

      this.flushTimer(activityTime)
      delete this.timerFlushTimeout

      let sinceLastActivity = now - this.lastActivity
      if (sinceLastActivity < NoteStats.TIMER_SIZE / 2) {
        this.startTimer()
      }

    }, NoteStats.TIMER_SIZE)
  }


  hitNotes(notes) {
    for (let note of notes) {
      this.incrementNote(note, 1);
    }

    let now = +new Date;

    this.startTimer()

    if (this.lastHitTime) {
      let timeTaken = now - this.lastHitTime;

      if (!this.isOutlierTime(timeTaken)) {
        this.averageHitTime = (this.averageHitTime * this.hits + timeTaken) / (this.hits + 1);
        for (let note of notes) {
          let noteStats = this.noteHitStats[this.normalizeNote(note)];
          noteStats.averageHitTime = ((noteStats.averageHitTime || 0) * (noteStats.hits || 0) + timeTaken) / (noteStats.hits + 1);
        }
      }
    }

    this.lastHitTime = now

    this.streak += 1;
    this.hits += 1;
    this.buffer.hits += 1;
    this.flushLater()
  }

  missNotes(notes) {
    for (let note of notes) {
      this.incrementNote(note, -1);
    }

    this.startTimer()

    if (this.streak > 0) {
      this.lastStreak = this.streak
    }
    this.streak = 0;
    this.misses += 1;
    this.buffer.misses += 1;
    this.flushLater()
  }

  incrementNote(note, val) {
    note = this.normalizeNote(note);
    let stats = this.noteHitStats[note] = this.noteHitStats[note] || {};

    if (val > 0) {
      stats.hits = (stats.hits || 0) + val;
    } else if (val < 0){
      stats.misses = (stats.misses || 0) - val;
    }
  }

  recordActivity() {
    this.buffer.activity += 1
    this.flushLater()
  }

  flushLater() {
    if (!this.currentUser || FRONTEND_ONLY || this.disposed) return

    if (!this.onPageHide) {
      this.onPageHide = () => this.flush()
      window.addEventListener("pagehide", this.onPageHide)
    }
    if (!this.flushTimeout) this.flushTimeout = window.setTimeout(() => this.flush(), 5000)
  }

  flush() {
    window.clearTimeout(this.flushTimeout)
    this.flushTimeout = null
    if (!this.currentUser || FRONTEND_ONLY || !Object.values(this.buffer).some(Boolean)) return

    const data = new FormData()
    data.set("csrf_token", csrfToken())
    data.set("account_id", String(this.currentUser.id))
    data.set("tool", this.tool)
    for (const [key, count] of Object.entries(this.buffer)) data.set(key, String(count))

    this.resetBuffer()
    // Keep short sessions when a route change, reload or tab close ends practice.
    fetch("/hits.json", {method: "POST", body: data, keepalive: true}).catch(() => {})
  }

  dispose() {
    this.flush()
    this.disposed = true
    if (this.onPageHide) window.removeEventListener("pagehide", this.onPageHide)
    if (this.timerFlushTimeout) {
      window.clearTimeout(this.timerFlushTimeout)
      this.flushTimer(this.lastActivity - this.timerStartedAt)
    }
  }

  flushTimer(activityTime) {
    if (!this.timerUrl) {
      return
    }


    let d = new FormData()
    d.append("csrf_token", csrfToken())

    let sendTime = NoteStats.TIMER_SIZE

    if (activityTime < sendTime / 2) {
      sendTime = activityTime
    }

    sendTime = Math.round(sendTime / 1000)

    if (sendTime < 2) {
      return
    }

    d.append("time_spent", `${sendTime}`)

    fetch(this.timerUrl, {method: "POST", body: d, keepalive: true}).catch(() => {})
  }

  isOutlierTime(timeTaken) {
    if (this.averageHitTime == 0) {
      return false;
    }

    return timeTaken > this.averageHitTime * 10 + 1000;
  }

  normalizeNote(note) {
    return note.replace(/\d+$/, "");
  }
}
