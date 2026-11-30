import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash2Short } from "../math";
import type { Build } from "./build";
import { V, mat } from "./geometry";
import { PLAT, ROCK_C, ROCK_TOP, footR, rockNoise, rockProfile, rockYAt } from "./layout";
import { triMat, type SanctuaryTextures } from "./materials";

/** The rock outcrop under the terrace, loose boulders, and the earth showing through missing slabs. */

/** Rings of the outcrop mesh, as distances beyond the edge of its flat top. */
const RING_D = [-1.5, 0, 0.25, 0.6, 1.0, 1.5, 2.0, 2.6, 3.3, 4.1, 5.0, 6.0, 7.2, 8.6, 10.2, 12.0, 14.2, 17];
/** Boulders on the slopes: x, z, size. */
const BOULDERS: [number, number, number][] = [
  [9.3, -3.8, 0.9],
  [8.2, -9.6, 1.1],
  [-10.6, -6.5, 1.3],
  [-11.2, 2.4, 1.0],
  [2.6, -11.6, 1.4],
  [-5.8, -11.2, 1.2],
  [10.2, 3.6, 1.1],
];

/** The outcrop as a polar mesh around ROCK_C: a fan in the centre, then rings falling away with crags. */
function makeOutcropGeometry(segments: number) {
  const pos: number[] = [];
  const cl: number[] = [];
  const idx: number[] = [];
  pos.push(ROCK_C.x, ROCK_TOP, ROCK_C.z);
  cl.push(1, 1, 1);
  for (let i = 0; i < segments; i++) {
    const th = (i / segments) * Math.PI * 2;
    const fr = footR(th);
    for (let j = 0; j < RING_D.length; j++) {
      const d = RING_D[j];
      const jit = Math.min(1, Math.max(0, d) / 2.5);
      const ca = Math.cos(th);
      const sa = Math.sin(th);
      // crags at two scales, coherent around the ring
      const n1 = rockNoise(ca * 7 + d * 0.5, sa * 7 - d * 0.4) - 0.5;
      const n2 = rockNoise(ca * 19 + d * 1.3 + 5, sa * 19 - d * 1.1) - 0.5;
      const rr = fr + d + (n1 * 1.1 + n2 * 0.45) * jit;
      let y = rockProfile(th, d) + (n2 * 0.8 + (hash2Short(i + 3, j) - 0.5) * 0.25) * jit;
      if (d <= 0.01) y = ROCK_TOP;
      pos.push(ROCK_C.x + ca * rr, y, ROCK_C.z + sa * rr);
      const tone = 0.82 + rockNoise(ca * 4 + 9, sa * 4 + d * 0.3) * 0.3;
      cl.push(tone, tone * 0.98, tone * 0.95);
    }
  }
  const NJ = RING_D.length;
  for (let i = 0; i < segments; i++) {
    const i2 = (i + 1) % segments;
    idx.push(0, 1 + i2 * NJ, 1 + i * NJ);
    for (let j = 0; j < NJ - 1; j++) {
      const a = 1 + i * NJ + j;
      const b = 1 + i2 * NJ + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(cl, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A squashed, lumpy icosphere resting on the slope. */
function makeBoulder(x: number, z: number, s: number) {
  const b = new THREE.IcosahedronGeometry(1, 2);
  const p = b.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i);
    const py = p.getY(i);
    const pz = p.getZ(i);
    const k = 0.8 + rockNoise(px * 2.1 + x, pz * 2.1 + py * 1.7) * 0.4 + (rockNoise(px * 6 + 3, py * 6 + pz * 4) - 0.5) * 0.12;
    p.setXYZ(i, px * k, py * k * 0.68, pz * k);
  }
  b.computeVertexNormals();
  b.applyMatrix4(mat(V(x, rockYAt(x, z) + s * 0.2, z), 0, x, 0.2, V(s, s, s)));
  b.setAttribute("color", new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(0.92), 3));
  b.deleteAttribute("uv");
  return b;
}

export function buildTerrain(b: Build, tex: SanctuaryTextures) {
  const rockMat = triMat(tex.rock, { scale: 1 / 3.2, color: 0xe2d6c4, normalScale: 1.3, vertexColors: true });
  rockMat.addEventListener("dispose", tex.releaseAll);
  const outcrop = makeOutcropGeometry(b.coarse ? 96 : 150);
  const parts: THREE.BufferGeometry[] = [outcrop.toNonIndexed()];
  outcrop.dispose();
  for (const [x, z, s] of BOULDERS) parts.push(makeBoulder(x, z, s));
  const rock = new THREE.Mesh(mergeGeometries(parts)!, rockMat);
  parts.forEach((p) => p.dispose());
  b.group.add(b.shade(rock, false, true));

  // packed earth showing through the missing slabs
  const shape = new THREE.Shape([
    new THREE.Vector2(PLAT.x0 + 0.2, -(PLAT.z1 - 0.2)),
    new THREE.Vector2(PLAT.x1 - 0.1, -(PLAT.z1 - 0.2)),
    new THREE.Vector2(PLAT.x1 - 0.1, 5.9),
    new THREE.Vector2(3.9, -(PLAT.z0 + 0.1)),
    new THREE.Vector2(PLAT.x0 + 0.2, -(PLAT.z0 + 0.1)),
  ]);
  const earthGeo = new THREE.ShapeGeometry(shape);
  earthGeo.rotateX(-Math.PI / 2);
  const earthMat = triMat(tex.rock, { scale: 1 / 1.4, color: 0x7a6650 });
  earthMat.side = THREE.DoubleSide;
  const earth = new THREE.Mesh(earthGeo, earthMat);
  earth.position.y = -0.24;
  b.group.add(b.shade(earth, false, true));
}
