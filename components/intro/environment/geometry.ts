import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lerp, rng, type Rng } from "../math";

/**
 * Geometry builders for the sanctuary. Most pieces are merged into a few large meshes, so every
 * builder returns non-indexed geometry with the same attributes (see `bake`): position, normal,
 * color (a per-vertex tint) and aEdge (how worn an edge is).
 */

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Linear colour from an sRGB hex, optionally scaled. */
export const col = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);

interface BakeOpts {
  color?: THREE.Color;
  /** wear factor for every vertex, or "auto" from the face normal (chamfers = 1) */
  edge?: number | "auto";
  keepUv?: boolean;
  matrix?: THREE.Matrix4;
}

/** Normalise a geometry for merging: non-indexed, normal + color + aEdge (+ uv). */
export function bake(geo: THREE.BufferGeometry, o: BakeOpts = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (geo !== g) geo.dispose();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (o.matrix) g.applyMatrix4(o.matrix);
  if (!o.keepUv) g.deleteAttribute("uv");
  g.deleteAttribute("uv1");
  const n = g.attributes.position.count;
  if (!g.attributes.color) {
    const c = new Float32Array(n * 3).fill(1);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  if (o.color) {
    const c = g.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) c.setXYZ(i, c.getX(i) * o.color.r, c.getY(i) * o.color.g, c.getZ(i) * o.color.b);
  }
  if (!g.attributes.aEdge) {
    const e = new Float32Array(n);
    if (o.edge === "auto") {
      const nr = g.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < n; i += 3) {
        // use the face normal from the first vertex (convex hulls are flat-shaded)
        const m = Math.max(Math.abs(nr.getX(i)), Math.abs(nr.getY(i)), Math.abs(nr.getZ(i)));
        const v = m < 0.97 ? 1 : 0;
        e[i] = e[i + 1] = e[i + 2] = v;
      }
    } else if (typeof o.edge === "number") e.fill(o.edge);
    g.setAttribute("aEdge", new THREE.BufferAttribute(e, 1));
  }
  return g;
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
/** Position, YXZ rotation and scale as a matrix. */
export function mat(p: THREE.Vector3, rx = 0, ry = 0, rz = 0, s: THREE.Vector3 = V(1, 1, 1)) {
  _q.setFromEuler(_e.set(rx, ry, rz, "YXZ"));
  return new THREE.Matrix4().compose(p, _q, s);
}
/** A matrix that maps the unit Y axis (0..1) onto the segment a -> b. */
export function segMat(a: THREE.Vector3, b: THREE.Vector3, sx = 1) {
  const d = V().subVectors(b, a);
  const len = d.length();
  _q.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return new THREE.Matrix4().compose(a, _q, V(sx, len, sx));
}

/** A unit cube with worn chamfers and a few chipped corners. */
export function chippedBlock(r: Rng, c = 0.055, chip = 0.45) {
  const pts: THREE.Vector3[] = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        const k = r() < chip ? 1.8 + r() * 2.6 : 1;
        const cx = c * k * (0.6 + r() * 0.8);
        const cy = c * k * (0.6 + r() * 0.8);
        const cz = c * k * (0.6 + r() * 0.8);
        pts.push(
          V(sx * (0.5 - cx), sy * 0.5, sz * (0.5 - cz)),
          V(sx * 0.5, sy * (0.5 - cy), sz * (0.5 - cz)),
          V(sx * (0.5 - cx), sy * (0.5 - cy), sz * 0.5),
        );
      }
  return bake(new ConvexGeometry(pts), { edge: "auto" });
}

/* ------------------------------------------------------------------ */
/* Column shafts                                                       */
/* ------------------------------------------------------------------ */

export interface ShaftOpts {
  /** height of this piece */
  h: number;
  /** the full column height (for taper and entasis) */
  full: number;
  rb: number;
  rt: number;
  broken: boolean;
  capBottom?: boolean;
  capTop?: boolean;
  /** vertices across each flute */
  sub: number;
  seed: number;
  /** let the upper drums slip sideways by up to this much */
  slip?: number;
  /** drum heights; generated when omitted */
  drums?: number[];
}

/** Flutes around a Doric shaft. */
const FLUTES = 20;
/** Shade of the joint ring between drums, so it reads as a thin dark line. */
const JOINT_SHADE = 0.6;

/** Accumulates the rings and caps of a fluted shaft into one indexed geometry. */
class ShaftBuilder {
  pos: number[] = [];
  cols: number[] = [];
  edges: number[] = [];
  idx: number[] = [];
  /** vertices across each flute, and per ring */
  readonly sub: number;
  readonly per: number;

  constructor(private o: ShaftOpts) {
    this.sub = o.sub;
    this.per = FLUTES * (o.sub + 1);
  }

  /** Radius at height y: linear taper plus a slight swelling (entasis). */
  radius(y: number) {
    const t = Math.min(1, Math.max(0, y / this.o.full));
    return lerp(this.o.rb, this.o.rt, t) + this.o.rb * 0.024 * Math.sin(Math.PI * t);
  }

  /** A fluted ring at height yf(angle); returns the index of its first vertex. */
  ring(yf: (th: number) => number, scale: number, shade: number, rot: number, ox: number, oz: number, e: number) {
    const { pos, cols, edges, sub } = this;
    const start = pos.length / 3;
    for (let i = 0; i < FLUTES; i++)
      for (let s = 0; s <= sub; s++) {
        const f = s / sub;
        const th = ((i + f) / FLUTES) * Math.PI * 2 + rot;
        const yy = yf(th);
        const t = 2 * f - 1;
        const rr = this.radius(yy) * scale * (1 - 0.07 * Math.sqrt(Math.max(0, 1 - t * t)));
        pos.push(Math.cos(th) * rr + ox, yy, Math.sin(th) * rr + oz);
        cols.push(shade, shade, shade);
        edges.push(e);
      }
    return start;
  }

  /** Quads between two rings. */
  band(a: number, b: number) {
    const { idx, sub } = this;
    for (let i = 0; i < FLUTES; i++)
      for (let s = 0; s < sub; s++) {
        const k = i * (sub + 1) + s;
        idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
      }
  }

  /** Close a ring with a fan to (ox, cy, oz), on its own copy of the ring so it gets flat-ish normals. */
  fan(ringStart: number, cy: number, ox: number, oz: number, up: boolean, shade: number, e: number) {
    const { pos, cols, edges, idx, per } = this;
    const dup = pos.length / 3;
    for (let k = 0; k < per; k++) {
      pos.push(pos[(ringStart + k) * 3], pos[(ringStart + k) * 3 + 1], pos[(ringStart + k) * 3 + 2]);
      cols.push(shade, shade, shade);
      edges.push(e);
    }
    const c = pos.length / 3;
    pos.push(ox, cy, oz);
    cols.push(shade, shade, shade);
    edges.push(e);
    for (let k = 0; k < per - 1; k++) {
      if (up) idx.push(c, dup + k + 1, dup + k);
      else idx.push(c, dup + k, dup + k + 1);
    }
    if (up) idx.push(c, dup, dup + per - 1);
    else idx.push(c, dup + per - 1, dup);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.cols, 3));
    g.setAttribute("aEdge", new THREE.Float32BufferAttribute(this.edges, 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return bake(g);
  }
}

/**
 * A Doric shaft: 20 shallow flutes meeting in sharp ridges, entasis, separate drums with a dark
 * joint, and optionally a ragged break on top.
 */
export function makeShaft(o: ShaftOpts) {
  const r = rng(o.seed);
  const sb = new ShaftBuilder(o);
  let drums = o.drums;
  if (!drums) {
    drums = [0];
    let y = 0;
    while (o.h - y > 1.3) {
      y += 0.85 + r() * 0.3;
      drums.push(y);
    }
    drums.push(o.h);
  }
  // the ragged top of a broken shaft: how far below the drum top the break is, by angle
  const p1 = r() * 6.28;
  const p2 = r() * 6.28;
  const p3 = r() * 6.28;
  const jag = (th: number) =>
    0.03 + 0.3 * (0.5 + 0.25 * Math.sin(th + p1) + 0.15 * Math.sin(2 * th + p2) + 0.1 * Math.sin(5 * th + p3));
  let ox = 0;
  let oz = 0;
  let rot = 0;
  for (let d = 0; d < drums.length - 1; d++) {
    const y0 = drums[d];
    const y1 = drums[d + 1];
    const last = d === drums.length - 2;
    const shade = (0.9 + r() * 0.16) * (d === 0 ? 0.88 : 1);
    if (d > 0 && o.slip) {
      ox += (r() - 0.5) * o.slip;
      oz += (r() - 0.5) * o.slip;
      rot += (r() - 0.5) * 0.04;
    }
    const a = sb.ring(() => y0, 0.965, shade * JOINT_SHADE, rot, ox, oz, 0);
    const b = sb.ring(() => y0 + 0.022, 1, shade, rot, ox, oz, 0);
    sb.band(a, b);
    if (last && o.broken) {
      const top = (th: number) => Math.max(y0 + 0.06, y1 - jag(th));
      const c = sb.ring(top, 0.985, shade * 1.05, rot, ox, oz, 0.4);
      sb.band(b, c);
      sb.fan(c, y1 - 0.2 - r() * 0.08, ox, oz, true, shade * 1.08, 1);
    } else {
      const c = sb.ring(() => y1 - 0.022, 1, shade, rot, ox, oz, 0);
      const e = sb.ring(() => y1, 0.965, shade * JOINT_SHADE, rot, ox, oz, 0);
      sb.band(b, c);
      sb.band(c, e);
      if (last && o.capTop) sb.fan(e, y1, ox, oz, true, shade, 0.6);
    }
    if (d === 0 && o.capBottom) sb.fan(a, y0, ox, oz, false, shade, 0.6);
  }
  return sb.build();
}

/** Echinus with three annulets, and a square abacus. Origin = top of the shaft. */
export function makeCapital(r: Rng, rt: number) {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rt * 0.96, 0),
    new THREE.Vector2(rt, 0.02),
    new THREE.Vector2(rt, 0.055),
    new THREE.Vector2(rt * 1.035, 0.064),
    new THREE.Vector2(rt * 1.0, 0.078),
    new THREE.Vector2(rt * 1.04, 0.088),
    new THREE.Vector2(rt * 1.005, 0.1),
    new THREE.Vector2(rt * 1.045, 0.11),
  ];
  for (let i = 1; i <= 7; i++) {
    const t = i / 7;
    pts.push(new THREE.Vector2(rt * 1.045 + rt * 0.6 * Math.pow(Math.sin((t * Math.PI) / 2), 0.62), 0.11 + 0.19 * t));
  }
  pts.push(new THREE.Vector2(rt * 0.4, 0.3));
  const ech = bake(new THREE.LatheGeometry(pts, 40), { edge: 0 });
  const abW = rt * 3.25;
  const ab = chippedBlock(r, 0.05, 0.6);
  ab.applyMatrix4(mat(V(0, 0.3 + 0.095, 0), 0, r() * 0.05, 0, V(abW, 0.19, abW)));
  // slightly lighter than the shaft
  return bake(mergeGeometries([ech, ab])!, { color: col(0xfff6ea) });
}

/* ------------------------------------------------------------------ */
/* Plants                                                              */
/* ------------------------------------------------------------------ */

/** A tube along a curve with a radius profile and a lumpy surface (`gnarl`), for branches. */
export function makeTube(curve: THREE.Curve<THREE.Vector3>, segs: number, radial: number, rad: (t: number) => number, gnarl: number, r: Rng) {
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [];
  const idx: number[] = [];
  const ph1 = r() * 6.28;
  const ph2 = r() * 6.28;
  const P = V();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const bump = 1 + gnarl * (0.55 * Math.sin(a * 3 + t * 9 + ph1) + 0.3 * Math.sin(a * 5 - t * 14 + ph2));
      const rr = rad(t) * bump;
      pos.push(
        P.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * rr,
        P.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * rr,
        P.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * rr,
      );
    }
  }
  const W = radial + 1;
  for (let i = 0; i < segs; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * W + j;
      const b = i * W + j + 1;
      const c = (i + 1) * W + j;
      const d = (i + 1) * W + j + 1;
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A tuft of dry grass blades, unit height. */
export function makeTuftGeometry(r: Rng) {
  const pos: number[] = [];
  const nor: number[] = [];
  const cl: number[] = [];
  const B = 8;
  for (let b = 0; b < B; b++) {
    const a = (b / B) * Math.PI * 2 + r() * 0.6;
    const lean = 0.25 + r() * 0.45;
    const h = 0.55 + r() * 0.45;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const base = V(ca * 0.03, 0, sa * 0.03);
    const mid = V(ca * lean * 0.35 * h, 0.55 * h, sa * lean * 0.35 * h);
    const tip = V(ca * lean * h, 0.95 * h, sa * lean * h);
    const wv = V(-sa, 0, ca).multiplyScalar(0.028);
    const vs = [
      [base.clone().sub(wv), 0.45],
      [base.clone().add(wv), 0.45],
      [mid.clone().add(wv.clone().multiplyScalar(0.6)), 0.85],
      [base.clone().sub(wv), 0.45],
      [mid.clone().add(wv.clone().multiplyScalar(0.6)), 0.85],
      [mid.clone().sub(wv.clone().multiplyScalar(0.6)), 0.85],
      [mid.clone().sub(wv.clone().multiplyScalar(0.6)), 0.85],
      [mid.clone().add(wv.clone().multiplyScalar(0.6)), 0.85],
      [tip, 1.25],
    ] as [THREE.Vector3, number][];
    const n = V(ca * 0.35, 1, sa * 0.35).normalize();
    for (const [p, k] of vs) {
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      cl.push(k, k, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(cl, 3));
  return g;
}

/** A wildflower: a stalk and a five-petalled head, unit height. */
export function makeFlowerGeometry() {
  const pos: number[] = [];
  const nor: number[] = [];
  const cl: number[] = [];
  const push = (p: number[], n: number[], c: number[]) => {
    pos.push(...p);
    nor.push(...n);
    cl.push(...c);
  };
  const stalk = [0.12, 0.2, 0.05];
  push([-0.012, 0, 0], [0, 0.3, 1], stalk);
  push([0.012, 0, 0], [0, 0.3, 1], stalk);
  push([0, 1, 0], [0, 0.3, 1], stalk);
  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2;
    const a1 = a0 + 0.9;
    const am = (a0 + a1) / 2;
    const R = 0.13;
    push([0, 1, 0], [0, 1, 0], [1, 1, 1]);
    push([Math.cos(a1) * R * 0.7, 1.03, Math.sin(a1) * R * 0.7], [0, 1, 0], [1, 1, 1]);
    push([Math.cos(am) * R, 1.06, Math.sin(am) * R], [0, 1, 0], [1, 1, 1]);
    push([0, 1, 0], [0, 1, 0], [1, 1, 1]);
    push([Math.cos(am) * R, 1.06, Math.sin(am) * R], [0, 1, 0], [1, 1, 1]);
    push([Math.cos(a0) * R * 0.7, 1.03, Math.sin(a0) * R * 0.7], [0, 1, 0], [1, 1, 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(cl, 3));
  return g;
}
