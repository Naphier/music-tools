import {GUITAR_ANSWERS, guitarFlashCards, nextGuitarCard} from "st/guitar_flash_cards"

describe("Guitar flash cards", () => {
  it("covers all six strings and twelve frets in standard tuning", () => {
    const cards = guitarFlashCards({range: "all", naturalsOnly: false})
    expect(cards.length).toBe(72)
    expect(new Set(cards.map(({string, fret}) => `${string}:${fret}`)).size).toBe(72)
    expect(cards.find(({string, fret}) => string === 0 && fret === 1).pitch).toBe(5)
    expect(cards.find(({string, fret}) => string === 4 && fret === 3).pitch).toBe(2)
    expect(cards.find(({string, fret}) => string === 5 && fret === 12).pitch).toBe(4)
    expect(GUITAR_ANSWERS[6].label).toBe("F♯/G♭")
  })

  it("filters the fret range and natural notes independently", () => {
    const low = guitarFlashCards({range: "low", naturalsOnly: false})
    expect(low.length).toBe(30)
    expect(low.every(({fret}) => fret >= 1 && fret <= 5)).toBeTrue()
    const high = guitarFlashCards({range: "high", naturalsOnly: true})
    expect(high.length).toBeGreaterThan(0)
    expect(high.every(({fret, pitch}) => fret >= 6 && fret <= 12 && GUITAR_ANSWERS[pitch].natural)).toBeTrue()
  })

  it("chooses a new position even if the random draw repeats", () => {
    const cards = guitarFlashCards({range: "low", naturalsOnly: true})
    const first = nextGuitarCard(cards, null, () => 0)
    expect(nextGuitarCard(cards, {...first}, () => 0)).toBe(cards[1])
  })
})
