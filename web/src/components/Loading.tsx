// Light loading state for code-split views and panels.
export function Loading({ what, full, panel, inline }: { what: string; full?: boolean; panel?: boolean; inline?: boolean }) {
  const cls = full ? 'loading loading-full' : panel ? 'loading loading-panel panel' : inline ? 'loading loading-inline' : 'loading'
  return <div className={cls} role="status" aria-live="polite"><span className="spinner" aria-hidden="true" /> Loading {what}…</div>
}
