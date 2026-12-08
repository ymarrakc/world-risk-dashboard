/** Info card for Western Sahara: a UN non-self-governing territory, drawn separately, not scored. */
export const NSGT_URL = 'https://www.un.org/dppa/decolonization/en/nsgt'
export const NSGT_AS_OF = '2026-12-08'

export default function TerritoryCard({ onClose }: { onClose: () => void }) {
  return (
    <aside className="panel territory" aria-label="Western Sahara">
      <header className="panel-head">
        <div>
          <h2>Western Sahara</h2>
          <div className="panel-sub">Non-self-governing territory (UN list)</div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close panel">×</button>
      </header>
      <div className="panel-body">
        <p>On the United Nations list of Non-Self-Governing Territories. Drawn as its own shape, separate from Morocco, and not scored (the score covers UN member states only).</p>
        <p className="muted">Source: <a href={NSGT_URL} target="_blank" rel="noreferrer">UN, Non-Self-Governing Territories</a> · checked {NSGT_AS_OF}. See the Sources page and METHODOLOGY §8.</p>
      </div>
    </aside>
  )
}
