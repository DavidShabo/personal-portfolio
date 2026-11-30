import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NOISE_GLSL } from "../glsl";
import { clamp01, hash1, smoothstep, valueNoise2 } from "../math";
import { LIGHT_GLSL, SKY_GLSL } from "./sky";
import type { LandscapeUniforms } from "./uniforms";

/**
 * Limestone ranges rising out of the cloud sea, in five bands from near to far. Each range is a
 * height field over a band of angle (theta, 0 = straight at the sun) and distance, built on the
 * CPU and drawn with one shader that blends scanned slope and cliff textures and fades into
 * the haze.
 */

/** Height of the cloud sea's base: terrain below this is never seen. */
export const FLOOR = -17;
export const DEG = Math.PI / 180;
/** A point at angle thDeg (0 = toward the sun, negative = left) and distance r from the terrace. */
export const polar = (thDeg: number, r: number) =>
  new THREE.Vector3(Math.sin(thDeg * DEG) * r, 0, -Math.cos(thDeg * DEG) * r);

interface Peak {
  /** degrees, 0 = straight at the sun, negative = left */
  th: number;
  h: number;
  /** width in degrees */
  w: number;
}
/** A levelled crag top (for the far temple to stand on). */
interface Plateau {
  x: number;
  z: number;
  r: number;
  h: number;
}
interface RangeDef {
  /** distance of the crest line */
  R: number;
  /** half-depth of the band */
  depth: number;
  /** angular extent, degrees */
  th0: number;
  th1: number;
  base: number;
  peaks: Peak[];
  /** 0 near .. 1 far: softer relief and no detail normals far away */
  far: number;
  seed: number;
  /** noise frequency */
  scale: number;
  /** grid resolution across and along the band */
  nTh: number;
  nD: number;
}

const RANGES: RangeDef[] = [
  {
    // the near range, split by a low saddle under the sun
    R: 128, depth: 42, th0: -66, th1: 66, base: -6, far: 0, seed: 1.3, scale: 1 / 30, nTh: 220, nD: 36,
    peaks: [
      { th: -20, h: 19, w: 9 },
      { th: -37, h: 33, w: 15 },
      { th: -57, h: 29, w: 12 },
      { th: 14, h: 6, w: 6 },
      { th: 27, h: 29, w: 12 },
      { th: 49, h: 35, w: 15 },
    ],
  },
  {
    // islands through the cloud: the crag with the far temple
    R: 235, depth: 26, th0: -28, th1: -5, base: -20, far: 0.3, seed: 7.7, scale: 1 / 18, nTh: 70, nD: 26,
    peaks: [{ th: -14, h: 32, w: 4.5 }],
  },
  {
    R: 260, depth: 26, th0: 15, th1: 36, base: -20, far: 0.34, seed: 3.1, scale: 1 / 18, nTh: 60, nD: 22,
    peaks: [{ th: 25, h: 13, w: 6 }],
  },
  {
    R: 440, depth: 70, th0: -74, th1: 74, base: 2, far: 0.62, seed: 5.2, scale: 1 / 50, nTh: 170, nD: 22,
    peaks: [
      { th: -46, h: 74, w: 13 },
      { th: -24, h: 56, w: 9 },
      { th: 10, h: 30, w: 7 },
      { th: 30, h: 66, w: 10 },
      { th: 55, h: 82, w: 12 },
    ],
  },
  {
    R: 780, depth: 100, th0: -80, th1: 80, base: 20, far: 0.88, seed: 9.4, scale: 1 / 90, nTh: 130, nD: 12,
    peaks: [
      { th: -60, h: 125, w: 16 },
      { th: -32, h: 100, w: 14 },
      { th: 20, h: 90, w: 12 },
      { th: 44, h: 128, w: 15 },
    ],
  },
];

/** Where the far temple stands: on the island crag, left of the sun. */
export const TEMPLE_CRAG = polar(-14, 235);
const PLATEAUS: Plateau[] = [{ x: TEMPLE_CRAG.x, z: TEMPLE_CRAG.z, r: 8, h: 26 }];

/** Ridged multifractal: sharp crests, branching gullies. 0..1 */
function ridged(x: number, y: number, oct: number) {
  let v = 0;
  let amp = 0.5;
  let w = 1;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(valueNoise2(x * f + i * 17.3, y * f + i * 9.1) * 2 - 1);
    n *= n;
    n *= w;
    w = clamp01(n * 1.7);
    v += n * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return v / norm;
}

/** The skyline of a range at angle thw: rounded summits with a lower shoulder each, sinking at the ends. */
function rangeEnvelope(rg: RangeDef, thDeg: number, thw: number) {
  let env = rg.base;
  for (const [i, p] of rg.peaks.entries()) {
    const side = thw > p.th ? 1.35 : 0.85;
    const k = (thw - p.th) / (p.w * side);
    // a rounded summit, not a cone: flatter near the top, falling away faster lower down
    env = Math.max(env, rg.base + (p.h - rg.base) * Math.exp(-Math.pow(Math.abs(k), 1.6)));
    const sh = (hash1(i * 7 + rg.seed * 13) > 0.5 ? 1 : -1) * p.w * (rg.far < 0.5 ? 1.25 : 0.9);
    const ks = (thw - p.th - sh) / (p.w * 0.5);
    env = Math.max(env, rg.base + (p.h - rg.base) * 0.72 * Math.exp(-ks * ks));
  }
  const endFade = smoothstep(rg.th0, rg.th0 + 6, thDeg) * smoothstep(rg.th1, rg.th1 - 6, thDeg);
  return FLOOR + (env - FLOOR) * endFade;
}

/** Height of a range at angle thDeg and distance d from its crest line, plus its ridge factor. */
function rangeHeight(rg: RangeDef, thDeg: number, d: number) {
  // the angle wobbles so flanks are not straight lines
  const thw = thDeg + (valueNoise2(thDeg * 0.21 + rg.seed, d * 0.04) - 0.5) * 3.5;
  const env = rangeEnvelope(rg, thDeg, thw);
  const x = Math.sin(thDeg * DEG) * (rg.R + d);
  const z = -Math.cos(thDeg * DEG) * (rg.R + d);
  // the crest wanders, and spurs run down toward the viewer
  const dc = rg.depth * 0.3 * (valueNoise2(thDeg * 0.09 + rg.seed, rg.seed * 3.1) * 2 - 1);
  const spur = (valueNoise2(x * rg.scale * 1.7, z * rg.scale * 1.7 + 5) - 0.5) * 0.5;
  const q = (d - dc) / rg.depth + spur * Math.max(0, -Math.sign(d - dc));
  const prof = Math.max(0, 1 - Math.abs(q) * (q < 0 ? 1 : 1.4));
  const r = ridged(x * rg.scale + rg.seed, z * rg.scale, 5);
  const cut = 1 - ridged(x * rg.scale * 2.6 + 40, z * rg.scale * 2.6 + rg.seed, 3);
  // near masses are broad and shouldered; the far ridges keep their sharper profile
  const near = rg.far < 0.5;
  let y = FLOOR + (env - FLOOR) * Math.pow(prof, near ? 0.85 : 1.25) * (near ? 0.55 + 0.55 * r : 0.35 + 0.85 * r);
  y -= cut * 4 * prof * (1 - rg.far);
  if (near) {
    // bedded limestone: steps of cliff and ledge down the faces
    const band = 5.5 + valueNoise2(x * 0.02, z * 0.02) * 2;
    const f = y / band;
    const fr = f - Math.floor(f);
    y = (Math.floor(f) + Math.pow(fr, 2.2) * 0.5 + fr * 0.5) * band;
  }
  for (const pl of PLATEAUS) {
    // a levelled crag top with a ragged rim; below the rim the rock keeps its own fall
    const dx = x - pl.x;
    const dz = z - pl.z;
    const rr = pl.r * (0.8 + 0.4 * valueNoise2(Math.atan2(dz, dx) * 1.6 + 7, pl.h));
    const m = smoothstep(rr * 1.6, rr * 0.85, Math.hypot(dx, dz));
    if (m > 0) {
      const top = pl.h + (valueNoise2(x * 0.7, z * 0.7) - 0.5) * 0.4;
      y += (top - y) * (y > top ? m : m * m * 0.8);
    }
  }
  return { y, ridge: r, x, z };
}

function buildRange(rg: RangeDef, lod: number) {
  const nTh = Math.max(8, Math.round(rg.nTh * lod));
  const nD = Math.max(4, Math.round(rg.nD * lod));
  const count = (nTh + 1) * (nD + 1);
  const pos = new Float32Array(count * 3);
  const ridge = new Float32Array(count);
  const far = new Float32Array(count).fill(rg.far);
  let k = 0;
  for (let j = 0; j <= nD; j++) {
    const d = -rg.depth + (2 * rg.depth * j) / nD;
    for (let i = 0; i <= nTh; i++) {
      const th = rg.th0 + ((rg.th1 - rg.th0) * i) / nTh;
      const s = rangeHeight(rg, th, d);
      pos[k * 3] = s.x;
      pos[k * 3 + 1] = s.y;
      pos[k * 3 + 2] = s.z;
      ridge[k] = s.ridge;
      k++;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nD; j++) {
    for (let i = 0; i < nTh; i++) {
      const a = j * (nTh + 1) + i;
      const b = a + 1;
      const c = a + nTh + 1;
      const e = c + 1;
      idx.push(a, c, b, b, c, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aRidge", new THREE.BufferAttribute(ridge, 1));
  geo.setAttribute("aFar", new THREE.BufferAttribute(far, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** The highest terrain at (x, z): the CPU twin of the meshes, for placing things on them. */
export function heightAt(x: number, z: number) {
  const r = Math.hypot(x, z);
  const th = Math.atan2(x, -z) / DEG;
  let best = FLOOR;
  for (const rg of RANGES) {
    if (th < rg.th0 || th > rg.th1 || Math.abs(r - rg.R) > rg.depth) continue;
    best = Math.max(best, rangeHeight(rg, th, r - rg.R).y);
  }
  return best;
}

function makeMountainMaterial(u: LandscapeUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `
      attribute float aRidge;
      attribute float aFar;
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vRidge;
      varying float vFar;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vN = normal;
        vRidge = aRidge;
        vFar = aFar;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSlopeD;
      uniform sampler2D uSlopeN;
      uniform sampler2D uCliffD;
      uniform sampler2D uCliffN;
      uniform float uTexReady;
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vRidge;
      varying float vFar;
      ${NOISE_GLSL}
      ${SKY_GLSL}
      ${LIGHT_GLSL}
      vec3 nmap(sampler2D t, vec2 uv) { return texture2D(t, uv).xyz * 2.0 - 1.0; }
      void main() {
        vec3 n0 = normalize(vN);
        vec3 toCam = vWorld - cameraPosition;
        float dist = length(toCam);
        vec3 dir = toCam / dist;
        // triplanar weights; scrubby slope texture on the gentle ground, bare limestone where steep
        vec3 bw = pow(abs(n0), vec3(4.0));
        bw /= bw.x + bw.y + bw.z;
        float s = 1.0 / 26.0;
        vec2 uvT = vWorld.xz * s;
        vec2 uvX = vWorld.zy * s;
        vec2 uvZ = vWorld.xy * s;
        vec3 slopeA = texture2D(uSlopeD, uvT).rgb;
        vec3 cliffA = texture2D(uCliffD, uvX).rgb * bw.x + texture2D(uCliffD, uvZ).rgb * bw.z + texture2D(uCliffD, uvT * 0.7).rgb * bw.y;
        // a second, larger scale breaks the tiling
        float macro = vnoise(vWorld.xz * 0.012) * 0.6 + vnoise(vWorld.xz * 0.05) * 0.4;
        // near ranges: anything steeper than a gentle slope takes the side-projected cliff, so nothing stretches
        float s0 = vFar < 0.5 ? 0.3 : 0.62;
        float steep = smoothstep(s0, s0 + 0.2, 1.0 - n0.y + (macro - 0.5) * 0.25);
        vec3 alb = mix(slopeA, cliffA, steep);
        alb *= 0.75 + 0.5 * macro;
        // desaturate the limestone a little
        alb = mix(alb, vec3(dot(alb, vec3(0.3, 0.55, 0.15))), 0.35);
        alb = mix(vec3(0.3, 0.28, 0.25), alb, uTexReady);
        // detail normals, blended per projection
        vec3 tn = nmap(uSlopeN, uvT);
        vec3 nT = normalize(vec3(tn.x, tn.z, -tn.y));
        vec3 cx = nmap(uCliffN, uvX);
        vec3 cz = nmap(uCliffN, uvZ);
        vec3 nd = normalize(n0 + (vec3(nT.x, 0.0, nT.z) * bw.y + vec3(0.0, cx.y, cx.x) * bw.x + vec3(cz.x, cz.y, 0.0) * bw.z) * 0.6 * uTexReady * (1.0 - vFar));
        // light: the low sun, the sky dome, and the warm glow off the cloud sea below
        float ndl = max(dot(nd, uSunDir), 0.0);
        float occ = 0.55 + 0.45 * smoothstep(0.2, 0.7, vRidge);
        vec3 amb = mix(uSkyLow, uSkyUp, nd.y * 0.5 + 0.5) * occ;
        vec3 bounce = vec3(0.55, 0.5, 0.46) * uSkyLow * max(-nd.y, 0.0) * 0.6;
        vec3 col = alb * (uSunCol * ndl * (0.6 + 0.4 * occ) + amb + bounce);
        // air: thick near the cloud tops, thinner above
        float k = mix(0.0026, 0.0018, smoothstep(0.0, 60.0, vWorld.y));
        col = aerial(col, dir, dist, k);
        float mist = smoothstep(2.0, -9.0, vWorld.y) * (0.5 + 0.3 * vnoise(vWorld.xz * 0.05));
        col = mix(col, hazeColor(dir) * 0.9, mist);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createMountains(scene: THREE.Scene, uniforms: LandscapeUniforms, lod: number) {
  const geos = RANGES.map((rg) => buildRange(rg, lod));
  const geometry = mergeGeometries(geos);
  for (const g of geos) g.dispose();
  scene.add(new THREE.Mesh(geometry, makeMountainMaterial(uniforms)));
}
