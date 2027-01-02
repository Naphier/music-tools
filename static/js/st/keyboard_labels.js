import {createContext} from "react"
import {MIDDLE_C_PITCH, OCTAVE_SIZE} from "st/music"

export const DEFAULT_MIDDLE_C_OCTAVE = 4
export const MIDDLE_C_OPTIONS = [
  {value: 5, name: "Middle C = C5 (MIDI notation)"},
  {value: 4, name: "Middle C = C4 (Standard)"},
  {value: 3, name: "Middle C = C3 (Yamaha Standard)"},
]
export const MiddleCOctaveContext = createContext(DEFAULT_MIDDLE_C_OCTAVE)

// The app uses C5 internally for MIDI pitch 60. Offset labels only.
export function keyboardOctaveOffset(middleCOctave) {
  return middleCOctave - Math.floor(MIDDLE_C_PITCH / OCTAVE_SIZE)
}
