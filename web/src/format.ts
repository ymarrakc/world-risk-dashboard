export function fmtValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'no data'
  switch (unit) {
    case '%':
      return `${value.toFixed(1)}%`
    case '% of GDP':
      return `${value.toFixed(1)}% of GDP`
    case 'months':
      return `${value.toFixed(1)} months`
    case 'index (-2.5 to 2.5)':
      return value.toFixed(2)
    case 'people':
      return compact(value)
    case 'US$':
      return `$${compact(value)}`
    case 'score':
      return value.toFixed(1)
    case 'fatalities':
      return Math.round(value).toLocaleString('en-US')
    case 'count':
      return String(Math.round(value))
    case 'points':
      return `${Math.round(value)} pts`
    case 'index (0-1)':
      return value.toFixed(3)
    case 'years':
      return `${value.toFixed(1)} years`
    case 'km²':
      return `${compact(value)} km²`
    case 'per US$':
      return value >= 100 ? Math.round(value).toLocaleString('en-US') : value.toFixed(value < 10 ? 3 : 2)
    case 'pp':
      return `${value.toFixed(1)} pp`
    case 'per km²':
      return `${value >= 100 ? Math.round(value).toLocaleString('en-US') : value.toFixed(1)} /km²`
    default:
      return value.toFixed(2)
  }
}

export function compact(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1e12) return `${(v / 1e12).toFixed(2)}T`
  if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`
  if (abs >= 1e6) return `${(v / 1e6).toFixed(1)}M`
  if (abs >= 1e3) return `${(v / 1e3).toFixed(0)}K`
  return v.toFixed(0)
}

export function pct(x: number): string {
  return `${Math.round(x * 100)}%`
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}
