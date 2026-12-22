import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKey, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { matchCountries, noMatchMessage } from '../names'
import type { Country } from '../types'

export type Named = Pick<Country, 'iso3' | 'name' | 'former_name'>
export type Note = { message: string; choices: Named[] }

/** What a query means: one country, or a note to show (several to choose from, none, or the one that can't be picked). */
export function resolveCountry(countries: Named[], q: string, exclude?: string): { iso3: string } | { note: Note } {
  if (!q.trim()) return { note: { message: 'Type a country name.', choices: [] } }
  const hits = matchCountries(countries, q)
  if (!hits.length) return { note: { message: noMatchMessage(q), choices: [] } }
  if (hits.length > 1) return { note: { message: `Several countries match “${q.trim()}”. Choose one:`, choices: hits.filter((c) => c.iso3 !== exclude) } }
  if (hits[0].iso3 === exclude) return { note: { message: 'Pick a different country', choices: [] } }
  return { iso3: hits[0].iso3 }
}

/** The message or the list of choices under a country box. A fixed layer on <body>, so it moves nothing and no panel clips or covers it. */
export function SearchNote({ note, input, onPick, onClose }: { note: Note; input: RefObject<HTMLInputElement | null>; onPick: (iso3: string) => void; onClose: () => void }) {
  const pop = useRef<HTMLDivElement>(null)
  const close = useRef(onClose); close.current = onClose
  useEffect(() => {
    const place = () => { // under the box, kept inside the window
      const r = input.current?.getBoundingClientRect(), el = pop.current
      if (!r || !el) return
      el.style.left = `${Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, r.left))}px`
      el.style.top = `${r.bottom + 6}px`
      el.style.maxHeight = `${Math.max(120, window.innerHeight - r.bottom - 14)}px`
    }
    place()
    pop.current?.querySelector('button')?.focus({ preventScroll: true })
    // a click elsewhere, or tabbing away, closes the note
    const onAway = (e: Event) => { if (!pop.current?.contains(e.target as Node) && !input.current?.contains(e.target as Node)) close.current() }
    // document listeners run before the app's window listeners: claim this Esc so the country panel stays open
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close.current(); input.current?.focus() } }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('mousedown', onAway)
    document.addEventListener('focusin', onAway)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('mousedown', onAway)
      document.removeEventListener('focusin', onAway)
      document.removeEventListener('keydown', onKey)
    }
  }, [note, input])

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

  return createPortal(
    <div ref={pop} className="search-note">
      <p role="alert">{note.message}</p>
      {note.choices.length > 0 && (
        <div role="group" aria-label={note.message} className="search-choices" onKeyDown={onChoiceKey}>
          {note.choices.map((c) => <button key={c.iso3} type="button" onClick={() => onPick(c.iso3)}>{c.name}</button>)}
        </div>
      )}
    </div>, document.body)
}

/** True when the text came from the browser's suggestion list (a datalist), not from typing. */
export const fromSuggestion = (e: Event) => !('inputType' in e) || !(e as InputEvent).inputType || (e as InputEvent).inputType === 'insertReplacementText'

interface Props {
  countries: Named[]
  onPick: (iso3: string) => void
  className: string
  placeholder: string
  'aria-label': string
  /** a country that can't be picked (the one being compared) */
  exclude?: string
  /** id of the suggestion list */
  list?: string
  inputClass?: string
  /** pick as soon as a suggestion is chosen, without Enter */
  pickSuggestion?: boolean
  children?: ReactNode
}

/** Country search box (top bar, "Compare to…", Contagion "Add origin"): picks the country a query means; several equal matches
 *  are listed to choose from, and no match says so. */
export default function CountrySearch({ countries, onPick, className, placeholder, 'aria-label': label, exclude, list = 'country-list', inputClass, pickSuggestion, children }: Props) {
  const [q, setQ] = useState('')
  const [note, setNote] = useState<Note | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const pick = (iso3: string) => { setNote(null); setQ(''); onPick(iso3) }
  const look = (text: string) => {
    if (!text.trim()) return
    const r = resolveCountry(countries, text, exclude)
    if ('iso3' in r) pick(r.iso3); else setNote(r.note)
  }
  const submit = (e: FormEvent) => { e.preventDefault(); look(q) }

  return (
    <form className={className} onSubmit={submit}>
      <input ref={input} className={inputClass} list={list} value={q} placeholder={placeholder} aria-label={label}
        onChange={(e) => { const v = e.target.value; setQ(v); setNote(null); if (pickSuggestion && fromSuggestion(e.nativeEvent)) look(v) }} />
      {children}
      {note && <SearchNote note={note} input={input} onPick={pick} onClose={() => setNote(null)} />}
    </form>
  )
}
