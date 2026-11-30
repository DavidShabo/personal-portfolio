/**
 * Small numeric helpers shared by every part of the intro. Procedural shapes and
 * textures are built from these with fixed seeds, so changing a formula here changes
 * what is drawn.
 */

export type Rng = () => number;

/** Seeded PRNG (mulberry32): the same seed always gives the same sequence in 0..1. */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Hermite step from 0 at `a` to 1 at `b` (GLSL smoothstep). */
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Cubic ease-in-out on 0..1. */
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** sin² window: 0 outside (a, b), rising to 1 halfway between. */
export const sinBump = (q: number, a: number, b: number) =>
  q <= a || q >= b ? 0 : Math.sin((Math.PI * (q - a)) / (b - a)) ** 2;

/* ------------------------------------------------------------------ */
/* Hash and value noise                                                */
/* ------------------------------------------------------------------ */

export type Hash2 = (x: number, y: number) => number;

/** The classic fract(sin(dot(p, k)) * c) lattice hash, 0..1. */
const sineHash =
  (c: number): Hash2 =>
  (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * c;
    return s - Math.floor(s);
  };

/** Lattice hash used by the landscape. */
export const hash2 = sineHash(43758.5453123);
/**
 * The same hash with the constant cut to four decimals. The sanctuary's rock outcrop and
 * boulders were shaped with this variant, so it is kept to leave their shape unchanged.
 */
export const hash2Short = sineHash(43758.5453);

/** A repeatable pseudo-random number for an integer key, 0..1. */
export const hash1 = (k: number) => hash2(k * 1.37 + 0.5, k * 2.71 + 3.3);

/** Smooth 2D value noise on the integer lattice, 0..1. */
export function valueNoise2(x: number, y: number, hash: Hash2 = hash2) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}
