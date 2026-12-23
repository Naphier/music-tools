import {OPEN_PITCHES} from "st/guitar_chords"
import {CHROMATIC_NAMES, NATURAL_NOTES} from "st/note_math_helpers.mjs"

export const FRET_RANGES = {
  all: {label: "Frets 1–12", first: 1, last: 12},
  low: {label: "Frets 1–5", first: 1, last: 5},
  high: {label: "Frets 6–12", first: 6, last: 12},
}

export const GUITAR_ANSWERS = CHROMATIC_NAMES.map((name, pitch) => ({
  pitch, label: name.replaceAll("#", "♯").replaceAll("b", "♭"), natural: NATURAL_NOTES.includes(name),
}))

export function guitarFlashCards({range, naturalsOnly}) {
  const {first, last} = FRET_RANGES[range]
  return OPEN_PITCHES.flatMap((open, string) => Array.from({length: last - first + 1}, (_, index) => {
    const fret = first + index
    return {string, fret, pitch: (open + fret) % 12}
  })).filter(card => !naturalsOnly || GUITAR_ANSWERS[card.pitch].natural)
}

export function nextGuitarCard(cards, previous, random = Math.random) {
  const choices = cards.filter(card => card.string !== previous?.string || card.fret !== previous?.fret)
  return choices[Math.floor(random() * choices.length)] || cards[0]
}
