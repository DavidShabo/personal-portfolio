import * as THREE from "three";
import { hash2Short, smoothstep, valueNoise2 } from "../math";

/**
 * Where things are on the terrace and the rock it stands on. The top of the paving is y = 0;
 * the bow is held over the origin.
 */

/** The paved terrace. */
export const PLAT = { x0: -10.0, x1: 6.4, z0: -8.4, z1: 5.0 };
/** Rise and tread of the steps around it. */
export const STEP_H = 0.3;
export const STEP_T = 0.42;
/** Height of the flat top of the rock outcrop the foundations sit on. */
export const ROCK_TOP = -1.28;
/** The square of ground the painted floor map covers. */
export const FLOOR_MIN = -11;
export const FLOOR_SIZE = 22;

/** Doric column proportions: base and top shaft radius, full height, capital height. */
export const COL_RB = 0.58;
export const COL_RT = 0.46;
export const COL_H = 6.2;
export const CAP_H = 0.62;

export interface ColumnDef {
  x: number;
  z: number;
  /** height of what still stands */
  h: number;
  /** full height with its capital */
  standing?: boolean;
  /** how far the upper drums have slipped sideways */
  slip?: number;
}
export const COLUMNS: ColumnDef[] = [
  // the standing corner of the temple (its right flank faces the archer)
  { x: -6.2, z: -7.6, h: COL_H, standing: true },
  { x: -6.2, z: -4.9, h: COL_H, standing: true },
  { x: -6.2, z: -2.2, h: 3.4, slip: 0.06 },
  { x: -6.2, z: 0.5, h: 1.45 },
  { x: -6.2, z: 3.2, h: 0.55 },
  // front and back rows running left, mostly out of the aim shot
  { x: -8.9, z: -7.6, h: 2.5, slip: 0.06 },
  { x: -8.9, z: 3.2, h: 1.8, slip: 0.05 },
];

/** The marble bust on its plinth, and the bronze tripod with the fire. */
export const BUST_POS = new THREE.Vector3(-3.7, 1.22, -3.1);
export const FIRE_POS = new THREE.Vector3(2.0, 1.15, -3.6);

/** Paint tints on the entablature (sRGB hex). */
export const LAPIS = 0x1f3b73;
export const MADDER = 0x8e2a22;

/** How far into the collapsed front-right corner a point is (> 0: the paving is missing). */
export const collapse = (x: number, z: number) => x - 4.4 + (-5.4 - z);

/* ------------------------------------------------------------------ */
/* Rock outcrop                                                        */
/* ------------------------------------------------------------------ */

/** Centre and half-extents of the outcrop's flat top, a superellipse footprint. */
export const ROCK_C = { x: -1.35, z: -2.2, hx: 9.15, hz: 7.6 };

/** Distance from ROCK_C to the edge of the flat top in direction `th`. */
export function footR(th: number) {
  const c = Math.abs(Math.cos(th));
  const s = Math.abs(Math.sin(th));
  const p = 8;
  return 1 / Math.pow(Math.pow(c / ROCK_C.hx, p) + Math.pow(s / ROCK_C.hz, p), 1 / p);
}

function angDist(a: number, b: number) {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}

/** Noise for the outcrop's shape (see hash2Short). */
export const rockNoise = (x: number, y: number) => valueNoise2(x, y, hash2Short);

/** Height of the outcrop at angle `th` and distance `d` beyond the edge of its flat top. */
export function rockProfile(th: number, d: number) {
  if (d <= 0) return ROCK_TOP;
  // a broad ledge on the right where the olive grows, a smaller one behind on the left
  const ledge =
    0.35 + 2.9 * Math.exp(-(angDist(th, -0.28) ** 2) / 0.12) + 1.7 * Math.exp(-(angDist(th, 2.5) ** 2) / 0.2);
  const e = Math.max(0, d - ledge);
  let y = ROCK_TOP - 0.16 * Math.min(d, ledge) - 1.5 * Math.pow(e, 1.22);
  const n = rockNoise(Math.cos(th) * 3.4 + d * 0.22, Math.sin(th) * 3.4 - d * 0.17);
  y += (n - 0.5) * 3.2 * smoothstep(0, 2.5, e);
  return Math.max(y, -24);
}

/** Height of the outcrop's surface at (x, z). */
export function rockYAt(x: number, z: number) {
  const dx = x - ROCK_C.x;
  const dz = z - ROCK_C.z;
  const th = Math.atan2(dz, dx);
  return rockProfile(th, Math.hypot(dx, dz) - footR(th));
}
