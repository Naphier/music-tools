import * as React from "react"
import {ActionIcon} from "st/components/control_icons"
import Lightbox from "st/components/lightbox"
import styles from "./tool_options.module.css"

export default function ToolOptions({children, title = "Options"}) {
  const [open, setOpen] = React.useState(false)
  return <>
    <button type="button" className={styles.gear} aria-label={title} title={title} aria-haspopup="dialog"
      aria-expanded={open} onClick={() => setOpen(true)}>
      <ActionIcon name="gear" />
    </button>
    {open && <Lightbox className={styles.flyout} ariaLabelledby="tool-options-title" onClose={() => setOpen(false)}>
      <div className={styles.heading}><h2 id="tool-options-title">{title}</h2><button type="button" onClick={() => setOpen(false)} aria-label={`Close ${title.toLowerCase()}`}>×</button></div>
      <div className={styles.controls}>{children}</div>
    </Lightbox>}
  </>
}
