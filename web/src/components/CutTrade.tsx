import { useRef, useState } from 'react'
import { resolveCountry, SearchNote, type Named, type Note } from './CountrySearch'

type Side = { q: string; iso3: string | null } // iso3: chosen from the list ("Congo"), so the text needs no second look
const EMPTY: [Side, Side] = [{ q: '', iso3: null }, { q: '', iso3: null }]

/** "Cut trade" between two countries (What if panel), with the same name matching as the country search. */
export default function CutTrade({ countries, onCut }: { countries: Named[]; onCut: (a: string, b: string) => void }) {
  const [sides, setSides] = useState(EMPTY)
  const [note, setNote] = useState<{ i: 0 | 1; note: Note } | null>(null)
  const refs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)]
  const set = (i: 0 | 1, v: Side) => { const s: [Side, Side] = [...sides]; s[i] = v; setSides(s); setNote(null); return s }
  const cut = (s: [Side, Side]) => {
    const iso: string[] = []
    for (const i of [0, 1] as const) {
      const r = s[i].iso3 && s[i].iso3 !== iso[0] ? { iso3: s[i].iso3! } : resolveCountry(countries, s[i].q, iso[0])
      if ('note' in r) { setNote({ i, note: r.note }); return }
      iso.push(r.iso3)
    }
    setNote(null); setSides(EMPTY); onCut(iso[0], iso[1])
  }
  const choose = (i: 0 | 1, iso3: string) => {
    const s = set(i, { q: countries.find((c) => c.iso3 === iso3)?.name ?? iso3, iso3 })
    if (s[1 - i].q.trim()) cut(s); else refs[1 - i].current?.focus() // the other box is still empty: go there
  }
  return (
    <form className="dis-cut" onSubmit={(e) => { e.preventDefault(); cut(sides) }}>
      {([0, 1] as const).map((i) => (
        <input key={i} ref={refs[i]} list="dis-countries" value={sides[i].q} onChange={(e) => set(i, { q: e.target.value, iso3: null })}
          placeholder="Country" aria-label={i ? 'Second country' : 'First country'} />))}
      <button type="submit" className="link-btn small">Cut trade</button>
      <datalist id="dis-countries">{countries.map((c) => <option key={c.iso3} value={c.name} />)}</datalist>
      {note && <SearchNote note={note.note} input={refs[note.i]} onPick={(iso3) => choose(note.i, iso3)} onClose={() => setNote(null)} />}
    </form>
  )
}
