import * as React from "react"
import styles from "./search_select.module.css"

const searchTerms = text => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []

export default function SearchSelect({id, value, options, onChange, placeholder, emptyMessage}) {
  const [query, setQuery] = React.useState(null)
  const [activeIndex, setActiveIndex] = React.useState(-1)
  const activeOption = React.useRef(null)
  const listId = `${id}-options`
  const open = query !== null
  const selected = options.find(option => option.value === value)
  const terms = searchTerms(query ?? "")
  const matches = open ? options.filter(option => {
    const words = searchTerms(option.name)
    return terms.every(term => words.some(word => word.includes(term)))
  }) : []
  const active = matches[activeIndex]

  React.useEffect(() => {
    activeOption.current?.scrollIntoView({block: "nearest"})
  }, [activeIndex])

  function openList() {
    if (open) return
    setQuery("")
    setActiveIndex(-1)
  }

  function choose(option) {
    onChange(option.value)
    setQuery(null)
  }

  function handleKeyDown(event) {
    if (event.nativeEvent.isComposing) return
    switch (event.key) {
      case "Escape":
        if (open) {
          event.preventDefault()
          event.stopPropagation()
          setQuery(null)
        }
        break
      case "Enter":
        event.preventDefault()
        if (!open) openList()
        else if (active) choose(active)
        break
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault()
        if (!open) {
          setQuery("")
          setActiveIndex(event.key === "ArrowDown" ? 0 : options.length - 1)
        } else if (matches.length) {
          setActiveIndex(index => event.key === "ArrowDown"
            ? Math.min(index + 1, matches.length - 1)
            : index < 0 ? matches.length - 1 : Math.max(0, index - 1))
        }
        break
      }
    }
  }

  return <div className={styles.field}>
    <input className="select_field" id={id} role="combobox" type="text" autoComplete="off"
      aria-expanded={open} aria-autocomplete="list" aria-controls={open ? listId : undefined}
      aria-activedescendant={active ? `${listId}-${activeIndex}` : undefined}
      value={open ? query : selected?.name ?? ""} placeholder={placeholder}
      onFocus={openList} onClick={openList} onBlur={() => setQuery(null)} onKeyDown={handleKeyDown}
      onChange={event => {setQuery(event.target.value); setActiveIndex(0)}} />
    {open && <div className={styles.popup}>
      <ul id={listId} role="listbox" aria-labelledby={`${id}-label`}>
        {matches.map((option, index) => <li key={option.value} id={`${listId}-${index}`}
          role="option" aria-selected={option.value === value}
          ref={option === active ? activeOption : undefined} data-active={option === active || undefined}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
          {option.name}
        </li>)}
      </ul>
      {!matches.length && <div className={styles.empty} role="status">{emptyMessage}</div>}
    </div>}
  </div>
}
