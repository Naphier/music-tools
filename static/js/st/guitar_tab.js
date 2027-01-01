import {STRING_NAMES} from "st/guitar_chords"

export const TAB_STRINGS = [...STRING_NAMES].reverse()
export const TAB_LABELS = ["e", "B", "G", "D", "A", "E"]
export const TAB_STEPS = 8
export const TAB_LIMIT = 64
export const TAB_TITLE_LIMIT = 80

const isDraftFret = fret => typeof fret === "string" && /^[0-9]{0,2}$/.test(fret)
export const isTabFret = fret => isDraftFret(fret) && Number(fret) <= 24

export const blankMeasure = () => TAB_STRINGS.map(() => Array(TAB_STEPS).fill(""))
export const blankTab = () => ({title: "", measures: [blankMeasure()]})

function isTabDraft(data, validateFret) {
  if (typeof data?.title !== "string" || data.title.length > TAB_TITLE_LIMIT ||
    !Array.isArray(data.measures) || !data.measures.length || data.measures.length > TAB_LIMIT) return false

  return data.measures.every(measure => Array.isArray(measure) && measure.length === TAB_STRINGS.length &&
    measure.every(string => Array.isArray(string) && string.length === TAB_STEPS && string.every(validateFret)))
}

export function readTabDraft(data) {
  return isTabDraft(data, isDraftFret) ? data : blankTab()
}

export function exportTabProject({title, measures}) {
  return JSON.stringify({format: "napland-guitar-tab", version: 1, title, measures})
}

export function importTabProject(text) {
  let project
  try {
    project = JSON.parse(text)
  } catch {
    throw new Error("Choose a valid Drive guitar tab.")
  }
  if (project?.format !== "napland-guitar-tab" || project.version !== 1 || !isTabDraft(project, isTabFret)) {
    throw new Error("Choose a valid Drive guitar tab.")
  }
  return {title: project.title, measures: project.measures}
}

export function updateTabFret(draft, measure, string, step, fret) {
  if (!isDraftFret(fret)) return draft
  const measures = draft.measures.slice()
  const rows = measures[measure].slice()
  const slots = rows[string].slice()
  slots[step] = fret
  rows[string] = slots
  measures[measure] = rows
  return {...draft, measures}
}

export function exportTab({title, measures}) {
  const blocks = []
  for (let start = 0; start < measures.length; start += 4) {
    const group = measures.slice(start, start + 4)
    blocks.push(TAB_LABELS.map((label, string) => {
      const rows = group.map(measure => measure[string]
        .map(fret => (fret === "" ? "" : String(Number(fret))).padEnd(3, "-")).join(""))
      return `${label}|${rows.join("|")}|`
    }).join("\n"))
  }
  return [title.trim(), ...blocks].filter(Boolean).join("\n\n") + "\n"
}
