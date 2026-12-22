import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKey, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { matchCountries, noMatchMessage } from '../names'
import type { Country } from '../types'

interface Props {
  countries: Country[]
  onPick: (iso3: string) => void
  className: string
  placeholder: string
  'aria-label': string
  /** a country that can't be picked (the one being compared) */
  exclude?: string
  children?: ReactNode
}
type Note = { message: string; choices: Country[] }

/** Country search box (top bar and "Compare to…"): opens the country a query means; several equal matches are listed to choose
 *  from, and no match says so. The note is a fixed layer on <body>, so it moves nothing and no panel clips or covers it. */
export default function CountrySearch({ countries, onPick, className, placeholder, 'aria-label': label, exclude, children }: Props) {
  const [q, setQ] = useState('')
  const [note, setNote] = useState<Note | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const pop = useRef<HTMLDivElement>(null)

  const pick = (iso3: string) => { setNote(null); setQ(''); onPick(iso3) }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!q.trim()) return
    const hits = matchCountries(countries, q)
    if (!hits.length) setNote({ message: noMatchMessage(q), choices: [] })
    else if (hits.length > 1) setNote({ message: `Several countries match “${q.trim()}”. Choose one:`, choices: hits.filter((c) => c.iso3 !== exclude) })
    else if (hits[0].iso3 === exclude) setNote({ message: 'Pick a different country', choices: [] })
    else pick(hits[0].iso3)
  }

  useEffect(() => {
    if (!note) return
    const place = () => { // under the box, kept inside the window
      const r = input.current?.getBoundingClientRect(), el = pop.current
      if (!r || !el) return
      el.style.left = `${Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, r.left))}px`
      el.style.top = `${r.bottom + 6}px`
      el.style.maxHeight = `${Math.max(120, window.innerHeight - r.bottom - 14)}px`
    }
    place()
    pop.current?.querySelector('button')?.focus({ preventScroll: true })
    const onDown = (e: MouseEvent) => {
      if (!pop.current?.contains(e.target as Node) && !input.current?.contains(e.target as Node)) setNote(null)
    }
    const onFocus = (e: FocusEvent) => onDown(e as unknown as MouseEvent) // tabbing away closes the note too
    // document listeners run before the app's window listeners: claim this Esc so the country panel stays open
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setNote(null); input.current?.focus() } }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('focusin', onFocus)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('keydown', onKey)
    }
  }, [note])

  const onChoiceKey = (e: ReactKey<HTMLDivElement>) => {
    const all = [...e.currentTarget.querySelectorAll('button')]
    const i = all.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus()
    } else if (e.key === 'Tab' && i === (e.shiftKey ? 0 : all.length - 1)) { // the list sits at the end of <body>: leave it through the box
      if (e.shiftKey) e.preventDefault()
      input.current?.focus()
    } else if (e.key === 'Enter' && e.repeat) e.preventDefault() // the Enter that opened the list, still held down
  }

  return (
    <form className={className} onSubmit={submit}>
      <input ref={input} list="country-list" value={q} onChange={(e) => { setQ(e.target.value); setNote(null) }} placeholder={placeholder} aria-label={label} />
      {children}
      {note && createPortal(
        <div ref={pop} className="search-note">
          <p role="alert">{note.message}</p>
          {note.choices.length > 0 && (
            <div role="group" aria-label={note.message} className="search-choices" onKeyDown={onChoiceKey}>
              {note.choices.map((c) => <button key={c.iso3} type="button" onClick={() => pick(c.iso3)}>{c.name}</button>)}
            </div>
          )}
        </div>, document.body)}
    </form>
  )
}
