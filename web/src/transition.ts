// Rules for the click transition (Step 1). Kept free of DOM/WebGL imports so they are unit-tested.

/** Hover-lift animation; set to 0 for any render in which the polygon set itself changes.
 *  (A non-zero duration makes three-globe grow NEW polygons from altitude 0, i.e. from inside
 *  the globe, which showed as torn shards for a few frames: the Step 1 transition bug.) */
export const LIFT_MS = 350

/** Transition duration for this render: 0 if the polygon set changed within the last `window` ms. */
export function polygonTransitionMs(changedAt: number, now: number, window = 700): number {
  return now - changedAt < window ? 0 : LIFT_MS
}

