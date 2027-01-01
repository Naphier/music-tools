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

function importLegacyTab(text) {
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

export function importDriveTab(text, {name, mimeType}) {
  if (mimeType === "application/json" || (!mimeType && /\.json$/i.test(name))) return importLegacyTab(text)

  const invalid = () => new Error("Choose a valid Drive guitar tab.")
  const blocks = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim().split(/\n[ \t]*\n/)
  const title = blocks[0].includes("\n") ? "" : blocks.shift()
  const measures = []
  for (const block of blocks) {
    const lines = block.split("\n")
    if (lines.length !== TAB_LABELS.length) throw invalid()
    const rows = lines.map((line, string) => {
      const row = line.trimEnd()
      if (!row.startsWith(TAB_LABELS[string] + "|") || !row.endsWith("|")) throw invalid()
      return row.slice(2, -1).split("|").map(measure => {
        if (measure.length !== TAB_STEPS * 3) throw invalid()
        return measure.match(/.{3}/g).map(slot => {
          if (slot === "---") return ""
          if (!/^(?:[0-9]--|(?:1[0-9]|2[0-4])-)$/.test(slot)) throw invalid()
          return slot.replace(/-+$/, "")
        })
      })
    })
    if (!rows.every(row => row.length === rows[0].length)) throw invalid()
    if (measures.length + rows[0].length > TAB_LIMIT) throw invalid()
    for (let i = 0; i < rows[0].length; i++) measures.push(rows.map(row => row[i]))
  }
  const tab = {title, measures}
  if (!isTabDraft(tab, isTabFret)) throw invalid()
  return tab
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
