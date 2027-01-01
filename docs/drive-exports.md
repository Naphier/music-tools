# Google Drive and tool exports

The tools below are the site pages with a print or download action. The
Google Drive button opens the editor's existing Drive library beside those
actions. Drive saves live under `Napland Music Tools Saves` and use the current
Music Tools account's Drive connection.

| Tool | Local export | Google Drive save |
| --- | --- | --- |
| Chord Sheet | JSON songbook backup, current chord sheet as UTF-8 text, or print / Save PDF | UTF-8 `.txt` with a ChordPro title, bracketed chords in the selected key, lyrics, and voicing definitions. Reopen it in `Chord Sheets`. |
| Guitar Tab | Formatted UTF-8 tablature text | The same `.txt` as the local download, with an optional title and six-line ASCII tablature. Reopen it in `Guitar Tabs`. |

The Drive action saves the current editable project. The Chord Sheet songbook
backup, text and PDF actions and the Guitar Tab text download remain available.
Previously saved JSON files still open in their original editors. A chord
sheet saved as text reopens with the transposition applied to its written
chords and voicings, so it can also be used outside the site.
There are no export-only tools with print or download actions at this time.
Play Along already has a separate editable Drive draft library.

Drive controls require the existing Google Drive feature flag, which is
enabled in dev and stays off in production until release.
