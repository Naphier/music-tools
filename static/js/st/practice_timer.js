export function formatCountdown(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

export function compileRoutine(timers) {
  const segments = []
  let total = 0
  for (let index = 0; index < timers.length;) {
    const group = timers[index].group
    let end = index + 1
    while (group && timers[end]?.group?.id === group.id) end++
    for (let round = 1; round <= (group?.rounds ?? 1); round++) {
      for (let row = index; row < end; row++) {
        const timer = timers[row]
        const duration = (Number(timer.minutes) * 60 + Number(timer.seconds)) * 1000
        if (!duration) return {invalidRow: row}
        const start = total
        total += duration * Number(timer.repeats)
        segments.push({row, round, start, end: total, duration})
      }
    }
    index = end
  }
  return {segments, total}
}

export function routinePosition({segments, total}, elapsed) {
  if (elapsed >= total) return null
  let low = 0
  let high = segments.length - 1
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (elapsed < segments[middle].end) high = middle
    else low = middle + 1
  }
  const segment = segments[low]
  const offset = elapsed - segment.start
  const end = segment.start + (Math.floor(offset / segment.duration) + 1) * segment.duration
  return {...segment, repeat: Math.floor(offset / segment.duration) + 1, deadline: end}
}

export function moveTimer(timers, from, to) {
  if (to < 0 || to >= timers.length || from === to) return timers
  const reordered = [...timers]
  reordered.splice(to, 0, ...reordered.splice(from, 1))
  const lastRow = new Map()
  for (const [index, timer] of reordered.entries()) {
    const id = timer.group?.id
    if (!id) continue
    if (lastRow.has(id) && lastRow.get(id) !== index - 1) return timers
    lastRow.set(id, index)
  }
  return reordered
}

export function routineFromStorage(value) {
  if (!Array.isArray(value) || !value.length) return null
  const groups = new Map()
  const timers = value.map((timer, index) => {
    if (!timer || typeof timer.name !== "string") return null
    if ([timer.minutes, timer.seconds, timer.repeats].includes("")) return null
    const duration = Number(timer.duration)
    const minutes = Number(timer.minutes ?? Math.floor(duration / 60))
    const seconds = Number(timer.seconds ?? duration % 60)
    const repeats = Number(timer.repeats ?? 1)
    const chime = Number(timer.chime ?? 1)
    if (![minutes, seconds, repeats, chime].every(Number.isInteger) ||
      minutes < 0 || minutes > 120 || seconds < 0 || seconds > 59 ||
      repeats < 1 || repeats > 99 || chime < 0 || chime > 10) return null
    const result = {id: index + 1, name: timer.name, minutes, seconds, repeats, chime}
    if (timer.group) {
      const {id, rounds} = timer.group
      const previous = groups.get(id)
      if (typeof id !== "number" || !Number.isInteger(rounds) || rounds < 2 || rounds > 99 ||
        (previous && (previous.index !== index - 1 || previous.rounds !== rounds))) return null
      groups.set(id, {index, rounds})
      result.group = {id, rounds}
    }
    return result
  })
  return timers.every(Boolean) ? timers : null
}

const storageKey = "music-tools.interval-routines"

export function readRoutines() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey))
    const routines = new Map()
    for (const [name, timers] of stored?.routines ?? []) {
      const normalized = routineFromStorage(timers)
      if (typeof name === "string" && name && normalized) routines.set(name, normalized)
    }
    // Standalone routines are visible when the apps share the same browser origin.
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (!key?.startsWith("routine_") || routines.has(key.slice(8))) continue
      try {
        const normalized = routineFromStorage(JSON.parse(localStorage.getItem(key)))
        if (normalized) routines.set(key.slice(8), normalized)
      } catch {
        // Skip malformed legacy entries independently.
      }
    }
    for (const name of stored?.deleted ?? []) routines.delete(name)
    return {routines, selected: stored?.selected ?? localStorage.getItem("last_used_routine") ?? "",
      deleted: stored?.deleted ?? []}
  } catch {
    return {routines: new Map(), selected: "", deleted: []}
  }
}

export function writeRoutines(routines, selected, deleted) {
  localStorage.setItem(storageKey, JSON.stringify({routines: [...routines], selected, deleted}))
}
