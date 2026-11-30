import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lerp, rng, type Rng } from "../math";
import type { Build, Inst } from "./build";
import { V, bake, col, makeFlowerGeometry, makeTube, makeTuftGeometry, mat } from "./geometry";
import { COLUMNS, PLAT, ROCK_C, STEP_H, STEP_T, collapse, footR, rockYAt } from "./layout";
import { triMat, type SanctuaryTextures } from "./materials";

/**
 * Plants: an old olive on the rock ledge, cypresses below the terrace, dry grass and wildflowers.
 * Leaves are instanced cards textured with a scanned sprig; branches and trunks are merged tubes.
 */

/** Leaf cards and wood collected from the trees, turned into meshes by addFoliage. */
interface Foliage {
  cards: Inst[];
  wood: THREE.BufferGeometry[];
  cypressCore: THREE.BufferGeometry[];
}

/** A leaf card at p, its long axis along `up`, turned randomly about it. */
function addCard(f: Foliage, p: THREE.Vector3, up: THREE.Vector3, size: number, c: THREE.Color, r: Rng) {
  const y = up.clone().normalize();
  const z = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(y).normalize();
  const x = V().crossVectors(y, z);
  const m = new THREE.Matrix4().makeBasis(x, y, z).scale(V(size, size, size)).setPosition(p);
  f.cards.push({ m, c });
}

/** Where the olive is rooted, on the broad ledge to the right of the terrace. */
const OLIVE_ROOT = { x: 9.4, z: -6.9 };
/** Leaf tint of the olive: a cool silver-green. */
const OLIVE_LEAF = 0xa9b3c2;

/** An old olive: two stems wound round each other, then a low spreading crown. */
function buildOlive(b: Build, f: Foliage) {
  const r = rng(42);
  const rx = OLIVE_ROOT.x;
  const rz = OLIVE_ROOT.z;
  const ry = rockYAt(rx, rz) - 0.15;
  const clusters: THREE.Vector3[] = [];
  const P = (x: number, y: number, z: number) => V(x, ry + y, z);
  const branch = (pts: THREE.Vector3[], r0: number, r1: number, gn: number, leafy: boolean) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = makeTube(curve, b.coarse ? 12 : 20, b.coarse ? 7 : 10, (t) => lerp(r0, r1, Math.pow(t, 0.8)), gn, r);
    f.wood.push(bake(g));
    if (leafy) for (const t of [0.45, 0.7, 0.92]) clusters.push(curve.getPointAt(t));
    return curve;
  };
  const trunk = branch([P(rx, -0.2, rz), P(rx - 0.25, 0.6, rz - 0.15), P(rx - 0.75, 1.3, rz - 0.4), P(rx - 1.05, 1.9, rz - 0.75), P(rx - 1.2, 2.3, rz - 1.0)], 0.42, 0.2, 0.32, false);
  branch([P(rx + 0.3, -0.2, rz + 0.3), P(rx + 0.25, 0.7, rz), P(rx - 0.3, 1.4, rz - 0.05), P(rx - 0.75, 1.9, rz - 0.45)], 0.28, 0.14, 0.34, false);
  const fork = trunk.getPointAt(1);
  const at = (dx: number, dy: number, dz: number) => fork.clone().add(V(dx, dy, dz));
  branch([fork, at(-0.6, 0.45, -0.2), at(-1.5, 0.85, -0.5), at(-2.4, 1.05, -0.8), at(-3.0, 0.95, -0.9)], 0.16, 0.04, 0.2, true);
  branch([fork, at(0.1, 0.65, -0.5), at(-0.2, 1.4, -1.1), at(-0.5, 1.8, -1.6)], 0.14, 0.04, 0.2, true);
  branch([fork, at(0.5, 0.55, -0.1), at(0.9, 1.15, -0.4), at(1.05, 1.6, -0.8)], 0.11, 0.035, 0.2, true);
  branch([at(-1.5, 0.85, -0.5), at(-1.7, 1.5, -0.1), at(-2.0, 1.9, 0.3)], 0.07, 0.025, 0.12, true);
  branch([at(-0.2, 1.4, -1.1), at(-1.0, 1.8, -1.4), at(-1.6, 2.0, -1.9)], 0.065, 0.025, 0.12, true);
  branch([at(0.0, 0.3, 0.0), at(0.6, 1.3, -0.4), at(0.9, 2.1, -0.6)], 0.07, 0.025, 0.12, true);
  // loose clusters of leaf cards around points along the leafy branches
  const per = b.coarse ? 14 : 26;
  const leaf = col(OLIVE_LEAF);
  const first = f.cards.length;
  for (const c of clusters) {
    for (let k = 0; k < per; k++) {
      const off = V((r() - 0.5) * 1.2, (r() - 0.5) * 0.6, (r() - 0.5) * 1.2);
      const up = off.clone().normalize().add(V(0, 0.35, 0)).add(V(r() - 0.5, r() - 0.5, r() - 0.5));
      addCard(f, c.clone().addScaledVector(off, 0.6), up, 0.38 + r() * 0.24, leaf.clone().multiplyScalar(0.85 + r() * 0.25), r);
    }
  }
  // keep it low and wide: shrink the whole tree about its root
  const shrink = new THREE.Matrix4()
    .makeTranslation(rx, ry, rz)
    .multiply(new THREE.Matrix4().makeScale(0.8, 0.8, 0.8))
    .multiply(new THREE.Matrix4().makeTranslation(-rx, -ry, -rz));
  f.wood.forEach((g) => g.applyMatrix4(shrink));
  for (let i = first; i < f.cards.length; i++) f.cards[i].m.premultiply(shrink);
}

/** Cypresses below the terrace: x, z, height, width. */
const CYPRESSES: [number, number, number, number][] = [
  [7.4, -11.6, 7.4, 0.95],
  [8.6, -12.6, 5.6, 0.75],
  [-10.9, -12.2, 8.2, 1.0],
  [10.6, 2.2, 7.0, 0.9],
  [-12.0, 3.2, 6.4, 0.85],
];

/** Each cypress: a dark solid core so it never looks hollow, covered in leaf cards, on a short trunk. */
function buildCypresses(b: Build, f: Foliage) {
  const r = rng(7);
  const dark = col(0x55684a);
  for (const [x, z, h, w] of CYPRESSES) {
    const y0 = rockYAt(x, z) - 0.3;
    const prof = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)), 0.7) * (1 - 0.45 * t);
    const core = new THREE.LatheGeometry(
      Array.from({ length: 12 }, (_, i) => {
        const t = i / 11;
        return new THREE.Vector2(Math.max(0.02, w * 0.72 * prof(t)), t * h);
      }),
      10,
    );
    core.translate(x, y0, z);
    f.cypressCore.push(bake(core, { color: col(0x1f2a1a) }));
    const n = Math.round((b.coarse ? 50 : 90) * (h / 7));
    for (let k = 0; k < n; k++) {
      const t = 0.05 + r() * 0.92;
      const a = r() * Math.PI * 2;
      const rr = w * prof(t) * (0.75 + r() * 0.3);
      const p = V(x + Math.cos(a) * rr, y0 + t * h, z + Math.sin(a) * rr);
      const up = V(Math.cos(a) * 0.5, 1.2, Math.sin(a) * 0.5);
      addCard(f, p.add(V(0, -0.3, 0)), up, 0.75 + r() * 0.4, dark.clone().multiplyScalar(0.55 + r() * 0.3), r);
    }
    const tr = bake(new THREE.CylinderGeometry(0.08, 0.13, 1.2, 6));
    tr.applyMatrix4(mat(V(x, y0 + 0.2, z)));
    f.wood.push(tr);
  }
}

/**
 * Leaf material: the scanned sprig with alpha cut-out. Leaves are thin, so when the camera
 * looks toward the sun through them they are lit from behind instead of going black.
 */
function makeLeafMaterial(sprig: THREE.Texture, sunView: THREE.IUniform<THREE.Vector3>) {
  const leafMat = new THREE.MeshStandardMaterial({ map: sprig, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.78 });
  leafMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSunView = sunView;
    sh.fragmentShader = sh.fragmentShader
      .replace("void main() {", "uniform vec3 uSunView;\nvoid main() {")
      .replace(
        "#include <opaque_fragment>",
        `{
          vec3 toFrag = normalize(-vViewPosition);
          float back = pow(max(dot(toFrag, uSunView), 0.0), 3.0);
          // light through the leaf: only slightly warm, so the olive keeps its cool silver-green
          vec3 leafLight = vec3(0.8, 0.76, 0.58);
          outgoingLight += diffuseColor.rgb * (0.16 + back * 1.7) * leafLight;
        }
        #include <opaque_fragment>`,
      );
  };
  return leafMat;
}

/** Turn the collected wood, cypress cores and leaf cards into three meshes. */
function addFoliage(b: Build, f: Foliage, tex: SanctuaryTextures, sunDir: THREE.Vector3) {
  const barkMat = triMat(tex.bark, { scale: 1 / 0.55, color: 0xe6dfd4, normalScale: 1.6, roughness: 0.95 });
  b.group.add(b.shade(new THREE.Mesh(mergeGeometries(f.wood)!, barkMat)));
  const coreMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  b.group.add(b.shade(new THREE.Mesh(mergeGeometries(f.cypressCore)!, coreMat), true, true));
  const cardGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const sunView = { value: new THREE.Vector3() };
  const im = new THREE.InstancedMesh(cardGeo, makeLeafMaterial(tex.sprig, sunView), f.cards.length);
  im.onBeforeRender = (_r, _s, cam) => {
    sunView.value.copy(sunDir).transformDirection(cam.matrixWorldInverse);
  };
  f.cards.forEach((c, i) => {
    im.setMatrixAt(i, c.m);
    im.setColorAt(i, c.c ?? new THREE.Color(1, 1, 1));
  });
  im.computeBoundingSphere();
  b.group.add(b.shade(im, true, false));
}

export function buildTrees(b: Build, tex: SanctuaryTextures, sunDir: THREE.Vector3) {
  const f: Foliage = { cards: [], wood: [], cypressCore: [] };
  buildOlive(b, f);
  buildCypresses(b, f);
  addFoliage(b, f, tex, sunDir);
}

/* ------------------------------------------------------------------ */
/* Grass and wildflowers                                               */
/* ------------------------------------------------------------------ */

const DRY_GRASS = [0x9c8250, 0x8a7c48, 0x6e7244, 0xb39860];
const BLOOMS = [0x9c2216, 0xa82a18, 0xdcd6c4, 0xd0a43c, 0x5d4d8a];

/**
 * Tufts in the joints at the terrace's edges, in the gaps, at the column bases, over the rock
 * and on the steps, with a few flowers among them; none where the archer stands or the camera looks.
 */
export function buildGrass(b: Build) {
  const r = rng(314);
  const tufts: Inst[] = [];
  const flowers: Inst[] = [];
  const dry = DRY_GRASS.map((c) => col(c));
  const blooms = BLOOMS.map((c) => col(c));
  const clear = (x: number, z: number) => Math.hypot(x - 0.2, z - 0.4) < 1.7 || (Math.abs(x - 0.5) < 1.1 && z < 0 && z > -8.2);
  const tuft = (x: number, y: number, z: number, s: number) => {
    if (clear(x, z)) return;
    tufts.push({
      m: mat(V(x, y, z), (r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3, V(s, s * (0.8 + r() * 0.6), s)),
      c: dry[Math.floor(r() * dry.length)].clone().multiplyScalar(0.8 + r() * 0.4),
    });
    if (r() < 0.4) {
      const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const fs = 0.22 + r() * 0.16;
        flowers.push({ m: mat(V(x + (r() - 0.5) * 0.3, y, z + (r() - 0.5) * 0.3), (r() - 0.5) * 0.4, r() * 6.28, (r() - 0.5) * 0.4, V(fs, fs, fs)), c: blooms[Math.floor(r() * blooms.length)] });
      }
    }
  };
  const budget = b.coarse ? 0.55 : 1;
  for (const s of b.slabRects) {
    const cx = (s.x0 + s.x1) / 2;
    const cz = (s.z0 + s.z1) / 2;
    const edge = Math.min(cx - PLAT.x0, PLAT.x1 - cx, cz - PLAT.z0, PLAT.z1 - cz);
    const p = (edge < 1.5 ? 0.55 : 0.12) * budget;
    if (r() < p) {
      const onX = r() < 0.5;
      const x = onX ? (r() < 0.5 ? s.x0 : s.x1) : lerp(s.x0, s.x1, r());
      const z = onX ? lerp(s.z0, s.z1, r()) : r() < 0.5 ? s.z0 : s.z1;
      tuft(x, 0.0, z, 0.2 + r() * 0.15);
    }
  }
  for (const h of b.holes) {
    const n = Math.round((2 + r() * 3) * budget);
    for (let k = 0; k < n; k++) tuft(lerp(h.x0, h.x1, r()), -0.24, lerp(h.z0, h.z1, r()), 0.3 + r() * 0.2);
  }
  for (const c of COLUMNS) {
    if (r() < 0.7) {
      const a = r() * 6.28;
      tuft(c.x + Math.cos(a) * 0.5, 0, c.z + Math.sin(a) * 0.5, 0.2 + r() * 0.12);
    }
  }
  const nRock = Math.round(170 * budget);
  for (let i = 0; i < nRock; i++) {
    const th = r() * Math.PI * 2;
    const d = 0.15 + r() * r() * 3.2;
    const fr = footR(th);
    const x = ROCK_C.x + Math.cos(th) * (fr + d);
    const z = ROCK_C.z + Math.sin(th) * (fr + d);
    tuft(x, rockYAt(x, z) - 0.05, z, 0.28 + r() * 0.25);
  }
  for (let i = 0; i < Math.round(40 * budget); i++) {
    const k = 1 + Math.floor(r() * 3);
    if (r() < 0.5) {
      const x = PLAT.x0 + r() * (PLAT.x1 - PLAT.x0 + 1);
      const z = PLAT.z0 - STEP_T * (k - 0.25);
      if (collapse(x, z) < 0.5) tuft(x, -STEP_H * k, z, 0.22 + r() * 0.14);
    } else {
      const z = PLAT.z0 + r() * (PLAT.z1 - PLAT.z0);
      tuft(PLAT.x1 + STEP_T * (k - 0.25), -STEP_H * k, z, 0.22 + r() * 0.14);
    }
  }
  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  for (const [geo, list] of [
    [makeTuftGeometry(r), tufts],
    [makeFlowerGeometry(), flowers],
  ] as [THREE.BufferGeometry, Inst[]][]) {
    const im = new THREE.InstancedMesh(geo, grassMat, list.length);
    list.forEach((t, i) => {
      im.setMatrixAt(i, t.m);
      im.setColorAt(i, t.c!);
    });
    im.computeBoundingSphere();
    b.group.add(b.shade(im, false, true));
  }
}
