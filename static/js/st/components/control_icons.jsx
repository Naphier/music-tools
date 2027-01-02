/*! Lucide Settings — https://lucide.dev/icons/settings
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
*/
import * as React from "react"
import {IconBase} from "./icons"

export class IconTimer extends IconBase {
  width = 24
  height = 24
  svgOpts = {fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round"}
  path = '<circle cx="12" cy="14" r="8"/><path d="M9 2h6M12 2v4M18 7l2-2M12 10v4l2 2"/>'
}

export function IconEye({hidden = false}) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>
    {hidden && <path d="m3 3 18 18"/>}
  </svg>
}

export function IconVoicings() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <path d="M4 4h16M4 10h16M4 16h16M6 3v18M12 3v18M18 3v18"/><circle cx="6" cy="10" r="2" fill="currentColor"/><circle cx="18" cy="16" r="2" fill="currentColor"/>
  </svg>
}

export function IconChordLab() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 3h6M10 3v7L4 19a1.3 1.3 0 0 0 1 2h14a1.3 1.3 0 0 0 1-2l-6-9V3M7 15h10"/><circle cx="11" cy="18" r=".7" fill="currentColor"/>
  </svg>
}

// Reused action glyphs keep stroke, scale and meaning consistent across tools.
export function ActionIcon({name, size = 20}) {
  const paths = {
    keyboard: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v8m5-8v8m5-8v8M3 13h18"/></>,
    waveform: <path d="M3 12h3l3-7 4 14 3-7h5"/>,
    ear: <path d="M6 9a6 6 0 1 1 12 0c0 5-5 5-5 9a3 3 0 0 1-6 0m2-9a3 3 0 1 1 6 0c0 2-3 3-3 5"/>,
    cards: <><rect x="6" y="6" width="14" height="15" rx="2"/><path d="M16 3H5a2 2 0 0 0-2 2v12m7-6h6m-6 4h6"/></>,
    grid: <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/></>,
    tab: <><path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 4v4m8 2v4m-5 2v4" strokeWidth="3"/></>,
    frets: <path d="M3 7h18M3 12h18M3 17h18M6 5v14m6-14v14m6-14v14"/>,
    book: <path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15"/>,
    account: <><circle cx="12" cy="8" r="3"/><path d="M5 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/></>,
    plug: <path d="M8 3v5m8-5v5M6 8h12v4a6 6 0 0 1-12 0V8m6 10v3"/>,
    gear: <>
      <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/>
      <circle cx="12" cy="12" r="3"/>
    </>,
    settings: <><path d="M4 7h16M4 17h16"/><circle cx="8" cy="7" r="2.5" fill="var(--surface)"/><circle cx="16" cy="17" r="2.5" fill="var(--surface)"/></>,
    fullscreen: <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    upload: <path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>,
    download: <path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>,
    search: <><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></>,
    flame: <path d="M12 3c2 4 .5 6 2.5 8 1-.5 1.5-1.5 2-3 2 2 3 4 3 6.5a7.5 7.5 0 1 1-15 0C4.5 11 7 8 9 6c-1 4 0 5 1 5 2-2 2-5 2-8Z"/>,
    help: <><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5M12 17v.5"/></>,
    feedback: <><path d="M21 11a8 8 0 0 1-8 8H8l-5 3V5a2 2 0 0 1 2-2h8a8 8 0 0 1 8 8Z"/><path d="M7 8h9M7 12h6"/></>,
    coffee: <path d="M3 8h14v5a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8ZM17 9h2a2.5 2.5 0 0 1 0 5h-2M3 21h15M8 3v2M12 3v2"/>,
    stats: <><path d="M4 3v17h17M8 15v-4M13 15V6M18 15v-7"/></>,
    save: <><path d="M5 3h12l4 4v14H3V3h2Z"/><path d="M7 3v6h9V3M7 21v-8h10v8"/></>,
    trash: <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>,
    plus: <path d="M12 5v14M5 12h14"/>,
    play: <path fill="currentColor" stroke="none" d="M7 4v16l14-8z"/>,
    stop: <rect fill="currentColor" stroke="none" x="5" y="5" width="14" height="14" rx="1"/>,
    volume: <path d="M11 4 6 8H3v8h3l5 4zM15 8a6 6 0 0 1 0 8M18 4a11 11 0 0 1 0 16"/>,
    volumeMuted: <path d="M11 4 6 8H3v8h3l5 4zM16 9l6 6m0-6-6 6"/>,
    copy: <><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></>,
    sheet: <path d="M14 3H4v18h16V9l-6-6ZM14 3v6h6M8 15h8M12 11v8"/>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
