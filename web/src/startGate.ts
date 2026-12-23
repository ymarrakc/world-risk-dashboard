/**
 * Runs the globe's set-up once, when two things have both happened, in either order: the globe has reported that it is ready,
 * and React has attached its ref. react-globe.gl can report ready first, and it reports only once.
 */
export function startGate<T>(run: (target: T) => void) {
  let reported = false, started = false
  const tryStart = (target: T | null | undefined) => {
    if (started || !reported || !target) return
    started = true
    run(target)
  }
  return {
    /** the globe says it is ready; its ref may still be empty */
    onReady(target: T | null | undefined) { reported = true; tryStart(target) },
    /** the component has mounted, so the ref is attached if there is a globe */
    onMount: tryStart,
  }
}
