import * as React from "react"

import classNames from "classnames"
import MersenneTwister from "mersennetwister"
import NoSleep from "nosleep.js"


import {SongNote, SongNoteList} from "st/song_note_list"
import Slider from "st/components/slider"
import Select from "st/components/select"

import {noteName, parseNote, MIDDLE_C_PITCH} from "st/music"
import SongParser from "st/song_parser"
import {isMobile} from "st/browser"

import {IconShuffle} from "st/components/icons"

import {setTitle} from "st/globals"

import pageContainerStyles from "../page_container.module.css"
import parentStyles from "../pages/ear_training_page.module.css"
import styles from "./melody_recognition_exercise.module.css"

const INTERVALS = {
  m2: ["Minor second", 1], M2: ["Major second", 2], m3: ["Minor third", 3], M3: ["Major third", 4],
  P4: ["Perfect fourth", 5], T: ["Tritone", 6], P5: ["Perfect fifth", 7], m6: ["Minor sixth", 8],
  M6: ["Major sixth", 9], m7: ["Minor seventh", 10], M7: ["Major seventh", 11], P8: ["Octave", 12],
}
const answerLabel = melody => `${INTERVALS[melody.interval][0]} ${melody.direction === "asc" ? "ascending" : "descending"}`

export default class MelodyRecognitionExercise extends React.Component {
  static exerciseName = "Interval Melodies"
  static exerciseId = "melody_recognition"
  static melodies = [
    {
      interval: "m2",
      direction: "asc",
      song: "m2_asc",
      title: "Jaws"
    }, {
      interval: "m2",
      direction: "desc",
      song: "m2_desc",
      title: "Joy To The World"
    }, {
      interval: "M2",
      direction: "asc",
      song: "M2_asc",
      title: "Silent Night"
    }, {
      interval: "M2",
      direction: "desc",
      song: "M2_desc",
      title: "Mary Had A Little Lamb"
    }, {
      interval: "m3",
      direction: "asc",
      song: "m3_asc",
      title: "Greensleves",
    }, {
      interval: "m3",
      direction: "desc",
      song: "m3_desc",
      title: "Hey Jude",
    }, {
      interval: "M3",
      direction: "asc",
      song: "M3_asc",
      title: "On When The Saints",
    }, {
      interval: "M3",
      direction: "desc",
      song: "M3_desc",
      title: "Swing Low Sweet Chariot",
    }, {
      interval: "P4",
      direction: "asc",
      song: "P4_asc",
      title: "Here Comes The Bride",
    }, {
      interval: "P4",
      direction: "desc",
      song: "P4_desc",
      title: "I've Been Working On The Rail Road",
    }, {
      interval: "T",
      direction: "asc",
      song: "T_asc",
      title: "The Simpsons",
    }, {
      interval: "P5",
      direction: "asc",
      song: "P5_asc",
      title: "Star Wars",
    }, {
      interval: "P5",
      direction: "desc",
      song: "P5_desc",
      title: "Flintstones",
    }, {
      interval: "m6",
      direction: "asc",
      song: "m6_asc",
      title: "Entertainer",
    }, {
      interval: "M6",
      direction: "asc",
      song: "M6_asc",
      title: "NBC",
    }, {
      interval: "m7",
      direction: "asc",
      song: "m7_asc",
      title: "Star Trek",
    }, {
      interval: "M7",
      direction: "asc",
      song: "M7_asc",
      title: "Take On Me",
    }, {
      interval: "P8",
      direction: "asc",
      song: "P8_asc",
      title: "Somewhere Over The Rainbow",
    }, {
      interval: "P8",
      direction: "desc",
      song: "P8_desc",
      title: "To Zanarkand",
    }
  ]

  static melodyCache = {}
  static fetchMelody(name) {
    if (!this.melodyCache[name]) {
      this.melodyCache[name] = new Promise((resolve, reject) => {
        let request = new XMLHttpRequest()
        request.open("GET", `/static/music/interval_melodies/${name}.lml?${+new Date()}`)
        request.onerror = () => reject(request.statusText)
        request.onload = (e) => {
          if (request.status !== 200) return reject(new Error(`Could not load melody: ${name}`))
          let songText = request.responseText
          let song

          try {
            song = SongParser.load(songText)
          } catch (e) {
            console.log(e)
            return reject(`Failed to parse: ${name}`)
          }

          // transpose to middle c
          if (song.length < 2) return reject(new Error(`Incomplete melody: ${name}`))
          let root = parseNote(song[0].note)
          song = song.transpose(MIDDLE_C_PITCH - root)

          resolve(song)
        }

        request.send()
      }).catch(error => {
        delete this.melodyCache[name]
        throw error
      })

    }

    return this.melodyCache[name]
  }

  constructor(props) {
    super(props)
    this.state = {
      loading: true,
      playbackBpm: 90,
      playbackTranspose: 0,
      enabledIntervals: {},
      rand: new MersenneTwister(),
      autoplayRandomizeRoot: true,
      autoplayIntervalOrder: "default",
    }
  }

  componentDidMount() {
    setTitle("Learn Intervals Ear Training Exercise")
    this.loadMelodies()
  }

  async loadMelodies() {
    this.setState({loading: true, loadError: false})
    const melodies = MelodyRecognitionExercise.melodies
    try {
      const songs = await Promise.all(melodies.map(m => MelodyRecognitionExercise.fetchMelody(m.song)))
      if (!this.disposed) this.setState({
        loading: false,
        melodySongs: Object.fromEntries(melodies.map((m, i) => [m.song, songs[i]])),
        enabledIntervals: Object.fromEntries(melodies.map(m => [`${m.interval}-${m.direction}`, true])),
      })
    } catch {
      if (!this.disposed) this.setState({loading: false, loadError: true})
    }
  }

  componentWillUnmount() {
    this.disposed = true
    if (this.state.playingTimer) {
      this.state.playingTimer.stop()
    }

    if (this.state.autoplayTimer) {
      this.state.autoplayTimer.stop()
    }

    if (this.nosleep && this.nosleepEnabled) {
      this.nosleep.disable()
      this.nosleepEnabled = false
    }
  }

  enabledMelodies() {
    return MelodyRecognitionExercise.melodies.filter(m =>
      this.state.enabledIntervals[`${m.interval}-${m.direction}`]
    )
  }

  nextMelody(fn) {
    const intervals = this.enabledMelodies()
    if (!intervals.length) return

    let interval = intervals[this.state.rand.int() % intervals.length]

    this.setState({
      currentMelody: interval,
      heardInterval: false,
      answer: null,
    }, fn)
  }

  async listen(newInterval) {
    if (this.state.playing || this.state.autoplayTimer || this.state.preparing) return
    this.setState({preparing: true, playbackError: false})
    try {
      await this.props.midiOutput.ready?.()
      if (this.disposed) return
      const play = () => {
        const timer = this.playCurrentInterval("default")
        this.setState({preparing: false})
        timer.getPromise().then(reason => {
          if (!this.disposed && reason !== "stop") this.setState({heardInterval: true})
        })
      }
      if (newInterval) this.nextMelody(play)
      else play()
    } catch {
      if (!this.disposed) this.setState({preparing: false, playbackError: true})
    }
  }

  submitAnswer(melody) {
    if (!this.state.heardInterval || this.state.answer || this.state.playing) return
    this.props.recordAnswer?.(melody === this.state.currentMelody)
    this.setState({answer: melody})
  }

  playCurrentRoot() {
    const notes = new SongNoteList()
    notes.push(new SongNote(noteName(MIDDLE_C_PITCH), 0, 1))
    this.playSong(notes)
  }

  playCurrentInterval(order = this.state.autoplayIntervalOrder) {
    let current = this.state.currentMelody

    if (!current) {
      return
    }

    const steps = INTERVALS[current.interval][1] * (current.direction === "asc" ? 1 : -1)
    const notes = new SongNoteList()
    notes.push(
      new SongNote(noteName(MIDDLE_C_PITCH), order === "reverse" ? 1 : 0, 1),
      new SongNote(noteName(MIDDLE_C_PITCH + steps), order === "default" ? 1 : 0, 1)
    )

    const timer = this.playSong(notes)
    timer.getPromise().then(reason => {
      if (reason !== "stop") this.props.recordListening?.()
    })
    return timer
  }

  playCurrentSong() {
    let current = this.state.currentMelody

    if (!current) {
      return
    }

    return this.playSong(this.state.melodySongs[current.song])
  }

  playSong(song) {
    song = song.transpose(this.state.playbackTranspose)

    let timer = song.play(this.props.midiOutput, {
      bpm: this.state.playbackBpm
    })

    this.setState({
      playing: true,
      playingTimer: timer
    })

    timer.getPromise().then(() => {
      if (!this.disposed) this.setState({
        playing: false,
        playingTimer: null,
      })
    })

    return timer
  }

  autoplayDelay(time, fn) {
    let timer
    let t = window.setTimeout(() => {
      if (this.state.autoplayTimer == timer) {
        this.setState({
          autoplayTimer: undefined
        })
      }
      fn()
    }, time)

    timer = {
      stop: (reason) => {
        window.clearTimeout(t)
        if (reason == "skip") {
          fn()
        }
      }
    }

    this.setState({
      autoplayTimer: timer
    })
  }

  autoplayNextInterval() {
    if (isMobile() && !this.nosleepEnabled) {
      this.nosleep = this.nosleep || new NoSleep()
      this.nosleep.enable()
      this.nosleepEnabled = true
    }

    if (this.state.autoplayRandomizeRoot) {
      this.setState({
        playbackTranspose: (this.state.rand.int() % 36) - 18
      })
    }

    this.nextMelody(() => {
      let timer = this.playCurrentInterval()
      this.setState({
        autoplayTimer: timer,
        autoplayState: "playingInterval"
      })

      timer.getPromise().then((reason) => {
        if (reason == "stop" || this.disposed) {
          return
        }

        this.autoplayDelay(2000, () => {
          let timer = this.playCurrentSong()
          this.setState({
            autoplayTimer: timer,
            autoplayState: "playingMelody"
          })

          timer.getPromise().then((reason) => {
            if (reason == "stop" || this.disposed) {
              return
            }

            this.autoplayDelay(2000, () => {
              this.autoplayNextInterval()
            })
          })
        })
      })
    })
  }

  render() {
    return <div className={styles.melody_recognition_exercise}>
      <div className={parentStyles.exercise_header}>
        {this.props.toggleSidebarButton}
        <h1 className="visually_hidden">Interval Recognition</h1>
      </div>

      {this.state.loading ?
        <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>Loading</div>
      :
        <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
          {this.state.loadError ? <p role="alert">Could not load the interval exercises.{" "}
            <button type="button" onClick={() => this.loadMelodies()}>Retry</button>
          </p> : <>
            {this.renderSongPlayer()}
            <details className={styles.practice_options}>
              <summary>Practice options</summary>
              {this.renderIntervalSettings()}
              {this.renderAutoplayer()}
            </details>
          </>}
        </div>
      }
    </div>
  }

  renderAutoplayer() {
    let skipButton
    if (this.state.autoplayTimer) {
      skipButton = <button
        onClick={(e) => {
          this.state.autoplayTimer.stop("skip")
        }}
      >Skip</button>
    }


    return <section className={styles.auto_player}>
      <h3>Autoplay Mode</h3>
      <p>Repeatedly plays a random interval, a pause, then the associated melody. No input required, listen along and try to identify the intervals.</p>

      <fieldset className={styles.autoplay_options}>
        <legend>Autoplay options</legend>
        <ul >
          <li>
            <label>
              <input
                checked={this.state.autoplayRandomizeRoot}
                onChange={e => {
                  this.setState({
                    autoplayRandomizeRoot: e.target.checked
                  })
                }}
                type="checkbox" />
                <span className="input_label">Randomly transpose</span>
            </label>
          </li>
          <li>
            <label>
              <span className="input_label">Playback mode</span>
              <Select
                value={this.state.autoplayIntervalOrder}
                onChange={(v) => this.setState({ autoplayIntervalOrder: v })}
                options={[
                  {name: "In order", value: "default"},
                  {name: "Reverse", value: "reverse"},
                  {name: "Harmonic", value: "harmonic"},
                ]}
              />
            </label>
          </li>
        </ul>
      </fieldset>

      <p>
        <button disabled={!this.state.autoplayTimer && (!this.enabledMelodies().length || this.state.playing || this.state.preparing)}
          onClick={(e) => {
            e.preventDefault()
            if (this.state.autoplayTimer) {
              this.state.autoplayTimer.stop()

              if (this.nosleep && this.nosleepEnabled) {
                this.nosleep.disable()
                this.nosleepEnabled = false
              }

              this.setState({
                autoplayTimer: undefined,
                autoplayState: undefined,
              })
            } else {
              this.autoplayNextInterval()
            }
          }}
          >{this.state.autoplayTimer ? "Stop" : "Start autoplay"}</button>
        {" "}
        {skipButton}
      </p>
    </section>
  }

  renderSongPlayer() {
    let current = this.state.currentMelody
    const {answer, heardInterval, preparing, playbackError} = this.state
    const choices = this.enabledMelodies()
    const disabled = !!(this.state.playing || this.state.autoplayTimer || preparing)

    let currentSongTools
    if (current) {
      let currentSong = this.state.melodySongs[current.song]

      let stopSong
      if (this.state.playingTimer && !this.state.autoplayTimer) {
        stopSong = <button
          type="button"
          onClick={e => this.state.playingTimer.stop() }>Stop</button>
      }

      let firstNote = noteName(parseNote(currentSong[0].note) + this.state.playbackTranspose)

      let disabled = !!(this.state.playing || this.state.autoplayTimer)

      let title = `${current.interval} - ${current.title} (${firstNote})`
      if (this.state.autoplayState == "playingInterval") {
        title = "Listen to interval..."
      }

      currentSongTools = <div className={styles.current_song}>
        <div className={styles.song_controls}>
          <button type="button" disabled={disabled} onClick={() => this.listen(false)}>Replay interval</button>
          {answer && <>
            <button type="button" disabled={disabled} onClick={() => this.playCurrentRoot()}>Play root</button>
            <button type="button" disabled={disabled} onClick={() => this.playCurrentSong()}>Play reference melody</button>
          </>}
          {stopSong}
        </div>
        {answer && <details>
          <summary>Show reference title</summary>
          <div className={styles.song_title}>{title}</div>
        </details>}
      </div>
    } else {
      currentSongTools = null
    }

    return <div className={styles.song_selector}>
      <p>Listen to two notes, then choose the interval and its direction.</p>
      <div className={styles.quiz_controls}>
        <button type="button" disabled={disabled || !choices.length}
          onClick={() => this.listen(true)}>New interval</button>
        {currentSongTools}
      </div>
      {playbackError && <p role="alert">Could not play audio. Check your sound output and try again.</p>}
      <p role="status">{answer ? answer === current ? "Correct!" : `The answer was ${answerLabel(current)}.`
        : preparing || this.state.playing ? "Listening…" : heardInterval ? "Choose your answer." : ""}</p>
      {choices.length ? <div role="group" aria-label="Interval answers" className={styles.answers}>
        {choices.map(melody => <button key={melody.song} type="button" aria-pressed={answer === melody}
          disabled={disabled || !heardInterval || !!answer}
          onClick={() => this.submitAnswer(melody)}>{answerLabel(melody)}</button>)}
      </div> : <p>Enable an interval in Practice options to start.</p>}
      <details className={styles.practice_options}>
      <summary>Playback settings</summary>
      <div className={styles.global_controls}>

        <label className={parentStyles.slider_group}>
          <span>BPM</span>
          <Slider
            min={40}
            max={160}
            onChange={(value) => {
              this.setState({ playbackBpm: value })
            }}
            value={this.state.playbackBpm} />
          <code>{this.state.playbackBpm}</code>
        </label>

        <label className={parentStyles.slider_group}>
          <span>Transpose</span>
          <Slider
            min={-24}
            max={24}
            onChange={(value) => {
              this.setState({ playbackTranspose: value })
            }}
            value={this.state.playbackTranspose} />
          <code>{this.state.playbackTranspose}</code>
          <button
          type="button"
          title="Randomize Transpose"
            onClick={e=>
              this.setState({
                playbackTranspose: (this.state.rand.int() % 36) - 18
              })
            }
            className={parentStyles.shuffle_button}>
              <IconShuffle width={16} height={16} />
            </button>
        </label>
      </div>
      </details>
    </div>
  }

  renderIntervalSettings() {
    const setIntervals = enabledIntervals => this.setState({
      enabledIntervals, currentMelody: null, heardInterval: false, answer: null,
    })
    let inputs = MelodyRecognitionExercise.melodies.map((m) => {
      let key = `${m.interval}-${m.direction}`

      return <li key={key} title={m.title}>
        <label>
          <input
            type="checkbox"
            onChange={e => setIntervals({...this.state.enabledIntervals, [key]: e.target.checked})}
            checked={this.state.enabledIntervals[key] || false} />
          {" "}
          <span className="label">{answerLabel(m)}</span>
        </label>
      </li>
    })

    let enabledFiltered = fn => {
      let keys = MelodyRecognitionExercise.melodies
        .filter(fn)
        .map(m => `${m.interval}-${m.direction}`)

      let enabled = {}
      for (let key of keys) {
        enabled[key] = true
      }

      return enabled
    }

    let toggleAllButton = null
    // if it's empty add a toggle all button
    if (Object.keys(this.state.enabledIntervals || {}).length == 0) {
      toggleAllButton = <button
        type="button"
        onClick={e => setIntervals(enabledFiltered(() => true))}
        >All on</button>
    } else {
      toggleAllButton = <button
        type="button"
        onClick={e => setIntervals({})}
        >All off</button>
    }

    return <section className={styles.interval_settings}>
      <fieldset className={styles.enabled_intervals} disabled={!!(this.state.playing || this.state.preparing || this.state.autoplayTimer)}>
        <legend>Intervals</legend>

        <ul>
          {inputs}
        </ul>

        <div className="button_toggles">
          {toggleAllButton}
          {" "}
          <button
            type="button"
            onClick={e =>
              setIntervals(enabledFiltered(m => m.direction === "asc"))
            }
            >All Ascending</button>
          {" "}
          <button
            type="button"
            onClick={e =>
              setIntervals(enabledFiltered(m => m.direction === "desc"))
            }
            >All Descending</button>
        </div>
      </fieldset>
    </section>
  }
}
