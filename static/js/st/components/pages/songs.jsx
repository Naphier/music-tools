import * as React from "react"
import {BEGINNER_SONGS} from "st/beginner_songs"
import {STARTER_SHEETS} from "st/starter_sheets"
import classNames from "classnames"

import {Link, NavLink} from "react-router-dom"

import {getSession} from "st/app"
import {FRONTEND_ONLY} from "st/globals"

import {toggleActive} from "st/components/util"

import pageContainerStyles from "../page_container.module.css"
import commonStyles from "st/components/common.module.css"
import ui from "../ui.module.css"
import styles from "./songs.module.css"

class SongCell extends React.PureComponent {
  render() {
    let song = this.props.song
    let publishStatus
    let timePlayed

    if (song.publish_status == "draft") {
      publishStatus = <div className={styles.publish_status}>Draft</div>
    }

    if (song.current_user_time) {
      let minutes = song.current_user_time.time_spent / 60

      timePlayed = <div className={styles.time_played}>
        Played for {minutes.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")} {minutes == 1 ? "minute" : "minutes"}
      </div>
    }

    return <div className={styles.song_cell}>
      {publishStatus}

      <div className={styles.song_title}>
        <Link to={song.url}>{song.title}</Link>
      </div>
      <div className={styles.song_creator}>
        {song.user.name}
      </div>
      {timePlayed}
      <div className={styles.song_stats}>
        <span>Notes: {song.notes_count}</span>
        <span>Duration: {song.beats_duration}</span>
      </div>
    </div>
  }
}


export default class SongsPage extends React.Component {
  constructor(props) {
    super(props)
    this.state = {}
  }

  componentDidMount() {
    this.refreshSongs()
  }

  componentWillUnmount() {
    if (this.request) {
      this.request.abort()
      delete this.request
    }
  }

  refreshSongs() {
    if (FRONTEND_ONLY) {
      this.setState({
        songs: [], mySongs: []
      })
      return
    }

    if (this.state.loading) {
      return
    }

    this.setState({
      loading: true
    })

    let request = new XMLHttpRequest()
    let url = "/songs.json"
    if (this.props.filter) {
      url += `?filter=${this.props.filter}`
    }

    request.open("GET", url)
    request.onload = (e) => {
      delete this.request
      try {
        let res = JSON.parse(request.responseText)
        this.setState({
          loading: false,
          songs: res.songs || [],
          mySongs: res.my_songs || [],
        })
      } catch (e) {
        this.setState({loading: false, error_message: "Failed to load songs."})
      }
    }

    request.onerror = () => {
      delete this.request
      this.setState({loading: false, error_message: "Failed to load songs."})
    }
    this.request = request
    request.send()
  }

  renderMySongs() {
    const session = getSession()

    if (!session.currentUser) {
      return null
    }

    let songList
    if (this.state.mySongs && this.state.mySongs.length) {
      songList = <ul className={styles.song_cell_list}>{this.state.mySongs.map(song =>
        <li key={song.id}>
          <SongCell song={song} key={song.id}/>
        </li>
      )}</ul>
    } else {
      songList = <p className={commonStyles.empty_message}>No results</p>
    }

    if (!songList) {
      songList = <React.Fragment>
        <p>Any songs you create or edit will show up here.</p>
        <p>
          <Link to="/new-song" className="button">Create a new song</Link>
        </p>
      </React.Fragment>
    }

    return <section className={ui.panel}>
      <h2>My songs</h2>
      {songList}
    </section>
  }

  renderBeginnerSongs() {
    return <section className={ui.panel}>
      <h2>Beginner songs</h2>
      <p>Choose a song, then press Play to hear it and follow the notes with the on-screen piano or a MIDI keyboard.</p>
      <ul className={styles.song_cell_list}>{BEGINNER_SONGS.map(song =>
        <li className={styles.song_cell} key={song.id}>
          <div className={styles.song_title}><Link to={song.url}>{song.title}</Link></div>
          <p>{song.description}</p>
          <div>{song.key} major · {song.bpm} BPM · Melody + chords</div>
        </li>
      )}</ul>
    </section>
  }

  renderOverview() {
    if (this.state.error_message) {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
        {this.renderBeginnerSongs()}
        <p className={commonStyles.empty_message}>{this.state.error_message}</p>
      </div>
    }

    if (!this.state.songs) {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>{this.renderBeginnerSongs()}<p>Loading...</p></div>
    }

    let songList

    if (this.state.songs.length) {
      songList = <ul className={styles.song_cell_list}>{this.state.songs.map(song =>
        <li key={song.id}>
          <SongCell song={song} key={song.id}/>
        </li>
      )}</ul>
    } else {
      songList = <p className={commonStyles.empty_message}>No results</p>
    }

    return <div className={styles.library_sections}>
      {this.renderBeginnerSongs()}
      <section className={ui.panel}>
        <h2>Community songs</h2>
      {songList}
      </section>
      {this.renderMySongs()}
    </div>
  }

  renderRecent() {
    if (this.state.error_message) {
      return <p className={commonStyles.empty_message} role="alert">{this.state.error_message}</p>
    }
    if (!this.state.songs) {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>Loading...</div>
    }

    let songList

    if (this.state.songs.length) {
      songList = <ul className={styles.song_cell_list}>{this.state.songs.map(song =>
        <li key={song.id}>
          <SongCell song={song} key={song.id}/>
        </li>
      )}</ul>
    } else {
      songList = <p className={commonStyles.empty_message}>No results</p>
    }

    return <div className={styles.library_sections}>
      <section className={ui.panel}>
        <h2>Recently played</h2>
        {songList}
      </section>
    </div>
  }

  renderContent() {
    switch (this.props.filter) {
      case "recent": {
        return this.renderRecent()
      }
      case "invalid": {
        return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
          <h2>Not found</h2>
          <p>Invalid filter</p>
        </div>
      }
      default: {
        return this.renderOverview()
      }
    }
  }

  render() {
    return <main className={`${ui.tool_page} ${styles.songs_page}`}>
      <div className={styles.heading}>
        <h1 className="visually_hidden">Play Along</h1>
        <Link to="/new-song" className="button primary_button">New song</Link>
      </div>
      <nav className={styles.library_nav} aria-label="Song library">
        <NavLink end {...toggleActive} to="/play-along">Overview</NavLink>
        <NavLink end {...toggleActive} to="/play-along/recent">Recently played</NavLink>
      </nav>
      {!this.props.filter && <section className={`${ui.panel} ${styles.starter_sheets}`}>
        <h2>Beginner chord songs</h2>
        <ul>{STARTER_SHEETS.map(sheet => <li key={sheet.id}>
          <Link to={`/chord-sheet?starter=${sheet.id}`}>{sheet.title}</Link> · {sheet.chords}
        </li>)}</ul>
      </section>}
      {this.renderContent()}
    </main>
  }
}
