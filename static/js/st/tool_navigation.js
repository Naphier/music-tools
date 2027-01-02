const navigationGroups = [
  ["Training", [
    ["/staff", "Staff", "keyboard"],
    ["/ear-training", "Ear", "ear"],
    ["/flash-cards", "Flash Cards", "cards"],
    ["/play-along", "Play Along", "play"],
  ]],
  ["Practice", [
    ["/drum-machine", "Drum Machine", "grid"],
    ["/piano-synth", "Piano Synthesizer", "waveform"],
    ["/chord-sheet", "Chord Sheet", "sheet"],
    ["/guitar-tab", "Guitar Tab", "tab", "guitarTab"],
  ]],
  ["Reference", [
    ["/scales", "Scales", "frets"],
    ["/chord-lab", "Chord Lab", "lab"],
    ["/chord-reference", "Chord Reference", "book"],
  ]],
]

export function availableToolGroups(features) {
  return navigationGroups.map(([title, links]) => [
    title, links.filter(([, , , feature]) => !feature || features?.[feature] === true),
  ])
}
