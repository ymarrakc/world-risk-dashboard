// Light loading state for code-split views and panels.
export function Loading({ what, full, panel, inline }: { what: string; full?: boolean; panel?: boolean; inline?: boolean }) {
  const cls = full ? 'lazy-loading lazy-full' : panel ? 'lazy-loading lazy-panel panel' : inline ? 'lazy-loading lazy-inline' : 'lazy-loading'
  return <div className={cls} role="status" aria-live="polite"><span className="lazy-spinner" aria-hidden="true" /> Loading {what}…</div>
}
