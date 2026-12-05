import * as React from "react"
import {ActionIcon, IconTimer} from "st/components/control_icons"
import Toast from "st/components/toast"
import {
  compileRoutine, formatCountdown, moveTimer, readRoutines, routineFromStorage, routinePosition, writeRoutines,
} from "st/practice_timer"
import styles from "./practice_timer.module.css"

const makeTimer = (id, minutes = 1) => ({id, name: "", minutes, seconds: 0, repeats: 1, chime: 1})
const timerLabel = (timer, index) => timer.name.trim() || `Timer ${index + 1}`

function IconButton({label, icon, children, ...props}) {
  return <button type="button" aria-label={label} title={label} {...props}>
    {icon ? <ActionIcon name={icon} size={17} /> : <span aria-hidden="true">{children}</span>}
  </button>
}

function TimerNumber({label, value, min, max, onChange}) {
  return <label>{label}<input type="number" required min={min} max={max} value={value}
    onChange={event => onChange(event.target.value)} /></label>
}

export default class PracticeTimer extends React.Component {
  constructor(props) {
    super(props)
    const saved = readRoutines()
    const timers = saved.routines.get(saved.selected) ?? [makeTimer(1, 5)]
    this.nextId = Math.max(...timers.flatMap(timer => [timer.id, timer.group?.id ?? 0])) + 1
    this.state = {...saved, timers, open: false, elapsed: 0, startedAt: null, plan: null}
  }

  toggleButton = React.createRef()
  panel = React.createRef()
  startButton = React.createRef()
  sounds = new Map()

  componentDidMount() {
    document.addEventListener("visibilitychange", this.checkClock)
  }

  componentWillUnmount() {
    document.removeEventListener("visibilitychange", this.checkClock)
    clearInterval(this.clock)
    this.audio?.close().catch(() => {})
  }

  unlockAudio() {
    if (!window.AudioContext) return
    this.audio ??= new AudioContext()
    this.audio.resume().catch(() => {})
  }

  loadChime(number) {
    if (!this.audio || !number) return null
    if (!this.sounds.has(number)) {
      const file = `Alarm${String(number).padStart(2, "0")}.mp3`
      const load = fetch(`/static/audio/interval-timer/${file}`).then(response => {
        if (!response.ok) throw new Error("Chime unavailable")
        return response.arrayBuffer()
      }).then(bytes => this.audio.decodeAudioData(bytes)).catch(() => {
        this.sounds.delete(number)
        return null
      })
      this.sounds.set(number, load)
    }
    return this.sounds.get(number)
  }

  async playChime(number) {
    const request = this.chimeRequest = {}
    const buffer = await this.loadChime(number)
    if (request !== this.chimeRequest || !buffer || this.audio.state !== "running") return
    this.stopChime()
    const source = this.audio.createBufferSource()
    source.buffer = buffer
    source.connect(this.audio.destination)
    source.start()
    this.playingChime = source
    source.onended = () => {
      if (this.playingChime === source) this.playingChime = null
    }
  }

  stopChime() {
    this.chimeRequest = null
    this.playingChime?.stop()
    this.playingChime = null
  }

  notify = message => this.setState(state => ({message, notificationId: (state.notificationId ?? 0) + 1}))

  checkClock = () => this.tick()

  tick = (pause = false) => {
    const {plan, startedAt, elapsed, timers} = this.state
    if (startedAt === null) return
    const nextElapsed = Math.min(plan.total, performance.now() - startedAt)
    const previous = routinePosition(plan, elapsed)
    const next = routinePosition(plan, nextElapsed)
    if (nextElapsed >= previous.deadline) {
      // After a throttled tab wakes, announce and play only the latest boundary.
      const completed = routinePosition(plan, (next?.deadline ?? plan.total) - (next?.duration ?? 0) - 1)
      this.playChime(timers[completed.row].chime)
      this.notify(next
        ? `${timerLabel(timers[completed.row], completed.row)} complete. ${timerLabel(timers[next.row], next.row)} started.`
        : "Practice routine complete.")
    }
    if (pause || !next) clearInterval(this.clock)
    this.setState({elapsed: nextElapsed, startedAt: pause || !next ? null : startedAt})
  }

  runFrom = elapsed => {
    clearInterval(this.clock)
    this.setState({elapsed, startedAt: performance.now() - elapsed})
    this.clock = setInterval(this.tick, 100)
  }

  start = event => {
    event.preventDefault()
    const {timers, dialog, groupForm} = this.state
    if (dialog || groupForm) return
    const plan = compileRoutine(timers)
    if (plan.invalidRow != null) {
      this.setState({error: `${timerLabel(timers[plan.invalidRow], plan.invalidRow)} needs at least one second.`})
      return
    }
    this.unlockAudio()
    for (const {chime} of timers) this.loadChime(chime)
    this.setState({plan, error: null, message: null})
    this.runFrom(0)
  }

  reset = () => {
    clearInterval(this.clock)
    this.stopChime()
    this.setState({plan: null, startedAt: null, elapsed: 0, message: null},
      () => this.startButton.current?.focus())
  }

  closePanel = () => this.setState({open: false, dialog: null, groupForm: null, storageError: null},
    () => this.toggleButton.current.focus())

  updateTimers = timers => this.setState({timers, plan: null, elapsed: 0, error: null})

  updateTimer = (index, change) => {
    const {timers} = this.state
    this.updateTimers(timers.map((timer, row) => row === index ? {...timer, ...change} : timer))
  }

  removeTimer = index => {
    const {timers} = this.state
    const group = timers[index].group
    const remaining = timers.filter((_, row) => row !== index)
    if (group && remaining.filter(timer => timer.group?.id === group.id).length === 1) {
      this.updateTimers(remaining.map(timer => timer.group?.id === group.id ? {...timer, group: null} : timer))
    } else {
      this.updateTimers(remaining)
    }
  }

  reorder = (from, to) => {
    const {timers} = this.state
    const reordered = moveTimer(timers, from, to)
    if (reordered !== timers) this.updateTimers(reordered)
  }

  changeGroup = event => {
    event.preventDefault()
    const {timers, groupForm} = this.state
    const {first, last, rounds, id} = groupForm
    if (first >= last || timers.slice(first, last + 1).some(timer => timer.group && timer.group.id !== id)) {
      this.setState({groupForm: {...groupForm, error: "Choose at least two consecutive timers outside other groups."}})
      return
    }
    const group = {id: id ?? this.nextId++, rounds: Number(rounds)}
    this.updateTimers(timers.map((timer, index) => {
      if (index >= first && index <= last) return {...timer, group}
      return timer.group?.id === id && id != null ? {...timer, group: null} : timer
    }))
    this.setState({groupForm: null})
  }

  persist(routines, selected, deleted, message) {
    try {
      writeRoutines(routines, selected, deleted)
      this.setState({routines, selected, deleted, dialog: null, storageError: null})
      if (message) this.notify(message)
      return true
    } catch {
      this.setState({storageError: "Browser storage is unavailable. Your current routine is still in the editor."})
      return false
    }
  }

  saveRoutine = event => {
    event.preventDefault()
    const {timers, routines, deleted, dialog} = this.state
    const name = dialog.name.trim()
    if (!name) {
      this.setState({storageError: "Enter a routine name."})
      return
    }
    if (!routineFromStorage(timers) || compileRoutine(timers).invalidRow != null) {
      this.setState({storageError: "Check that every timer has a valid duration and repeat count."})
      return
    }
    const next = new Map(routines).set(name, timers)
    this.persist(next, name, deleted.filter(value => value !== name), `Saved “${name}”.`)
  }

  loadRoutine = name => {
    const {routines, deleted} = this.state
    const timers = routines.get(name) ?? [makeTimer(this.nextId++, 5)]
    this.updateTimers(timers)
    this.nextId = Math.max(this.nextId, ...timers.flatMap(timer => [timer.id + 1, (timer.group?.id ?? 0) + 1]))
    this.setState({selected: name, groupForm: null, dialog: null})
    this.persist(routines, name, deleted, name ? `Loaded “${name}”.` : null)
  }

  deleteRoutine = () => {
    const {routines, deleted, selected} = this.state
    const next = new Map(routines)
    next.delete(selected)
    this.persist(next, "", [...deleted, selected], `Deleted “${selected}”.`)
  }

  renderGroupForm() {
    const {groupForm, timers} = this.state
    if (!groupForm) return null
    const options = timers.map((timer, index) =>
      <option key={timer.id} value={index}>{index + 1}. {timerLabel(timer, index)}</option>)
    return <form className={styles.subform} onSubmit={this.changeGroup}>
      <strong>{groupForm.id ? "Edit repeat group" : "New repeat group"}</strong>
      <div className={styles.groupFields}>
        {[["First timer", "first"], ["Last timer", "last"]].map(([label, key]) => <label key={key}>{label}
          <select aria-label={label} value={groupForm[key]} onChange={event => this.setState({
            groupForm: {...groupForm, [key]: Number(event.target.value), error: null},
          })}>{options}</select>
        </label>)}
        <TimerNumber label="Rounds" min={2} max={99} value={groupForm.rounds}
          onChange={rounds => this.setState({groupForm: {...groupForm, rounds}})} />
      </div>
      {groupForm.error && <p role="alert">{groupForm.error}</p>}
      <div className={styles.actions}>
        <button type="submit">Apply group</button>
        <button type="button" onClick={() => this.setState({groupForm: null})}>Cancel</button>
      </div>
    </form>
  }

  renderTimer(timer, index) {
    const {timers} = this.state
    const label = timerLabel(timer, index)
    const previous = adjacentPosition(timers, index, -1)
    const next = adjacentPosition(timers, index, 1)
    return <div className={styles.timerRow} key={timer.id}
      onDragOver={event => {
        if (this.draggedRow != null) event.preventDefault()
      }}
      onDrop={event => {
        if (this.draggedRow == null) return
        event.preventDefault()
        this.reorder(this.draggedRow, index)
        this.draggedRow = null
      }}>
      <div className={styles.timerHeader}>
        <span draggable={!this.state.dialog && !this.state.groupForm} className={styles.handle} title="Drag to reorder" aria-hidden="true"
          onDragStart={event => {
            this.draggedRow = index
            event.dataTransfer.effectAllowed = "move"
            event.dataTransfer.setData("text/plain", String(index))
          }} onDragEnd={() => { this.draggedRow = null }}>⠿</span>
        <input type="text" className={styles.timerName} aria-label={`Timer ${index + 1} name`} value={timer.name}
          placeholder={`Timer ${index + 1}`} onChange={event => this.updateTimer(index, {name: event.target.value})} />
        <div className={styles.actions}>
          <IconButton label={`Move ${label} up`} disabled={previous === index}
            onClick={() => this.reorder(index, previous)}>↑</IconButton>
          <IconButton label={`Move ${label} down`} disabled={next === index}
            onClick={() => this.reorder(index, next)}>↓</IconButton>
          <IconButton label={`Remove ${label}`} icon="trash" disabled={timers.length === 1}
            onClick={() => this.removeTimer(index)} />
        </div>
      </div>
      <div className={styles.fields}>
        {[["Min", "minutes", 0, 120], ["Sec", "seconds", 0, 59], ["Repeats", "repeats", 1, 99]].map(
          ([fieldLabel, field, min, max]) => <TimerNumber key={field} label={fieldLabel}
            min={min} max={max} value={timer[field]} onChange={value => this.updateTimer(index, {[field]: value})} />
        )}
        <label>Chime<select aria-label="Chime" value={timer.chime} onChange={event => this.updateTimer(index, {chime: Number(event.target.value)})}>
          <option value={0}>Silent</option>
          {Array.from({length: 10}, (_, i) => <option key={i} value={i + 1}>Chime {i + 1}</option>)}
        </select></label>
        <IconButton label={`Preview chime for ${label}`} icon="volume" disabled={!timer.chime}
          onClick={() => { this.unlockAudio(); this.playChime(timer.chime) }} />
      </div>
    </div>
  }

  renderRows(renderTimer) {
    const {timers, plan} = this.state
    const rows = []
    for (let index = 0; index < timers.length;) {
      const group = timers[index].group
      if (!group) {
        rows.push(renderTimer(timers[index], index))
        index++
        continue
      }
      const first = index
      const members = []
      while (timers[index]?.group?.id === group.id) {
        members.push(renderTimer(timers[index], index))
        index++
      }
      rows.push(<div className={styles.repeatGroup} key={`group-${group.id}`}>
        <div className={styles.groupHeader}>
          <strong>Repeat group · {group.rounds} rounds</strong>
          {!plan && <div className={styles.actions}>
            <button type="button" onClick={() => this.setState({
              groupForm: {id: group.id, first, last: first + members.length - 1, rounds: group.rounds},
            })}>Edit</button>
            <IconButton label="Remove repeat group" icon="trash" onClick={() => this.updateTimers(
              timers.map(timer => timer.group?.id === group.id ? {...timer, group: null} : timer)
            )} />
          </div>}
        </div>
        {members}
      </div>)
    }
    return rows
  }

  renderProgress(position) {
    const {plan, elapsed} = this.state
    const durations = timersProgress(plan, elapsed, this.state.timers.length)
    return this.renderRows((timer, index) => {
      const active = position?.row === index
      const {spent, total} = durations[index]
      const complete = spent >= total
      const label = timerLabel(timer, index)
      return <div key={timer.id} className={styles.timerRow} aria-current={active || undefined}>
        <div className={styles.progressHeader}>
          <strong>{label}</strong>
          <span>{complete ? "✓ Complete" : active && Number(timer.repeats) > 1 ? `Repeat ${position.repeat}/${timer.repeats}` : ""}</span>
        </div>
        <progress aria-label={`${label} progress`} max={total} value={spent} />
      </div>
    })
  }

  render() {
    const {open, startedAt, elapsed, plan, timers, routines, selected, dialog,
      groupForm, error, storageError, message, notificationId} = this.state
    const position = plan ? routinePosition(plan, elapsed) : null
    const running = startedAt !== null
    const countdown = position ? position.deadline - elapsed : 0
    const draft = plan ?? compileRoutine(timers)
    const remaining = formatCountdown(countdown)
    const timerTitle = position ? `Practice timer · ${remaining}` : "Practice timer"
    const launcherLabel = position ? `Practice timer, ${remaining} remaining` : "Practice timer"

    return <>
      <button type="button" className={styles.launcher} ref={this.toggleButton}
        title={timerTitle} aria-label={launcherLabel} aria-expanded={open} aria-controls="practice-timer-panel"
        onClick={() => open ? this.closePanel() : this.setState({open: true}, () => this.panel.current.focus())}>
        <IconTimer width={22} />
      </button>
      <aside id="practice-timer-panel" hidden={!open} className={styles.panel}
        aria-labelledby="practice-timer-heading" ref={this.panel} tabIndex={-1}
        onKeyDown={event => {
          if (event.key !== "Escape") return
          event.stopPropagation()
          if (dialog || groupForm) this.setState({dialog: null, groupForm: null, storageError: null})
          else this.closePanel()
        }}>
        <div className={styles.heading}>
          <h2 id="practice-timer-heading">Practice timer</h2>
          <button type="button" onClick={this.closePanel}>Close</button>
        </div>
        <div className={styles.routineBar}>
          <label>Routine<select aria-label="Routine" value={selected} disabled={Boolean(plan || dialog)}
            onChange={event => this.loadRoutine(event.target.value)}>
            <option value="">New routine</option>
            {[...routines.keys()].sort((a, b) => a.localeCompare(b)).map(name =>
              <option key={name} value={name}>{name}</option>)}
          </select></label>
          <IconButton label="Save routine" icon="save" disabled={Boolean(plan || dialog)}
            onClick={() => this.setState({dialog: {type: "save", name: selected}, groupForm: null, storageError: null})} />
          <IconButton label="Delete saved routine" icon="trash" disabled={!selected || Boolean(plan || dialog)}
            onClick={() => this.setState({dialog: {type: "delete"}, groupForm: null, storageError: null})} />
        </div>
        {dialog?.type === "save" && <form className={styles.subform} onSubmit={this.saveRoutine}>
          <label>Routine name<input type="text" autoFocus required maxLength={100} value={dialog.name}
            onChange={event => this.setState({dialog: {...dialog, name: event.target.value}, storageError: null})} /></label>
          <div className={styles.actions}>
            <button type="submit">{routines.has(dialog.name.trim()) ? "Update routine" : "Save routine"}</button>
            <button type="button" onClick={() => this.setState({dialog: null, storageError: null})}>Cancel</button>
          </div>
        </form>}
        {dialog?.type === "delete" && <div className={styles.subform}>
          <strong>Delete “{selected}”?</strong>
          <div className={styles.actions}>
            <button type="button" onClick={this.deleteRoutine}>Delete routine</button>
            <button type="button" autoFocus onClick={() => this.setState({dialog: null, storageError: null})}>Cancel</button>
          </div>
        </div>}
        {storageError && <p role="alert">{storageError}</p>}
        {!plan && this.renderGroupForm()}
        <div className={styles.summary}>
          <div>
            <div className={styles.countdown} role="timer">{formatCountdown(plan ? countdown : draft.total ?? 0)}</div>
            <div>{position ? <>{timerLabel(timers[position.row], position.row)}
              {timers[position.row].group && ` · Round ${position.round}/${timers[position.row].group.rounds}`}
              {!running && " · Paused"}</> : plan ? "Routine complete" : "Routine duration"}</div>
          </div>
          <div className={styles.actions}>
            {position && <button type="button" onClick={() => running ? this.tick(true) : this.runFrom(elapsed)}>
              {running ? "Pause" : "Resume"}
            </button>}
            {plan && <button type="button" onClick={this.reset}>{position ? "Stop" : "Edit routine"}</button>}
            {!position && <button type="submit" form="practice-timer-start" ref={this.startButton}
              disabled={Boolean(dialog || groupForm)}>{plan ? "Start again" : "Start"}</button>}
          </div>
          {plan && <progress aria-label="Routine progress" max={plan.total} value={elapsed} />}
        </div>
        {error && <p role="alert">{error}</p>}
        {plan ? <div className={styles.rows}>{this.renderProgress(position)}</div> : <>
          <form id="practice-timer-start" onSubmit={this.start} className={styles.rows}>
            <fieldset disabled={Boolean(dialog || groupForm)} className={styles.rows}>
              {this.renderRows((timer, index) => this.renderTimer(timer, index))}
            </fieldset>
          </form>
          <div className={styles.actions}>
            <button type="button" disabled={Boolean(dialog || groupForm)}
              onClick={() => this.updateTimers([...timers, makeTimer(this.nextId++)])}>Add timer</button>
            <button type="button" disabled={timers.length < 2 || Boolean(dialog || groupForm)}
              onClick={() => this.setState({groupForm: {first: 0, last: 1, rounds: 2}})}>Add repeat group</button>
          </div>
        </>}
        {plan && !position && <form id="practice-timer-start" onSubmit={this.start} />}
      </aside>
      <div className={styles.notification}>
        <Toast message={message} notificationId={notificationId} onDismiss={() => this.setState({message: null})} />
      </div>
    </>
  }
}

function timersProgress(plan, elapsed, count) {
  const rows = Array.from({length: count}, () => ({total: 0, spent: 0}))
  for (const segment of plan.segments) {
    const duration = segment.end - segment.start
    rows[segment.row].total += duration
    rows[segment.row].spent += Math.min(duration, Math.max(0, elapsed - segment.start))
  }
  return rows
}

// A keyboard move can cross a whole group when a one-row move would split it.
function adjacentPosition(timers, index, direction) {
  for (let target = index + direction; target >= 0 && target < timers.length; target += direction) {
    if (moveTimer(timers, index, target) !== timers) return target
  }
  return index
}
