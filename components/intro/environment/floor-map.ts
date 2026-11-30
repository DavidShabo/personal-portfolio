import * as THREE from "three";
import { rng, type Rng } from "../math";
import { V } from "./geometry";
import { FIRE_POS, FLOOR_MIN, FLOOR_SIZE } from "./layout";

/**
 * The floor map: one RGBA texture over the terrace, read by the paving material (see
 * materials.ts, TP_FLOOR). Each channel is painted on its own canvas:
 *   R  tone: grime in the joints, paths polished by feet, rain stains, soot (0.5 = neutral)
 *   G  ochre inlay: a sun rosette under the archer and a meander frame
 *   B  red inlay
 *   A  sunlight: long painted shadows, used on phones where there is no shadow map
 */

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}
/** Something that casts a painted shadow: a column, a box outline, or a soft blob. */
export type Caster =
  | { kind: "cyl"; x: number; z: number; r: number; h: number }
  | { kind: "box"; pts: THREE.Vector3[] }
  | { kind: "blob"; p: THREE.Vector3; r: number };

/** Paths across the terrace, worn by feet, as polylines in (x, z). */
export const FOOT_PATHS: [number, number][][] = [
  [
    [7.0, -3.4],
    [4.6, -2.7],
    [2.2, -1.2],
    [0.3, 0.2],
  ],
  [
    [0.2, 0.3],
    [0.7, -2.6],
    [0.3, -5.6],
    [0.6, -8.6],
  ],
  [
    [-0.6, 0.2],
    [-2.3, -1.4],
    [-3.6, -3.3],
  ],
  [
    [0.4, 0.6],
    [0.9, 2.4],
    [0.5, 5.2],
  ],
];

function canvas2d(n: number, fill: string) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = fill;
  g.fillRect(0, 0, n, n);
  return g;
}

/**
 * A transparent N x N canvas to paint one channel on before it is blurred. Setting `filter` on a
 * context blurs every stroke and fill separately, which took many seconds for the hundreds of
 * marks painted here; painting them sharp and blurring the finished layer once looks the same.
 */
function layer2d(n: number) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  return c.getContext("2d")!;
}

/** Blur a painted layer once and lay it over a canvas filled with `base`. */
function blurOnto(n: number, base: string, layer: CanvasRenderingContext2D, blurPx: number) {
  const out = canvas2d(n, base);
  out.filter = `blur(${blurPx.toFixed(1)}px)`;
  out.drawImage(layer.canvas, 0, 0);
  out.filter = "none";
  return out;
}

/** Convex hull of 2D points (monotone chain). */
function hull2(pts: [number, number][]) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: [number, number][] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Map size in pixels, pixels per metre, and world -> pixel. */
interface MapFrame {
  N: number;
  S: number;
  X: (x: number) => number;
}

/** Strokes along each path with a little jitter. */
function strokePaths(g: CanvasRenderingContext2D, f: MapFrame, r: Rng, n: number, style: () => string, width: () => number, jitter: number) {
  for (const path of FOOT_PATHS) {
    for (let k = 0; k < n; k++) {
      g.strokeStyle = style();
      g.lineWidth = width() * f.S;
      g.beginPath();
      path.forEach(([x, z], i) => {
        const jx = f.X(x + (r() - 0.5) * jitter);
        const jz = f.X(z + (r() - 0.5) * jitter);
        if (i === 0) g.moveTo(jx, jz);
        else g.lineTo(jx, jz);
      });
      g.stroke();
    }
  }
}

/* ------------------------------------------------------------------ */
/* Channels                                                            */
/* ------------------------------------------------------------------ */

function paintTone(f: MapFrame, slabs: Rect[], casters: Caster[], r: Rng) {
  const { N, S, X } = f;
  const T = layer2d(N);
  // grime in the joints
  T.strokeStyle = "rgba(30,24,20,0.4)";
  T.lineWidth = Math.max(1.5, 0.045 * S);
  for (const s of slabs) T.strokeRect(X(s.x0), X(s.z0), (s.x1 - s.x0) * S, (s.z1 - s.z0) * S);
  // polished by feet
  strokePaths(T, f, r, 70, () => `rgba(255,248,232,${0.025 + r() * 0.03})`, () => 0.35 + r() * 0.7, 0.5);
  // rain stains
  for (let i = 0; i < 60; i++) {
    const x = FLOOR_MIN + 1 + r() * (FLOOR_SIZE - 2);
    const z = FLOOR_MIN + 1 + r() * (FLOOR_SIZE - 2);
    const big = 0.2 + r() * 0.7;
    for (let k = 0; k < 7; k++) {
      T.fillStyle = `rgba(25,22,18,${0.05 + r() * 0.07})`;
      T.beginPath();
      T.ellipse(X(x + (r() - 0.5) * big), X(z + (r() - 0.5) * big), big * (0.3 + r() * 0.6) * S, big * (0.2 + r() * 0.4) * S, r() * 3, 0, Math.PI * 2);
      T.fill();
    }
  }
  // soot around the brazier
  const soot = T.createRadialGradient(X(FIRE_POS.x), X(FIRE_POS.z), 0, X(FIRE_POS.x), X(FIRE_POS.z), 1.1 * S);
  soot.addColorStop(0, "rgba(10,8,6,0.75)");
  soot.addColorStop(0.5, "rgba(10,8,6,0.35)");
  soot.addColorStop(1, "rgba(10,8,6,0)");
  T.fillStyle = soot;
  T.fillRect(0, 0, N, N);
  // damp and grime gather where things meet the floor
  for (const c of casters) {
    if (c.kind !== "cyl") continue;
    const rad = c.r * 1.9;
    const g = T.createRadialGradient(X(c.x), X(c.z), c.r * 0.6 * S, X(c.x), X(c.z), rad * S);
    g.addColorStop(0, "rgba(20,16,12,0.45)");
    g.addColorStop(1, "rgba(20,16,12,0)");
    T.fillStyle = g;
    T.beginPath();
    T.arc(X(c.x), X(c.z), rad * S, 0, Math.PI * 2);
    T.fill();
  }
  return blurOnto(N, "rgb(128,128,128)", T, Math.max(1, 0.02 * S));
}

const ink = (g: CanvasRenderingContext2D, a = 0.9) => {
  g.fillStyle = `rgba(255,255,255,${a})`;
  g.strokeStyle = `rgba(255,255,255,${a})`;
};

/** The sun-ray rosette under the archer: an ochre disc, rays and rings, with red rings of dots. */
function paintRosette({ S, X }: MapFrame, G: CanvasRenderingContext2D, C: CanvasRenderingContext2D) {
  const cx = 0;
  const cz = 0;
  ink(G);
  G.beginPath();
  G.arc(X(cx), X(cz), 0.42 * S, 0, Math.PI * 2);
  G.fill();
  G.lineWidth = 0.07 * S;
  G.beginPath();
  G.arc(X(cx), X(cz), 0.55 * S, 0, Math.PI * 2);
  G.stroke();
  const RAYS = 24;
  for (let i = 0; i < RAYS; i++) {
    const a = (i / RAYS) * Math.PI * 2 + 0.07;
    const long = i % 2 === 0;
    const r1 = long ? 2.1 : 1.45;
    const hw = long ? 0.075 : 0.055;
    G.beginPath();
    G.moveTo(X(cx + Math.cos(a - hw) * 0.64), X(cz + Math.sin(a - hw) * 0.64));
    G.lineTo(X(cx + Math.cos(a) * r1), X(cz + Math.sin(a) * r1));
    G.lineTo(X(cx + Math.cos(a + hw) * 0.64), X(cz + Math.sin(a + hw) * 0.64));
    G.closePath();
    G.fill();
  }
  G.lineWidth = 0.09 * S;
  G.beginPath();
  G.arc(X(cx), X(cz), 2.33 * S, 0, Math.PI * 2);
  G.stroke();
  ink(C);
  C.lineWidth = 0.05 * S;
  C.beginPath();
  C.arc(X(cx), X(cz), 0.64 * S, 0, Math.PI * 2);
  C.stroke();
  for (let a = 0; a < Math.PI * 2; a += 0.085) {
    C.beginPath();
    C.arc(X(cx + Math.cos(a) * 2.52), X(cz + Math.sin(a) * 2.52), 0.045 * S, 0, Math.PI * 2);
    C.fill();
  }
}

/** A meander band framing the archer's ground: ochre border lines, a red key pattern between them. */
function paintMeander({ S, X }: MapFrame, G: CanvasRenderingContext2D, C: CanvasRenderingContext2D) {
  const BW = 0.42;
  const sides: [number, number, number, number][] = [
    [-3.1, -5.0, 3.4, -5.0],
    [3.4, -5.0, 3.4, 3.6],
    [3.4, 3.6, -3.1, 3.6],
    [-3.1, 3.6, -3.1, -5.0],
  ];
  for (const [ax, az, bx, bz] of sides) {
    const len = Math.hypot(bx - ax, bz - az);
    const dx = (bx - ax) / len;
    const dz = (bz - az) / len;
    // inward normal (the band runs clockwise around the frame)
    const nx = -dz;
    const nz = dx;
    const P = (t: number, q: number): [number, number] => [X(ax + dx * t + nx * q * BW), X(az + dz * t + nz * q * BW)];
    ink(G, 0.85);
    G.lineWidth = 0.035 * S;
    for (const q of [-0.05, 1.05]) {
      G.beginPath();
      G.moveTo(...P(0, q));
      G.lineTo(...P(len, q));
      G.stroke();
    }
    ink(C, 0.9);
    C.lineWidth = 0.05 * S;
    C.lineJoin = "miter";
    C.beginPath();
    C.moveTo(...P(0, 0.12));
    C.lineTo(...P(len, 0.12));
    C.stroke();
    const u = BW;
    for (let t = 0.1; t < len - u; t += u) {
      C.beginPath();
      C.moveTo(...P(t, 0.12));
      C.lineTo(...P(t, 0.88));
      C.lineTo(...P(t + u * 0.76, 0.88));
      C.lineTo(...P(t + u * 0.76, 0.36));
      C.lineTo(...P(t + u * 0.3, 0.36));
      C.lineTo(...P(t + u * 0.3, 0.62));
      C.stroke();
    }
  }
}

/** Rub an inlay away: under the archer's feet, along the paths, and in random patches. */
function rubAway(f: MapFrame, g: CanvasRenderingContext2D, seed: number) {
  const { N, S, X } = f;
  const q = rng(seed);
  const rg = g.createRadialGradient(X(0.25), X(0.45), 0, X(0.25), X(0.45), 1.3 * S);
  rg.addColorStop(0, "rgba(0,0,0,0.92)");
  rg.addColorStop(0.6, "rgba(0,0,0,0.55)");
  rg.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = rg;
  g.fillRect(0, 0, N, N);
  g.lineCap = "round";
  strokePaths(g, f, q, 18, () => `rgba(0,0,0,${0.08 + q() * 0.08})`, () => 0.4 + q() * 0.6, 0.4);
  for (let i = 0; i < 70; i++) {
    const x = -4 + q() * 8;
    const z = -5.6 + q() * 9.6;
    g.fillStyle = `rgba(0,0,0,${0.35 + q() * 0.6})`;
    g.beginPath();
    g.ellipse(X(x), X(z), (0.12 + q() * 0.6) * S, (0.08 + q() * 0.4) * S, q() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

/** Long shadows of the casters, projected away from the sun and blurred. */
function paintShadows({ N, S, X }: MapFrame, casters: Caster[], sun: THREE.Vector3) {
  const L = layer2d(N);
  L.fillStyle = "rgba(0,0,0,0.92)";
  L.strokeStyle = "rgba(0,0,0,0.92)";
  L.lineCap = "round";
  const proj = (p: THREE.Vector3): [number, number] => {
    const t = p.y / Math.max(sun.y, 0.05);
    return [X(p.x - sun.x * t), X(p.z - sun.z * t)];
  };
  for (const c of casters) {
    if (c.kind === "cyl") {
      L.lineWidth = c.r * 2 * S;
      L.beginPath();
      L.moveTo(X(c.x), X(c.z));
      L.lineTo(...proj(V(c.x, c.h, c.z)));
      L.stroke();
    } else if (c.kind === "box") {
      const h = hull2(c.pts.map(proj));
      L.beginPath();
      h.forEach((p, i) => (i === 0 ? L.moveTo(p[0], p[1]) : L.lineTo(p[0], p[1])));
      L.closePath();
      L.fill();
    } else {
      const [px, pz] = proj(c.p);
      const q = rng(Math.floor(c.p.x * 100 + c.p.z * 7));
      for (let k = 0; k < 9; k++) {
        L.fillStyle = `rgba(0,0,0,${0.25 + q() * 0.3})`;
        L.beginPath();
        L.ellipse(px + (q() - 0.5) * c.r * 1.6 * S, pz + (q() - 0.5) * c.r * 3 * S, c.r * (0.2 + q() * 0.35) * S, c.r * (0.4 + q() * 0.7) * S, 0, 0, Math.PI * 2);
        L.fill();
      }
    }
  }
  return blurOnto(N, "white", L, Math.max(1, 0.035 * S));
}

/** Pack the red channel of four canvases into one RGBA texture. */
function packChannels(N: number, channels: CanvasRenderingContext2D[], maxAniso: number) {
  const data = channels.map((g) => g.getImageData(0, 0, N, N).data);
  const out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    for (let k = 0; k < 4; k++) out[i * 4 + k] = data[k][i * 4];
  }
  const tex = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/** Paint the floor map at N x N pixels; `sun` is the direction toward the sun. */
export function makeFloorMap(N: number, slabs: Rect[], casters: Caster[], sun: THREE.Vector3, maxAniso: number) {
  const S = N / FLOOR_SIZE;
  const f: MapFrame = { N, S, X: (x: number) => (x - FLOOR_MIN) * S };
  const tone = paintTone(f, slabs, casters, rng(91));
  const ochre = canvas2d(N, "black");
  const red = canvas2d(N, "black");
  paintRosette(f, ochre, red);
  paintMeander(f, ochre, red);
  rubAway(f, ochre, 5);
  rubAway(f, red, 5);
  const light = paintShadows(f, casters, sun);
  return packChannels(N, [tone, ochre, red, light], maxAniso);
}
