export function practiceRecap(dates, hits, misses) {
  const totalHits = hits.reduce((total, count) => total + Number(count), 0)
  const totalMisses = misses.reduce((total, count) => total + Number(count), 0)
  const attempts = totalHits + totalMisses

  return [
    "My Napland Music Tools practice summary",
    `${dates[0]} to ${dates.at(-1)}`,
    attempts ? `${totalHits} hits · ${totalMisses} misses · ${Math.round(100 * totalHits / attempts)}% accuracy`
      : "No scored practice in this range.",
  ].join("\n")
}
