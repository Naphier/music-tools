import * as React from "react"
import classNames from "classnames"
import {Link, NavLink} from "react-router-dom"

import {trigger} from "st/events"
import MidiButton from "st/components/midi_button"
import {ActionIcon, IconChordLab} from "st/components/control_icons"
import {AuthLink} from "st/components/auth_navigation"
import ThemePicker from "st/components/theme_picker"

import {getSession} from "st/app"

import {toggleActive} from "st/components/util"

import styles from "./header.module.css"

const MENU_STORAGE_KEY = "napland:navigation"

const navigationGroups = [
  ["Training", [
    ["/", "Staff", "keyboard"],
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

const secondaryLinks = [
  ["/stats", "Stats", "stats"],
  ["/about", "Guide", "help"],
  ["/feedback", "Feedback", "feedback"],
]

export default class Header extends React.Component {
  constructor(props) {
    super(props)
    let preference
    try { preference = localStorage.getItem(MENU_STORAGE_KEY) } catch {}
    const desktop = !globalThis.window?.matchMedia?.("(max-width: 760px)").matches
    this.state = {menuOpen: preference === "open" || (preference !== "closed" && desktop)}
  }

  renderAccountLinks(layout) {
    const user = getSession()?.currentUser

    return <div className={classNames(styles.account_area, layout)}>
      {user ? <>
        <NavLink className={styles.username} to="/account">{user.displayName || user.defaultDisplayName || user.username}</NavLink>
        <a href="#" onClick={this.props.doLogout}>Log out</a>
      </> : <>
        <AuthLink to="/login" {...toggleActive}>Log in</AuthLink>
        <AuthLink to="/register" {...toggleActive}>Register</AuthLink>
      </>}
    </div>
  }

  renderNavigationMenu() {
    const {menuOpen} = this.state
    const navigationLink = ([path, label, icon]) => <li key={path}>
      <NavLink to={path} end={path === "/"} className={state =>
        classNames(styles.nav_item, {active: state.isActive})} aria-label={label} title={label}>
        {icon === "lab" ? <IconChordLab /> : <ActionIcon name={icon} size={18} />}
        {menuOpen && <span>{label}</span>}
      </NavLink>
    </li>

    return <>
      <button ref={this.menuButton ||= React.createRef()} className={styles.menu_toggle} type="button"
        aria-label={this.state.menuOpen ? "Close navigation" : "Open navigation"}
        aria-controls="tool-navigation" aria-expanded={this.state.menuOpen}
        onClick={() => this.setMenuOpen(!menuOpen)}>
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 6h18M3 12h18M3 18h18" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      {menuOpen && <button type="button" className={styles.backdrop} tabIndex={-1}
        aria-label="Close navigation" onClick={() => this.closeMenu()} />}
      <aside id="tool-navigation" className={classNames(styles.sidebar, {[styles.icon_bar]: !menuOpen})}
        aria-label="Tools and settings" onClick={event => {
          if (menuOpen && event.target.closest("a") && window.matchMedia("(max-width: 760px)").matches) this.closeMenu()
        }}>
        {menuOpen && this.renderAccountLinks(styles.mobile_account)}
        <nav aria-label="Music tools" className={styles.tool_groups}>
          {navigationGroups.map(([title, links]) => <section key={title} aria-label={title}>
            {menuOpen && <h3>{title}</h3>}
            <ul>{links.filter(([, , , feature]) => !feature || this.props.features?.[feature] === true).map(navigationLink)}</ul>
          </section>)}
          <section className={styles.secondary_section} aria-label="Site links and appearance">
            <ul>
              {secondaryLinks.map(navigationLink)}
              <li><ThemePicker className={styles.nav_item} showLabel={menuOpen} /></li>
            </ul>
          </section>
        </nav>
      </aside>
    </>
  }

  closeMenu() {
    this.setMenuOpen(false, () => this.menuButton.current?.focus())
  }

  setMenuOpen(menuOpen, callback) {
    try { localStorage.setItem(MENU_STORAGE_KEY, menuOpen ? "open" : "closed") } catch {}
    this.setState({menuOpen}, callback)
  }

  renderMidiButton() {
    return <MidiButton compact
      midiInput={this.props.midiInput}
      pickMidi={() => {
        trigger(this, "pickMidi")
      }} />
  }

  render() {
    return <header className={styles.header} onKeyDown={event => {
      if (!this.state.menuOpen) return
      if (event.key === "Escape") { this.closeMenu(); return }
      if (event.key === "Tab" && window.matchMedia("(max-width: 760px)").matches) {
        const controls = [...event.currentTarget.querySelectorAll('a, summary, button:not([tabindex="-1"])')].filter(element => element.getClientRects().length)
        const target = event.shiftKey ? controls.at(-1) : controls[0]
        if (event.target === (event.shiftKey ? controls[0] : controls.at(-1))) {
          event.preventDefault()
          target.focus()
        }
      }
    }}>
      {this.renderNavigationMenu()}
      <Link to="/" className={styles.logo_link}>
        <img className={styles.brand_mark} src="/static/img/napland-mark.svg" alt="" width="30" height="30" />
        <span className={styles.wordmark}>Napland Music Tools</span>
      </Link>
      <a className={styles.support_link} href="https://buymeacoffee.com/naphier"
        target="_blank" rel="noopener noreferrer" aria-label="Buy me a coffee" title="Buy me a coffee">
        <ActionIcon name="coffee" size={22} />
      </a>
      <div className={styles.header_actions}>
        {this.renderMidiButton()}
        {this.renderAccountLinks(styles.desktop_account)}
      </div>
    </header>
  }
}
