import * as React from "react"
import {renderToStaticMarkup} from "react-dom/server"
import {searchChords} from "st/chord_reference"
import {OPEN_PITCHES, guitarChordVoicings, noteClass, assignFingers} from "st/guitar_chords"
import Header from "st/components/header"
import ThemePicker from "st/components/theme_picker"
import MidiButton from "st/components/midi_button"
import ChordDiagram from "st/components/chord_diagram"
import ChordLabPage from "st/components/pages/chord_lab_page"
import GuitarFretboard from "st/components/guitar_fretboard"

function elements(node) {
  if (!node || typeof node !== "object") return []
  return [node, ...[node.props?.children].flat(Infinity).flatMap(elements)]
}

describe("Guitar chord diagrams and voicings", () => {
  it("provides a complete guitar diagram for every flash card triad and inversion", () => {
    for (const [quality, intervals] of [["major", [0, 4, 7]], ["minor", [0, 3, 7]], ["diminished", [0, 3, 6]]]) {
      const names = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
      for (const [root, name] of names.entries()) {
        const notes = intervals.map(interval => names[(root + interval) % 12])
        for (const bass of notes) {
          const [shape] = guitarChordVoicings(notes, 1, bass)
          const pitches = (shape?.frets ?? []).flatMap((fret, string) => fret === null ? [] : [OPEN_PITCHES[string] + fret])
          expect([...new Set(pitches.map(pitch => pitch % 12))].sort()).withContext(`${name} ${quality} / ${bass}`).toEqual(notes.map(noteClass).sort())
          expect(Math.min(...pitches) % 12).toBe(noteClass(bass))
        }
      }
    }
  })

  it("offers familiar C, G and D fingerings before moveable shapes", () => {
    for (const [symbol, frets] of [["C", [null, 3, 2, 0, 1, 0]], ["G", [3, 2, 0, 0, 0, 3]], ["D", [null, null, 0, 2, 3, 2]]]) {
      const shape = guitarChordVoicings(searchChords(symbol)[0].notes)[0]
      expect(shape.frets).toEqual(frets)
      expect(shape.fingers.filter(Boolean).length).toBe(frets.filter(fret => fret > 0).length)
    }
  })

  it("offers the common A7 and Dm7 jazz grips in the default results", () => {
    for (const [symbol, frets] of [["A7", [5, null, 5, 6, 5, null]], ["Dm7", [null, 5, null, 5, 6, 5]]]) {
      const voicing = guitarChordVoicings(searchChords(symbol)[0].notes)
        .find(shape => shape.frets.join(",") === frets.join(","))
      expect(voicing?.category).withContext(symbol).toBe("Common")
      expect(voicing?.omittedFifth).withContext(symbol).toBeFalse()
    }
  })

  it("includes three drop 2 and two drop 3 grips for every supported seventh and inversion", () => {
    for (const suffix of ["7", "maj7", "m7", "m7b5", "dim7"]) {
      for (const root of ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]) {
        const {notes} = searchChords(root + suffix)[0]
        const defaultDrops = guitarChordVoicings(notes).map(shape => shape.drop)
        expect(defaultDrops).toEqual(jasmine.arrayContaining([2, 3]))
        for (const bass of notes) {
          const drops = guitarChordVoicings(notes, 24, bass).filter(shape => shape.drop)
          expect(drops.map(shape => shape.drop).sort()).withContext(root + suffix + "/" + bass).toEqual([2, 2, 2, 3, 3])
          for (const shape of drops) {
            const pitches = shape.frets.flatMap((fret, index) => fret === null ? [] : [OPEN_PITCHES[index] + fret])
            expect(pitches.length).toBe(4)
            expect(pitches[0] % 12).toBe(noteClass(bass))
            expect(pitches.map(pitch => pitch % 12).sort()).toEqual(notes.map(noteClass).sort())
            const closed = [pitches[0] + 12, ...pitches.slice(1)].sort((a, b) => a - b)
            expect(closed.indexOf(pitches[0] + 12)).toBe(4 - shape.drop)
            expect(shape.fingers).not.toBeNull()
            expect(Math.max(...shape.frets)).toBeLessThanOrEqual(15)
          }
        }
      }
    }
  })

  it("keeps defining tones, permits only flagged natural-fifth omissions, and retains root bass", () => {
    const chords = ["major", "minor", "seventh", "suspended", "diminished", "augmented", "ninth"].flatMap(searchChords)
    for (const chord of chords) {
      const shapes = guitarChordVoicings(chord.notes)
      const expected = [...new Set(chord.notes.map(noteClass))].sort()
      for (const shape of shapes) {
        const pitches = shape.frets.flatMap((fret, i) => fret === null ? [] : [OPEN_PITCHES[i] + fret])
        const fifth = (noteClass(chord.notes[0]) + 7) % 12
        if (shape.omittedFifth) {
          expect(expected).toContain(fifth)
          expect(expected.length).toBeGreaterThanOrEqual(4)
        }
        expect([...new Set(pitches.map(pitch => pitch % 12))].sort()).withContext(chord.symbol)
          .toEqual(shape.omittedFifth ? expected.filter(note => note !== fifth) : expected)
        expect(Math.min(...pitches) % 12).toBe(noteClass(chord.notes[0]))
        expect(shape.frets.every(fret => fret === null || (fret >= 0 && fret <= (shape.drop ? 15 : 12)))).toBeTrue()
      }
    }
  })

  it("handles double accidentals and rejects invalid notes without inventing shapes", () => {
    expect(noteClass("B♭♭")).toBe(9)
    expect(guitarChordVoicings(["not a note", "E", "G"])).toEqual([])
    expect(guitarChordVoicings(["C", "E"])).toEqual([])
    const chord = searchChords("Ebdim7")[0]
    expect(guitarChordVoicings(chord.notes).length).toBeGreaterThan(0)
    expect(assignFingers([1, 2, 3, 4, 5, 6])).toBeNull()
  })

  it("renders open/muted labels, finger numbers, barres and high fret positions accessibly", () => {
    const shape = guitarChordVoicings(searchChords("F")[0].notes)[0]
    const markup = renderToStaticMarkup(<ChordDiagram {...shape} name="F" />)
    expect(markup).toContain('role="img"')
    expect(markup).toContain("finger 1")
    expect(markup).toContain('stroke-linecap="round"')
    const high = renderToStaticMarkup(<ChordDiagram frets={[null, 10, 12, 12, 12, 10]} name="G" />)
    expect(high).toContain(">12</text>")
    expect(high).toContain("Low E muted")
    const open = renderToStaticMarkup(<ChordDiagram frets={[null, 3, 2, 0, 1, 0]} name="C" />)
    expect(open).toContain("High E open")
  })
})

describe("Visual guitar input", () => {
  it("connects fretboard changes to identification without losing piano input", () => {
    const page = new ChordLabPage({})
    page.setState = update => Object.assign(page.state, typeof update === "function" ? update(page.state) : update)
    const board = elements(page.render()).find(node => node.type === GuitarFretboard)
    board.props.onChange([null, 3, 2, 0, 1, 0])
    expect(page.state.frets).toEqual([null, 3, 2, 0, 1, 0])
    expect(elements(page.render()).some(node => node.type === "button" && node.props.role === "tab" && node.props["aria-selected"] === true)).toBeTrue()
    expect(page.state.pianoNotes).toEqual([])
  })
})


describe("Sidebar navigation", () => {
  it("starts open on desktop, keeps appearance in the sidebar, and keeps MIDI available when navigation closes", () => {
    const header = new Header({})
    header.setState = update => Object.assign(header.state, update)
    const nodes = () => elements(header.render())
    expect(header.state.menuOpen).toBeTrue()
    const sidebar = nodes().find(node => node.type === "aside")
    expect(elements(sidebar).some(node => node.type === ThemePicker && !node.props.inline)).toBeTrue()
    expect(elements(sidebar).filter(node => node.type === "h3").map(node => node.props.children)).toEqual(["Training", "Practice", "Reference"])
    const nav = elements(sidebar).find(node => node.type === "nav")
    expect(elements(nav).some(node => node.type === ThemePicker)).toBeTrue()
    expect(elements(nav).some(node => node.type === MidiButton)).toBeFalse()
    expect(elements(sidebar).some(node => node.props?.["aria-label"] === "Guide")).toBeTrue()
    expect(elements(sidebar).some(node => node.props?.to === "/feedback")).toBeTrue()
    expect(elements(sidebar).filter(node => node.type === MidiButton).length).toBe(0)
    expect(nodes().filter(node => node.type === MidiButton).length).toBe(1)
    expect(nodes().some(node => node.props?.children === "Your music workspace")).toBeFalse()
    nodes().find(node => node.props?.["aria-label"] === "Close navigation" && node.props["aria-controls"]).props.onClick()
    expect(header.state.menuOpen).toBeFalse()
    const rail = nodes().find(node => node.type === "aside")
    const scales = elements(rail).find(node => node.props?.to === "/scales")
    expect(scales.props["aria-label"]).toBe("Scales")
    expect(scales.props.title).toBe("Scales")
    expect(scales.props.children[1]).toBe(false)
    expect(nodes().filter(node => node.type === MidiButton).length).toBe(1)
    nodes().find(node => node.props?.["aria-label"] === "Open navigation").props.onClick()
    expect(header.state.menuOpen).toBeTrue()
  })
})
