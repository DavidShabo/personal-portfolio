/**
 * The draw gesture's thresholds. Kept free of three.js so Intro.tsx can import it without
 * pulling the scene code into the page bundle.
 */

/** The least draw (0..1) that shoots on release; less only twangs the string. */
export const MIN_DRAW = 0.15;
/** Drag distance for a full draw, as a share of the shorter screen side. */
export const FULL_DRAG = 0.22;
