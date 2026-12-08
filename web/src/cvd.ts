// Color-vision checks used by the tests (colors.test.ts): OKLab lightness/ΔE and
// simulated protanopia / deuteranopia / tritanopia (Machado et al. 2009, severity 1.0,
// applied in linear sRGB).

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
export const hexToLinear = (h: string): [number, number, number] =>
  [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16))) as [number, number, number]

export function oklab([r, g, b]: [number, number, number]): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan'
const MACHADO: Record<Exclude<Vision, 'normal'>, number[][]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}

export function simulate(rgb: [number, number, number], v: Vision): [number, number, number] {
  if (v === 'normal') return rgb
  return MACHADO[v].map((r) => Math.min(1, Math.max(0, r[0] * rgb[0] + r[1] * rgb[1] + r[2] * rgb[2]))) as [number, number, number]
}

/** OKLab ΔE ×100 between two hex colors as seen with the given vision. */
export function deltaE(a: string, b: string, v: Vision = 'normal'): number {
  const p = oklab(simulate(hexToLinear(a), v)), q = oklab(simulate(hexToLinear(b), v))
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * 100
}

export const lightness = (h: string) => oklab(hexToLinear(h))[0]

/** WCAG relative-luminance contrast ratio. */
export function contrast(a: string, b: string): number {
  const Y = (h: string) => { const [r, g, bl] = hexToLinear(h); return 0.2126 * r + 0.7152 * g + 0.0722 * bl }
  const [x, y] = [Y(a), Y(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
