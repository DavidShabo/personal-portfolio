import * as THREE from "three";
import { NOISE_GLSL } from "../glsl";
import { hash1, smoothstep, valueNoise2 } from "../math";
import { polar } from "./mountains";
import { LIGHT_GLSL, SKY_GLSL } from "./sky";
import type { LandscapeUniforms } from "./uniforms";

/**
 * Clouds: the sea of cloud below the terrace (a displaced grid whose height field is evaluated
 * in the shader, with self-shadowing toward the sun), and soft lit sprites for the towers,
 * banks and wisps standing out of it.
 */

/* ------------------------------------------------------------------ */
/* Cloud sea                                                           */
/* ------------------------------------------------------------------ */

/** The sea's height field: two scales of soft blobs drifting slowly. Needs NOISE_GLSL. */
const BLOBS_GLSL = /* glsl */ `
  // rounded billows: soft blobs of different sizes melted together. x: height, yz: gradient
  vec3 blobs(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec3 h = vec3(0.0);
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 c = i + g;
        vec2 r = g + vec2(hash(c), hash(c + 19.7)) - f;
        float sz = 0.45 + 0.55 * hash(c + 7.1);
        float e = sz * exp(-dot(r, r) / (sz * sz) * 2.6);
        h += vec3(e, e * 5.2 * r / (sz * sz));
      }
    }
    return h;
  }
  uniform float uTime;
  const vec2 SEA_K = vec2(0.02, 0.028);
  const float SEA_A = 12.0;
  vec2 seaP(vec2 xz) { return xz * SEA_K + vec2(uTime * 0.006, uTime * 0.01); }
  float seaSwell(vec2 xz) { return (vnoise(xz * 0.004) - 0.5) * 5.0; }
  // second, smaller lumps heaped on the big billows
  const float SEA_K2 = 0.06;
  const float SEA_A2 = 4.5;
  vec2 seaP2(vec2 xz) { return xz * SEA_K2 + vec2(uTime * 0.012, uTime * 0.02) + 3.7; }
  // the billows settle lower around the foot of the sanctuary hill
  float seaFade(vec2 xz) { return 0.3 + 0.7 * smoothstep(14.0, 50.0, length(xz)); }
  // world height of the cloud tops above the sea's base level
  float seaH(vec2 xz) { return (blobs(seaP(xz)).x * SEA_A + blobs(seaP2(xz)).x * SEA_A2) * seaFade(xz) + seaSwell(xz); }
`;

function makeCloudSeaMaterial(u: LandscapeUniforms, coarse: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: u,
    defines: { SHADOW_STEPS: coarse ? 2 : 4 },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      ${NOISE_GLSL}
      ${BLOBS_GLSL}
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        w.y += seaH(w.xz) - 9.0;
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      ${NOISE_GLSL}
      ${SKY_GLSL}
      ${LIGHT_GLSL}
      ${BLOBS_GLSL}
      void main() {
        vec3 toCam = vWorld - cameraPosition;
        float dist = length(toCam);
        vec3 dir = toCam / dist;
        float near = 1.0 - smoothstep(80.0, 450.0, dist);
        vec3 b = blobs(seaP(vWorld.xz));
        vec3 m = blobs(seaP2(vWorld.xz));
        float fade = seaFade(vWorld.xz);
        float h = (b.x * SEA_A + m.x * SEA_A2) * fade + seaSwell(vWorld.xz);
        vec2 g = (b.yz * SEA_A * SEA_K + m.yz * SEA_A2 * SEA_K2) * fade;
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        // crevices between the lumps stay in their own shade
        float lumps = 0.62 + 0.38 * smoothstep(0.15, 0.95, m.x);
        if (near > 0.0) {
          vec3 b2 = blobs(vWorld.xz * vec2(0.17, 0.2) + vec2(uTime * 0.02, uTime * 0.03) + 5.0);
          n = normalize(n + vec3(-b2.y * 0.17, 0.0, -b2.z * 0.2) * 0.45 * near);
          lumps *= mix(1.0, 0.85 + 0.15 * smoothstep(0.2, 0.9, b2.x), near);
          // two finer generations of lumps on the lumps, fading out with distance
          float fine = 1.0 - smoothstep(25.0, 160.0, dist);
          if (fine > 0.0) {
            vec3 b3 = blobs(vWorld.xz * vec2(0.5, 0.55) + vec2(uTime * 0.04, 0.0) + 9.0);
            vec3 b4 = blobs(vWorld.xz * vec2(1.4, 1.5) + 17.0);
            n = normalize(n + (vec3(-b3.y * 0.5, 0.0, -b3.z * 0.55) * 0.22 + vec3(-b4.y * 1.4, 0.0, -b4.z * 1.5) * 0.05) * fine);
            lumps *= mix(1.0, (0.8 + 0.2 * smoothstep(0.15, 0.9, b3.x)) * (0.92 + 0.08 * smoothstep(0.15, 0.9, b4.x)), fine);
          }
        }
        // soften the shapes close by: vapour, not packed snow
        n = normalize(mix(vec3(0.0, 1.0, 0.0), n, 0.72 + 0.28 * smoothstep(20.0, 140.0, dist)));
        // self-shadowing: walk toward the sun over the height field
        vec2 sxz = normalize(uSunDir.xz);
        float tanE = uSunDir.y / length(uSunDir.xz);
        float sh = 1.0;
        for (int i = 1; i <= SHADOW_STEPS; i++) {
          float t = float(i) * float(i) * 3.5;
          vec2 q = vWorld.xz + sxz * t;
          // the big billows cast the long shadows; the small lumps are left out to save work
          float hh = (blobs(seaP(q)).x * SEA_A + m.x * SEA_A2) * seaFade(q) + seaSwell(q);
          sh = min(sh, clamp(1.0 - (hh - (h + t * tanE)) * 0.1, 0.0, 1.0));
        }
        sh = mix(sh, 1.0, 1.0 - near * 0.8);
        // light: soft wrap for a scattering medium, a cool sky from above, darker deep in the folds
        float ndl = dot(n, uSunDir);
        float wrap = clamp((ndl + 0.6) / 1.6, 0.0, 1.0);
        wrap = wrap * wrap * (3.0 - 2.0 * wrap);
        float depth = smoothstep(-2.0, 14.0, h);
        // light bounced around inside the cloud keeps even the shade bright and blue
        vec3 amb = mix(uSkyLow, uSkyUp, n.y * 0.5 + 0.5) * (0.42 + 0.5 * depth);
        vec3 col = vec3(0.95) * (uSunCol * wrap * sh * (0.55 + 0.45 * depth) + amb) * lumps;
        // looking toward the sun: warm light scattered forward through thin edges
        float fwd = pow(max(dot(dir, uSunDir), 0.0), 6.0);
        float edge = pow(1.0 - max(dot(n, -dir), 0.0), 2.0);
        col += uSunCol * vec3(1.0, 0.85, 0.65) * fwd * (0.25 + 0.75 * edge) * 0.55 * (0.4 + 0.6 * sh);
        // at grazing angles the eye looks through soft, lit vapour rather than at a surface
        float graze = pow(1.0 - abs(dot(n, dir)), 2.0);
        col = mix(col, (uSunCol * 0.45 + (uSkyLow + uSkyUp) * 0.9) * 0.95, graze * 0.22);
        // big slow variations: shadowed troughs and thinner, brighter fields
        float field = vnoise(vWorld.xz * 0.011 + 3.0) * 0.65 + vnoise(vWorld.xz * 0.037 + uTime * 0.004) * 0.35;
        col *= 0.74 + 0.4 * smoothstep(0.2, 0.8, field);
        col = aerial(col, dir, dist, 0.0019);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Grid dense along the flight corridor, coarse toward the horizon. */
function buildCloudGrid(nx: number, nz: number) {
  const mapX = (t: number) => Math.sign(t) * (130 * Math.abs(t) + 1700 * Math.pow(Math.abs(t), 4));
  const mapZ = (t: number) => -120 + Math.sign(t) * (190 * Math.abs(t) + (t < 0 ? 1700 : 300) * Math.pow(Math.abs(t), 4));
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  let k = 0;
  for (let j = 0; j <= nz; j++) {
    const z = mapZ((j / nz) * 2 - 1);
    for (let i = 0; i <= nx; i++) {
      pos[k++] = mapX((i / nx) * 2 - 1);
      pos[k++] = -9;
      pos[k++] = z;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -9, -400), 3000);
  return geo;
}

export function createCloudSea(scene: THREE.Scene, uniforms: LandscapeUniforms, lod: number, coarse: boolean) {
  const sea = new THREE.Mesh(buildCloudGrid(Math.round(80 * lod), Math.round(120 * lod)), makeCloudSeaMaterial(uniforms, coarse));
  scene.add(sea);
}

/* ------------------------------------------------------------------ */
/* Cloud sprites                                                       */
/* ------------------------------------------------------------------ */

/** Silhouettes in the puff atlas (4 x 2); the last one is a long wisp. */
const PUFF_VARIANTS = 8;
const PUFF_PX = 96;

/** The lobes (centre x, y and radius, in the -0.5..0.5 tile) that make up one silhouette. */
function puffLobes(v: number, wisp: boolean) {
  const nb = wisp ? 7 : 3 + Math.floor(hash1(v * 31 + 1) * 5);
  const lobes: [number, number, number][] = [];
  for (let j = 0; j < nb; j++) {
    const q = v * 31 + j * 7;
    if (wisp) lobes.push([-0.32 + (j / (nb - 1)) * 0.64, (hash1(q) - 0.5) * 0.08, 0.07 + hash1(q + 1) * 0.07]);
    else {
      const lx = (hash1(q) - 0.5) * 0.4;
      const ly = (hash1(q + 1) - 0.5) * 0.24 + (j === 0 ? -0.05 : 0.03);
      lobes.push([lx, ly, (0.17 + hash1(q + 2) * 0.15) * (1 - Math.abs(lx) * 0.9)]);
    }
  }
  return lobes;
}

/**
 * The puff atlas: eight silhouettes, density in R and a blurred "thickness" in G used to fake
 * volume lighting. Each is a few overlapping lobes with noise-eroded edges.
 */
export function makePuffTexture() {
  const N = PUFF_PX;
  const W = N * 4;
  const H = N * 2;
  const data = new Uint8Array(W * H * 4);
  for (let v = 0; v < PUFF_VARIANTS; v++) {
    const ox = (v % 4) * N;
    const oy = Math.floor(v / 4) * N;
    const wisp = v === 7;
    const flatBase = v % 3 !== 2;
    const lobes = puffLobes(v, wisp);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N - 0.5;
        const w = (y + 0.5) / N - 0.5;
        let dome = 0;
        for (const [lx, ly, lr] of lobes) {
          const dd = ((u - lx) ** 2 + ((w - ly) * (wisp ? 2.2 : 1)) ** 2) / (lr * lr);
          dome = Math.max(dome, Math.max(0, 1 - dd));
        }
        let f = 0;
        let amp = 0.5;
        let fx = u * 6 + v * 3.1;
        let fy = w * 6 + v * 1.7;
        for (let o = 0; o < 5; o++) {
          f += amp * valueNoise2(fx + 13, fy + 7);
          fx *= 2.13;
          fy *= 2.13;
          amp *= 0.5;
        }
        // eroded, feathered edges; a flatter, firmer base on most
        let d = smoothstep(0.06, 0.62, dome + (f - 0.5) * 0.75 * (1 - dome * 0.6));
        if (flatBase && !wisp) d *= smoothstep(-0.3, -0.12, w + (f - 0.5) * 0.1);
        const edge = Math.min(u + 0.5, 0.5 - u, w + 0.5, 0.5 - w) * N;
        d *= smoothstep(0, 4, edge);
        const i = ((oy + y) * W + ox + x) * 4;
        data[i] = Math.round(d * 255);
        data[i + 1] = Math.round(Math.sqrt(dome) * 255);
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface Puff {
  p: THREE.Vector3;
  s: number;
  rot: number;
  /** outward direction of the whole cloud body at this puff, for lighting it as one volume */
  n: THREE.Vector3;
  /** which silhouette in the atlas; 8 and up are the same ones mirrored */
  v: number;
}

/**
 * Places every sprite. All randomness comes from hash1 of a running key `k`, so the groups
 * must be generated in this order.
 */
class PuffLayout {
  puffs: Puff[] = [];
  k = 0;
  constructor(private lod: number) {}

  shape = (j: number, wisp = false) => (wisp ? 7 : Math.floor(hash1(j) * 7)) + (hash1(j + 0.5) > 0.5 ? 8 : 0);
  /** mostly small, a few large */
  sizeOf = (j: number, lo: number, hi: number) => lo + (hi - lo) * Math.pow(hash1(j), 1.6);
  tilt = (j: number) => (hash1(j) - 0.5) * 0.5;
  up = (j: number) => new THREE.Vector3((hash1(j) - 0.5) * 0.6, 1, (hash1(j + 1) - 0.5) * 0.6).normalize();

  /** Cumulus towers beside the flight line: x, z, top y, radius. */
  towers() {
    const TOWERS: [number, number, number, number][] = [
      [37, -66, 14, 9],
      [40, -172, 26, 12],
      [-75, -185, 40, 13],
    ];
    for (const [x, z, top, r] of TOWERS) {
      const n = Math.round(22 * this.lod);
      for (let i = 0; i < n; i++) {
        const k = ++this.k;
        const t = Math.pow(hash1(k), 0.8);
        const y = -6 + (top + 6) * t;
        const spread = r * (1 - 0.55 * t);
        const a = hash1(k + 11) * 6.283;
        const rr = Math.sqrt(hash1(k + 23)) * spread * 0.75;
        const p = new THREE.Vector3(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr * 0.8);
        const nrm = new THREE.Vector3((p.x - x) / r, ((y - (top - 6) / 2) / (top + 6)) * 1.5 + 0.3, (p.z - z) / r).normalize();
        this.puffs.push({ p, s: r * (1.0 - 0.45 * t) * (0.45 + Math.pow(hash1(k + 31), 1.8) * 0.9), rot: this.tilt(k + 41), n: nrm, v: this.shape(k + 51) });
      }
    }
  }

  /** Low banks the arrow skims over: x, z, y, length. */
  banks() {
    const BANKS: [number, number, number, number][] = [
      [-30, -46, 0, 30],
      [-50, -112, 5, 34],
      [44, -140, 4, 28],
      [-42, -78, 1, 26],
    ];
    for (const [x, z, y, len] of BANKS) {
      const n = Math.round(11 * this.lod);
      for (let i = 0; i < n; i++) {
        const k = ++this.k;
        const t = hash1(k) - 0.5;
        const p = new THREE.Vector3(x + t * len, y - 3 + hash1(k + 5) * 3 - Math.abs(t) * 5, z + (hash1(k + 9) - 0.5) * 8);
        const nrm = new THREE.Vector3(t * 1.2, 1, (p.z - z) / 8).normalize();
        this.puffs.push({ p, s: (len / 4) * (1 - Math.abs(t)) * (0.35 + Math.pow(hash1(k + 13), 2) * 0.9), rot: this.tilt(k + 17), n: nrm, v: this.shape(k + 19, hash1(k + 21) < 0.3) });
      }
    }
  }

  /** The sea's own heaped tops, gathered into clumps along the flight rather than dotted evenly. */
  clumps() {
    const clumps = Math.round(70 * this.lod);
    for (let c = 0; c < clumps; c++) {
      let k = ++this.k;
      const z = -20 - Math.pow(hash1(k), 0.85) * 330;
      const x = (hash1(k + 3) - 0.5) * (60 + -z * 0.9);
      const far = -z / 350;
      const n = 2 + Math.floor(hash1(k + 5) * 4);
      const R = (8 + hash1(k + 7) * 12) * (1 + far);
      for (let i = 0; i < n; i++) {
        k = ++this.k;
        const a = hash1(k) * 6.283;
        const rr = Math.sqrt(hash1(k + 2)) * R;
        const p = new THREE.Vector3(x + Math.cos(a) * rr, -7 + hash1(k + 4) * 3 - (rr / R) * 1.5, z + Math.sin(a) * rr * 0.6);
        this.puffs.push({ p, s: this.sizeOf(k + 6, 4.5, 13) * (1 + far * 1.8), rot: this.tilt(k + 8), n: this.up(k + 10), v: this.shape(k + 12, hash1(k + 14) < 0.15) });
      }
    }
  }

  /** A skirt of vapour round the foot of the sanctuary rock. */
  skirt() {
    const ring = Math.round(24 * this.lod);
    for (let i = 0; i < ring; i++) {
      const k = ++this.k;
      const a = (i / ring) * Math.PI * 2 + hash1(k) * 0.2;
      const r = 15 + hash1(k + 2) * 9;
      this.puffs.push({ p: new THREE.Vector3(Math.cos(a) * r, -8 + hash1(k + 4) * 2.5, Math.sin(a) * r), s: this.sizeOf(k + 6, 2.5, 7), rot: this.tilt(k + 8), n: this.up(k + 10), v: this.shape(k + 12) });
    }
  }

  /** Along the feet of the near range, where the rock goes into the cloud. */
  rangeFeet() {
    const feet = Math.round(36 * this.lod);
    for (let i = 0; i < feet; i++) {
      const k = ++this.k;
      const th = -60 + hash1(k) * 120;
      if (Math.abs(th) < 6) continue;
      const p = polar(th, 92 + hash1(k + 2) * 18);
      p.y = -6 + hash1(k + 4) * 3;
      this.puffs.push({ p, s: this.sizeOf(k + 6, 4, 11), rot: this.tilt(k + 8), n: this.up(k + 10), v: this.shape(k + 12, hash1(k + 14) < 0.4) });
    }
  }

  /** Long wisps and uneven tops along the far edge, so the cloud does not end in a ruled line. */
  farEdge() {
    const edge = Math.round(34 * this.lod);
    for (let i = 0; i < edge; i++) {
      const k = ++this.k;
      const th = -70 + hash1(k) * 140;
      const p = polar(th, 380 + hash1(k + 2) * 520);
      p.y = -6 + hash1(k + 4) * 9;
      this.puffs.push({ p, s: this.sizeOf(k + 6, 25, 70), rot: this.tilt(k + 8) * 0.3, n: this.up(k + 10), v: this.shape(k + 12, hash1(k + 14) < 0.6) });
    }
  }
}

function buildPuffs(lod: number): Puff[] {
  const layout = new PuffLayout(lod);
  layout.towers();
  layout.banks();
  layout.clumps();
  layout.skirt();
  layout.rangeFeet();
  layout.farEdge();
  return layout.puffs;
}

function makePuffMaterial(u: LandscapeUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aPuff; // xyz centre, size
      attribute float aRot;
      attribute vec3 aNrm;
      attribute float aVar;
      varying vec3 vNrm;
      varying vec2 vUv;
      varying vec2 vLocal;
      varying vec2 vTile;
      varying vec3 vWorld;
      varying vec3 vRight;
      varying vec3 vUp;
      varying float vSize;
      void main() {
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float c = cos(aRot);
        float s = sin(aRot);
        vec2 q = mat2(c, s, -s, c) * position.xy;
        vec3 w = aPuff.xyz + (right * position.x + up * position.y) * aPuff.w;
        // which silhouette, and mirrored or not
        float vr = mod(aVar, 8.0);
        vTile = vec2(mod(vr, 4.0), floor(vr / 4.0));
        vLocal = position.xy;
        vUv = vec2(aVar >= 8.0 ? -q.x : q.x, q.y) + 0.5;
        vWorld = w;
        vRight = right;
        vUp = up;
        vSize = aPuff.w;
        vNrm = aNrm;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uPuff;
      varying vec2 vUv;
      varying vec2 vLocal;
      varying vec2 vTile;
      varying vec3 vWorld;
      varying vec3 vRight;
      varying vec3 vUp;
      varying float vSize;
      varying vec3 vNrm;
      ${NOISE_GLSL}
      ${SKY_GLSL}
      ${LIGHT_GLSL}
      void main() {
        vec2 tuv = (vTile + clamp(vUv, 0.01, 0.99)) / vec2(4.0, 2.0);
        vec4 t = texture2D(uPuff, tuv);
        float dens = t.r;
        if (dens < 0.01) discard;
        vec3 toCam = vWorld - cameraPosition;
        float dist = length(toCam);
        vec3 dir = toCam / dist;
        // a sphere-ish normal from the sprite's footprint, bent toward the whole cloud's surface
        vec2 o = vLocal * 2.0;
        vec3 n = normalize(normalize(vNrm) + normalize(vRight * o.x + vUp * o.y - dir * max(t.g, 0.15)) * 0.2);
        float ndl = dot(n, uSunDir);
        // light diffuses through the whole body: the shaded side is only a little darker
        float wrap = 0.35 + 0.65 * clamp((ndl + 0.5) / 1.5, 0.0, 1.0);
        float lowness = smoothstep(-8.0, 30.0, vWorld.y);
        // shade takes the warm horizon and the cool zenith both, not a flat blue-grey
        vec3 amb = mix(uSkyLow * 1.1, uSkyUp, clamp(n.y * 0.4 + 0.2, 0.0, 1.0)) * (0.8 + 0.5 * lowness);
        // thick middles and undersides keep less light
        float body = mix(1.0, 0.82, smoothstep(0.1, -0.6, o.y));
        vec3 col = vec3(0.95) * (uSunCol * wrap * (0.65 + 0.35 * lowness) + amb) * body;
        // the sun behind: thin edges glow warm
        float fwd = pow(max(dot(dir, uSunDir), 0.0), 6.0);
        float rim = pow(1.0 - abs(dot(normalize(vNrm), dir)), 2.0);
        col += uSunCol * vec3(1.0, 0.85, 0.65) * fwd * (0.3 + rim * 0.5 + (1.0 - dens) * 0.4);
        // farther puffs give up their contrast to the air sooner than the sea beneath
        col = aerial(col, dir, dist, 0.0026);
        // never fill the lens when the camera passes through
        float a = dens * smoothstep(vSize * 0.25, vSize * 1.2, dist);
        // sink into the sea below
        a *= smoothstep(-12.0, -4.0, vWorld.y);
        gl_FragColor = vec4(col, a * 0.68);
      }
    `,
  });
}

/** Sprite size relative to a puff's nominal radius (the atlas tiles have soft margins). */
const SPRITE_SCALE = 2.6;
/** Camera movement (squared distance, m²) before the sprites are re-sorted. */
const RESORT_DIST_SQ = 0.25;
/** Re-sort at most once every this many frames. */
const RESORT_EVERY = 3;

/**
 * All cloud sprites as one instanced quad. Transparent sprites must be drawn far to near, so
 * the instance buffers are rewritten in sorted order when the camera has moved.
 */
export function createCloudSprites(scene: THREE.Scene, uniforms: LandscapeUniforms, lod: number) {
  const puffs = buildPuffs(lod);
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  const puffData = new Float32Array(puffs.length * 4);
  const puffRot = new Float32Array(puffs.length);
  const puffAttr = new THREE.InstancedBufferAttribute(puffData, 4).setUsage(THREE.DynamicDrawUsage);
  const rotAttr = new THREE.InstancedBufferAttribute(puffRot, 1).setUsage(THREE.DynamicDrawUsage);
  const puffNrm = new Float32Array(puffs.length * 3);
  const nrmAttr = new THREE.InstancedBufferAttribute(puffNrm, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aNrm", nrmAttr);
  const puffVar = new Float32Array(puffs.length);
  const varAttr = new THREE.InstancedBufferAttribute(puffVar, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aVar", varAttr);
  geo.setAttribute("aPuff", puffAttr);
  geo.setAttribute("aRot", rotAttr);
  geo.instanceCount = puffs.length;
  const mesh = new THREE.Mesh(geo, makePuffMaterial(uniforms));
  mesh.frustumCulled = false;
  scene.add(mesh);

  const order = puffs.map((_, i) => i);
  const camPos = new THREE.Vector3();
  const lastSort = new THREE.Vector3(1e9, 0, 0);
  let frame = 0;

  function update(camera: THREE.Camera) {
    camera.getWorldPosition(camPos);
    frame++;
    if (camPos.distanceToSquared(lastSort) <= RESORT_DIST_SQ || frame % RESORT_EVERY !== 1) return;
    lastSort.copy(camPos);
    order.sort((a, b) => puffs[b].p.distanceToSquared(camPos) - puffs[a].p.distanceToSquared(camPos));
    for (let i = 0; i < order.length; i++) {
      const pf = puffs[order[i]];
      puffData[i * 4] = pf.p.x;
      puffData[i * 4 + 1] = pf.p.y;
      puffData[i * 4 + 2] = pf.p.z;
      puffData[i * 4 + 3] = pf.s * SPRITE_SCALE;
      puffRot[i] = pf.rot;
      puffNrm[i * 3] = pf.n.x;
      puffNrm[i * 3 + 1] = pf.n.y;
      puffNrm[i * 3 + 2] = pf.n.z;
      puffVar[i] = pf.v;
    }
    nrmAttr.needsUpdate = true;
    puffAttr.needsUpdate = true;
    rotAttr.needsUpdate = true;
    varAttr.needsUpdate = true;
  }

  return { update, dispose: () => quad.dispose() };
}
