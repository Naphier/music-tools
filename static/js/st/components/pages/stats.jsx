import * as React from "react"
import classNames from "classnames"
import {LoginRedirect} from "st/components/auth_navigation"
import {setTitle} from "st/globals"
import {practiceRecap} from "st/share_stats"
import Toast from "st/components/toast"

import pageContainerStyles from "../page_container.module.css"
import styles from "./stats.module.css"

import { startOfDay, format as formatDate, addDays, parseISO } from "date-fns"

import {Line} from "react-chartjs-2";

import {
  Chart as ChartJS,
  LinearScale,
  CategoryScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js"

ChartJS.register(LinearScale, CategoryScale, PointElement, LineElement, Tooltip, Legend)

import {getSession} from "st/app"

const trainingTools = [
  {id: "staff", label: "Staff", unit: "Notes"},
  {id: "ear", label: "Ear", unit: "Answers", playback: "Interval playbacks"},
  {id: "flash-cards", label: "Flash Cards", unit: "Answers"},
  {id: "play-along", label: "Play Along", unit: "Notes", playback: "Playback starts"},
]

export default class StatsPage extends React.Component {
  constructor(props) {
    super(props)
    this.state = {tool: "staff", days: 15}
  }

  componentDidMount() {
    this.mounted = true
    setTitle("Stats")

    const session = getSession()

    if (session.currentUser) {
      this.loadStats()
    }
  }

  componentWillUnmount() {
    this.mounted = false
    if (this.request) {
      this.request.abort()
      delete this.request
    }
  }

  async loadStats(tool = this.state.tool) {
    this.request?.abort()
    const request = new AbortController()
    this.request = request
    this.setState({tool, stats: undefined, error_message: undefined, manualRecap: undefined, message: undefined})

    const offset = new Date().getTimezoneOffset()
    try {
      const response = await fetch(`/stats.json?offset=${offset}&tool=${tool}`, {signal: request.signal})
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error("Could not load practice stats")
      if (!request.signal.aborted) {
        this.setState({
          stats: result.stats || [],
          summary: result.summary,
          overview: Array.isArray(result.overview) ? result.overview : [],
        })
      }
    } catch {
      if (!request.signal.aborted) this.setState({error_message: "Could not load practice stats."})
    }
  }

  renderOverview() {
    const counts = new Map(this.state.overview.map(item => [item.tool, item]))
    return <section className={styles.overview} aria-labelledby="training-overview">
      <h2 id="training-overview">Training overview</h2>
      <p>Last 15 days</p>
      <div className={styles.tools}>
        {trainingTools.map(tool => {
          const result = counts.get(tool.id)
          const hits = Number(result?.hits ?? 0)
          const misses = Number(result?.misses ?? 0)
          const total = hits + misses
          return <button key={tool.id} type="button" aria-pressed={this.state.tool === tool.id}
            onClick={() => { if (this.state.tool !== tool.id) this.loadStats(tool.id) }}>
            <strong>{tool.label}</strong>
            <span>{tool.unit} correct: {hits.toLocaleString()} of {total.toLocaleString()}</span>
            {tool.playback && <span>{tool.playback}: {Number(result?.activity ?? 0).toLocaleString()}</span>}
          </button>
        })}
      </div>
    </section>
  }

  dateStops(days=15) {
    let d = startOfDay(new Date())

    let out = []

    for (let i = 0; i < days; i++) {
      out.push(formatDate(d, "yyyy-MM-dd"))
      d = addDays(d, -1)
    }

    out.reverse()
    return out
  }

  async copyRecap(recap) {
    const {tool, days} = this.state
    let message
    let manualRecap
    try {
      await navigator.clipboard.writeText(recap)
      message = "Practice summary copied."
    } catch {
      message = "Could not copy automatically. Select and copy the summary below."
      manualRecap = recap
    }

    if (this.mounted && this.state.tool === tool && this.state.days === days) {
      this.setState(({notificationId = 0}) => ({message, manualRecap, notificationId: notificationId + 1}))
    }
  }

  renderStats() {
    const {days, manualRecap} = this.state
    const stops = this.dateStops(days)

    let statsByDate = {}
    for (let stat of this.state.stats) {
      statsByDate[stat.date] = stat
    }

    let hits = []
    let misses = []

    for (let stop of stops) {
      let s = statsByDate[stop]
      if (s) {
        hits.push(Number(s.hits ?? 0))
        misses.push(Number(s.misses ?? 0))
      } else {
        hits.push(0)
        misses.push(0)
      }
    }

    const chartText = getComputedStyle(document.documentElement).getPropertyValue("--text-muted").trim()
    let options = {
      color: chartText,
      scales: {
        y: {
          stacked: true,
          beginAtZero: true
        }
      }
    }

    let data = {
      labels: stops.map((v, i) => {
        if (i % 2 == 0) { return formatDate(parseISO(v), "M/dd") }
        return ""
      }),
      datasets: [
        {
          label: "Misses",
          data: misses,
          backgroundColor: "rgba(251,145,117,0.1)",
          borderColor: "rgba(251,145,117,0.8)",
        },
        {
          label: "Hits",
          data: hits,
          backgroundColor: "rgba(44,93,255,0.12)",
          borderColor: "#5487ff",
        },
      ]
    }

    const tool = trainingTools.find(item => item.id === this.state.tool)
    const recap = tool.label + "\n" + practiceRecap(stops, hits, misses)

    return <div>
      {this.state.summary && <section className={styles.summary} aria-label="All-time hit statistics">
        <h2>{tool.label} all-time hits</h2>
        <p>Best daily hits: <strong>{Number(this.state.summary.best_daily_hits).toLocaleString()}</strong></p>
        <p>Average hits per active day: <strong>{Number(this.state.summary.average_daily_hits).toLocaleString(undefined, {maximumFractionDigits: 1})}</strong></p>
        <p>Includes all recorded practice days, including days with only misses.</p>
      </section>}
      <div className={styles.daily_heading}>
        <h2>{tool.label} daily stats</h2>
        <div className={styles.daily_actions}>
          <label htmlFor="stats-date-range">Date range</label>
          <select id="stats-date-range" value={days}
            onChange={event => this.setState({days: Number(event.target.value), manualRecap: undefined, message: undefined})}>
            {[7, 15, 30].map(days => <option key={days} value={days}>Last {days} days</option>)}
          </select>
          <button type="button" onClick={() => this.copyRecap(recap)}>Copy summary</button>
        </div>
      </div>
      <div className={styles.chart}>
        <Line data={data} options={options} aria-label={`${tool.label} hits and misses per day`} />
      </div>
      {manualRecap === recap && <div className={styles.share_stats}>
        <label htmlFor="practice-recap">Practice summary</label>
        <textarea id="practice-recap" rows={4} readOnly value={recap} onFocus={event => event.target.select()} />
      </div>}
      <Toast message={this.state.message} notificationId={this.state.notificationId}
        onDismiss={() => this.setState({message: undefined})} />
    </div>
  }

  render() {
    if (!getSession().currentUser) {
      return <LoginRedirect />
    }

    let inside

    if (this.state.stats) {
      inside = this.renderStats()
    } else if (this.state.error_message) {
      inside = <p role="alert">{this.state.error_message} <button type="button" onClick={() => this.loadStats()}>Retry</button></p>
    } else {
      inside = "Loading stats"
    }

    return <div className={classNames(styles.stats_page, pageContainerStyles.page_container)}>
      <h1 className="visually_hidden">Stats</h1>
      {this.state.overview && this.renderOverview()}
      {inside}
    </div>
  }
}
