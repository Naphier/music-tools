import {compileRoutine, formatCountdown, moveTimer, routineFromStorage, routinePosition} from "st/practice_timer"

describe("practice timer", () => {
  const group = {id: 10, rounds: 2}
  const timers = [
    {name: "Scales", minutes: 0, seconds: 2, repeats: 2, group},
    {name: "Rest", minutes: 0, seconds: 1, repeats: 1, group},
    {name: "Song", minutes: 0, seconds: 3, repeats: 1},
  ]

  it("runs per-timer repeats within each group round", () => {
    const plan = compileRoutine(timers)
    expect(plan.total).toBe(13000)
    expect(routinePosition(plan, 2000)).toEqual(jasmine.objectContaining({row: 0, round: 1, repeat: 2}))
    expect(routinePosition(plan, 4000)).toEqual(jasmine.objectContaining({row: 1, round: 1}))
    expect(routinePosition(plan, 5000)).toEqual(jasmine.objectContaining({row: 0, round: 2, repeat: 1}))
    expect(routinePosition(plan, 12600)).toEqual(jasmine.objectContaining({row: 2, deadline: 13000}))
    expect(routinePosition(plan, 13000)).toBeNull()
  })

  it("allows reordering within a repeat group and keeps groups consecutive", () => {
    expect(moveTimer(timers, 0, 1)).toEqual([timers[1], timers[0], timers[2]])
    expect(moveTimer(timers, 2, 1)).toBe(timers)
  })

  it("loads a standalone routine with no repeats configured", () => {
    expect(routineFromStorage([{name: "Scales", duration: 75, chime: 4}])).toEqual([
      {id: 1, name: "Scales", minutes: 1, seconds: 15, repeats: 1, chime: 4},
    ])
  })

  it("rejects a timer with zero duration", () => {
    expect(compileRoutine([{minutes: 0, seconds: 0, repeats: 1}])).toEqual({invalidRow: 0})
  })

  it("rounds up until expiry and clamps negative time", () => {
    expect(formatCountdown(60001)).toBe("1:01")
    expect(formatCountdown(-1)).toBe("0:00")
  })
})
