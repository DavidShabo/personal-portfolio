import { lerp, sinBump, smoothstep } from "../math";

/**
 * The bending model for the bow's limbs.
 *
 * Each limb is a 2D centre line in the bow's (Y, Z) plane, described by its curvature as a
 * function of the distance q (0..1) from the grip to the tip. The rest shape comes from three
 * curvature bumps (reflex out of the grip, the working limb, the sharp knee where the stiff ear
 * starts); drawing adds a fourth, uniform bend over the working part of the limb.
 *
 * To pose the bow for a draw, `solveLimb` bisects on that extra bend until the string, laid from
 * the nock over the ear to the tip, has the same length it had when braced. Integration and the
 * search are allocation-free so they can run every frame.
 *
 * Bow space: limbs along Y, +Z toward the archer (the string side), the arrow points down -Z.
 */

/** Rings per limb, from the centre of the grip to the tip. */
export const LIMB_SEG = 48;
/** Vertices around the limb section. */
export const LIMB_RAD = 16;
/** Brace height: the string's distance behind the grip at rest. */
export const STRING_REST_Z = 0.25;
/** How far the nock travels toward the archer at full draw. */
export const DRAW_LENGTH = 0.62;

/** Where the string loop sits on the tip: along the ear, and out from its centre line. */
export const SEAT_ALONG = 0.03;
export const STRING_R = 0.0041;
/** Radius of the thicker serving wound round the centre of the string. */
export const SERVING_R = 0.0054;
export const SEAT_OUT = 0.0068 + STRING_R;
/** Nocking point on the string, relative to the grip. */
export const NOCK_X = 0.045;
export const NOCK_Y = 0.012;
/** Half-length of the rigid grip above and below its centre; only the limb beyond bends. */
export const GRIP_HALF_UP = 0.124;
export const GRIP_HALF_DOWN = 0.104;

export interface LimbSpec {
  /** +1 upper limb, -1 lower limb */
  sign: 1 | -1;
  /** length along the centre line */
  L: number;
  /** curvature amplitudes: reflex out of the grip, working limb, knee */
  a1: number;
  a2: number;
  a3: number;
  /** sideways offset of the tip (X), so the string clears the riser */
  sweep: number;
}
/** The upper limb is slightly longer and softer than the lower one. */
export const UPPER: LimbSpec = { sign: 1, L: 1.18, a1: 1.0, a2: 3.0, a3: 26, sweep: 0.034 };
export const LOWER: LimbSpec = { sign: -1, L: 1.12, a1: 0.85, a2: 3.2, a3: 27.5, sweep: 0.03 };

function kappa(sp: LimbSpec, q: number, bend: number) {
  return (
    -sp.a1 * sinBump(q, 0.1, 0.36) + // reflexed just out of the grip
    sp.a2 * sinBump(q, 0.28, 0.8) + // the working limb sweeps back toward the archer
    -sp.a3 * sinBump(q, 0.79, 0.87) + // the knee where the stiff ear is set on
    bend * sinBump(q, 0.12, 0.8)
  );
}

/** Ring stations: denser where the limb turns hard (the knee) and where the grip fades out. */
function ringStations() {
  const M = 2000;
  const cum = new Float64Array(M + 1);
  for (let i = 1; i <= M; i++) {
    const q = (i - 0.5) / M;
    cum[i] = cum[i - 1] + 1 + 2.6 * sinBump(q, 0.72, 0.95) + 0.8 * sinBump(q, 0.04, 0.22);
  }
  const out = new Float64Array(LIMB_SEG + 1);
  let j = 0;
  for (let i = 0; i <= LIMB_SEG; i++) {
    const target = (i / LIMB_SEG) * cum[M];
    while (j < M && cum[j + 1] < target) j++;
    const f = (target - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
    out[i] = Math.min(1, (j + f) / M);
  }
  out[LIMB_SEG] = 1;
  return out;
}
/** q (0..1 along the limb) of each ring. */
export const STATIONS = ringStations();

/** Half-width (across the bow) and half-thickness (toward the archer) of the section at s. */
export function section(sp: LimbSpec, s: number): [number, number] {
  const q = s / sp.L;
  const gripHalf = sp.sign > 0 ? GRIP_HALF_UP : GRIP_HALF_DOWN;
  // grip -> limb -> knee -> ear
  let rx = 0.027;
  let rn = 0.0235;
  const f = smoothstep(gripHalf - 0.01, gripHalf + 0.09, s);
  const limbRx = lerp(0.034, 0.02, smoothstep(0.18, 0.78, q));
  const limbRn = lerp(0.0148, 0.0108, smoothstep(0.18, 0.78, q));
  rx = lerp(rx, limbRx, f);
  rn = lerp(rn, limbRn, f);
  const ear = smoothstep(0.79, 0.87, q);
  rx = lerp(rx, lerp(0.0122, 0.0088, smoothstep(0.87, 1, q)), ear);
  rn = lerp(rn, lerp(0.0138, 0.0098, smoothstep(0.87, 1, q)), ear);
  // cord wraps sit proud of the surface
  const gripWrapEnd = sp.sign > 0 ? 0.062 : 0.1;
  if (s < gripWrapEnd) {
    rx += 0.0016;
    rn += 0.0016;
  }
  const knee = sinBump(q, 0.785, 0.885);
  rx += 0.0022 * Math.min(1, knee * 3);
  rn += 0.0022 * Math.min(1, knee * 3);
  return [rx, rn];
}

export interface LimbState {
  sp: LimbSpec;
  /** centre line per ring: Y along the bow, Z toward the archer, P the tangent angle, X the sweep */
  Y: Float64Array;
  Z: Float64Array;
  P: Float64Array;
  X: Float64Array;
  /** section half-width and half-thickness per ring */
  rx: Float64Array;
  rn: Float64Array;
  /** string length on this side when braced */
  restLen: number;
  /** string points in limb space: seat on the tip, contact on the ear's belly */
  tY: number;
  tZ: number;
  cY: number;
  cZ: number;
}

export function makeLimbState(sp: LimbSpec): LimbState {
  const n = LIMB_SEG + 1;
  const st: LimbState = {
    sp,
    Y: new Float64Array(n),
    Z: new Float64Array(n),
    P: new Float64Array(n),
    X: new Float64Array(n),
    rx: new Float64Array(n),
    rn: new Float64Array(n),
    restLen: 0,
    tY: 0,
    tZ: 0,
    cY: 0,
    cZ: 0,
  };
  for (let i = 0; i < n; i++) {
    const q = STATIONS[i];
    const [rx, rn] = section(sp, q * sp.L);
    st.rx[i] = rx;
    st.rn[i] = rn;
    st.X[i] = sp.sweep * smoothstep(0.12, 0.98, q);
  }
  return st;
}

/** Walk the limb out from the grip, turning by the curvature (midpoint rule, 3 substeps per ring). */
export function integrate(st: LimbState, bend: number) {
  const { sp, Y, Z, P } = st;
  let y = 0;
  let z = 0;
  let phi = 0;
  Y[0] = 0;
  Z[0] = 0;
  P[0] = 0;
  const SUB = 3;
  for (let i = 1; i <= LIMB_SEG; i++) {
    const qa = STATIONS[i - 1];
    const qb = STATIONS[i];
    const ds = ((qb - qa) * sp.L) / SUB;
    for (let m = 0; m < SUB; m++) {
      const qm = qa + ((m + 0.5) / SUB) * (qb - qa);
      const k = kappa(sp, qm, bend);
      const mid = phi + k * ds * 0.5;
      y += Math.cos(mid) * ds;
      z += Math.sin(mid) * ds;
      phi += k * ds;
    }
    Y[i] = y;
    Z[i] = z;
    P[i] = phi;
  }
}

/**
 * Lay the string from the nock to the tip seat. On a braced recurve it rests on the belly of
 * the ear and lifts off as the bow is drawn; find that contact as the point the string has to
 * wrap over. Returns the string's length on this side.
 */
export function layString(st: LimbState, zN: number) {
  const N = LIMB_SEG;
  const yN = NOCK_Y * st.sp.sign;
  const pe = st.P[N];
  st.tY = st.Y[N] + Math.cos(pe) * SEAT_ALONG - Math.sin(pe) * SEAT_OUT;
  st.tZ = st.Z[N] + Math.sin(pe) * SEAT_ALONG + Math.cos(pe) * SEAT_OUT;
  const mT = (st.tZ - zN) / (st.tY - yN);
  let best = -Infinity;
  let bi = -1;
  for (let i = Math.floor(N * 0.55); i <= N; i++) {
    const off = st.rn[i] + STRING_R;
    const by = st.Y[i] - Math.sin(st.P[i]) * off;
    const bz = st.Z[i] + Math.cos(st.P[i]) * off;
    const m = (bz - zN) / (by - yN);
    if (m > best) {
      best = m;
      bi = i;
    }
  }
  const off = st.rn[bi] + STRING_R;
  const by = st.Y[bi] - Math.sin(st.P[bi]) * off;
  const bz = st.Z[bi] + Math.cos(st.P[bi]) * off;
  if (best > mT) {
    st.cY = by;
    st.cZ = bz;
  } else {
    // free string: keep the would-be contact on the straight line so nothing jumps
    const f = (by - yN) / (st.tY - yN);
    st.cY = yN + (st.tY - yN) * f;
    st.cZ = zN + (st.tZ - zN) * f;
  }
  return Math.hypot(st.cY - yN, st.cZ - zN) + Math.hypot(st.tY - st.cY, st.tZ - st.cZ);
}

/** Bend the limb until the string, pulled back to zN, keeps its braced length (22 bisection steps). */
export function solveLimb(st: LimbState, zN: number) {
  let lo = -3;
  let hi = 10;
  for (let it = 0; it < 22; it++) {
    const mid = (lo + hi) * 0.5;
    integrate(st, mid);
    if (layString(st, zN) > st.restLen) lo = mid;
    else hi = mid;
  }
  integrate(st, (lo + hi) * 0.5);
  layString(st, zN);
}

/** A limb in its braced rest pose, with its string length recorded. */
export function bracedLimb(sp: LimbSpec) {
  const st = makeLimbState(sp);
  integrate(st, 0);
  st.restLen = layString(st, STRING_REST_Z);
  return st;
}
