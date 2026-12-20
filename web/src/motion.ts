// Respect the operating system's "reduce motion" setting: no auto-rotation, no camera flights, no animated layouts.
export const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
