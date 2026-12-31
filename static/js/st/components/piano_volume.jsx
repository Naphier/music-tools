import * as React from "react"
import styles from "./piano_volume.module.css"

export const MAX_PIANO_VOLUME = 150

export default function PianoVolume({value, onChange}) {
  const id = React.useId()
  return <div className={styles.volume}>
    <label htmlFor={id}>Internal piano volume</label>
    <span aria-hidden="true">{value}%</span>
    <input id={id} type="range" min="0" max={MAX_PIANO_VOLUME}
      value={value} aria-valuetext={`${value}%`} onChange={event => onChange(Number(event.target.value))} />
  </div>
}
