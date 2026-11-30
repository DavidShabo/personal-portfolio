import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rng } from "../math";
import type { Build } from "./build";
import { V, bake, mat, segMat } from "./geometry";
import { BUST_POS, FIRE_POS } from "./layout";
import { makeEmberMaterial, makeFlameMaterial, triMat, type SanctuaryTextures } from "./materials";

/** Objects on the terrace: the bronze tripod with its fire, a shield, and the scanned marble bust. */

const lathe = (pts: [number, number][], segments: number) =>
  new THREE.LatheGeometry(
    pts.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );

/** Tripod legs, ring, bowl and handles around the fire position. */
function makeTripodParts() {
  const parts: THREE.BufferGeometry[] = [];
  const tx = FIRE_POS.x;
  const tz = FIRE_POS.z;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const top = V(tx + Math.cos(a) * 0.29, 0.98, tz + Math.sin(a) * 0.29);
    const knee = V(tx + Math.cos(a) * 0.36, 0.5, tz + Math.sin(a) * 0.36);
    const foot = V(tx + Math.cos(a) * 0.44, 0.06, tz + Math.sin(a) * 0.44);
    for (const [p, q, w] of [
      [foot, knee, 0.028],
      [knee, top, 0.022],
    ] as [THREE.Vector3, THREE.Vector3, number][]) {
      const leg = bake(new THREE.CylinderGeometry(0.75, 1, 1, 8, 1, true).translate(0, 0.5, 0));
      leg.applyMatrix4(segMat(p, q, w));
      parts.push(leg);
    }
    const paw = bake(new THREE.SphereGeometry(0.05, 8, 6));
    paw.applyMatrix4(mat(V(foot.x, 0.035, foot.z), 0, -a, 0, V(1.4, 0.7, 1)));
    parts.push(paw);
  }
  const ring = bake(new THREE.TorusGeometry(0.36, 0.011, 6, 36));
  ring.applyMatrix4(mat(V(tx, 0.5, tz), Math.PI / 2));
  parts.push(ring);
  const bowl = bake(
    lathe(
      [
        [0.02, 0.8],
        [0.14, 0.815],
        [0.24, 0.865],
        [0.31, 0.94],
        [0.345, 1.02],
        [0.36, 1.07],
        [0.375, 1.08],
        [0.36, 1.085],
        [0.335, 1.07],
        [0.31, 1.0],
        [0.25, 0.93],
        [0.12, 0.88],
        [0.0, 0.875],
      ],
      36,
    ),
  );
  bowl.translate(tx, 0, tz);
  parts.push(bowl);
  for (const s of [-1, 1]) {
    const h = bake(new THREE.TorusGeometry(0.075, 0.012, 6, 16));
    h.applyMatrix4(mat(V(tx + s * 0.355, 1.15, tz), 0, Math.PI / 2 + 0.1));
    parts.push(h);
  }
  return parts;
}

/** A round shield leaning against a column of the standing corner. */
function makeShield() {
  const shield = bake(
    lathe(
      [
        [0.0, 0.085],
        [0.12, 0.078],
        [0.24, 0.058],
        [0.33, 0.033],
        [0.39, 0.012],
        [0.4, 0.0],
        [0.465, -0.006],
        [0.475, -0.024],
        [0.44, -0.03],
        [0.3, 0.0],
        [0.0, 0.045],
      ],
      40,
    ),
  );
  const nrm = V(0.93, 0.3, -0.2).normalize();
  const sq = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), nrm);
  shield.applyMatrix4(new THREE.Matrix4().compose(V(-3.98, 0.46, -4.35), sq, V(1, 1, 1)));
  return shield;
}

/** Coals in the bowl and a flame card above them. */
function addFire(b: Build, uTime: THREE.IUniform) {
  const coals: THREE.BufferGeometry[] = [];
  const r = rng(9);
  for (let i = 0; i < 11; i++) {
    const a = r() * 6.28;
    const d = r() * 0.2;
    const c = new THREE.IcosahedronGeometry(0.05 + r() * 0.035, 0);
    c.applyMatrix4(mat(V(FIRE_POS.x + Math.cos(a) * d, 0.98 + r() * 0.04, FIRE_POS.z + Math.sin(a) * d), r() * 3, r() * 3, 0, V(1, 0.65, 1)));
    c.deleteAttribute("uv");
    coals.push(c.index ? c.toNonIndexed() : c);
  }
  b.group.add(new THREE.Mesh(mergeGeometries(coals)!, makeEmberMaterial(uTime)));
  const flameGeo = new THREE.PlaneGeometry(0.34, 0.6).translate(0, 0.3, 0);
  const flame = new THREE.Mesh(flameGeo, makeFlameMaterial(uTime));
  flame.position.set(FIRE_POS.x, 0.99, FIRE_POS.z);
  flame.scale.setScalar(0.55);
  flame.renderOrder = 2;
  b.group.add(flame);
}

/** Old bronze: dark, patchy, not shiny. The rock scan supplies the patchiness. */
export function buildBronzes(b: Build, tex: SanctuaryTextures, uTime: THREE.IUniform) {
  const parts = makeTripodParts();
  parts.push(makeShield());
  b.casters.push({ kind: "cyl", x: FIRE_POS.x, z: FIRE_POS.z, r: 0.3, h: 1.1 });
  const bronzeMat = triMat(tex.rock, { scale: 1.6, color: 0x9a7048, roughness: 0.62, normalScale: 0.2, ao: 0.5 });
  bronzeMat.metalness = 0.9;
  bronzeMat.side = THREE.DoubleSide;
  b.group.add(b.shade(new THREE.Mesh(mergeGeometries(parts)!, bronzeMat)));
  addFire(b, uTime);
}

/* ------------------------------------------------------------------ */
/* Scanned model                                                       */
/* ------------------------------------------------------------------ */

const MODEL_ASSET = "/assets/intro/sanctuary/";

/** Free a loaded model that will never be added to the scene. */
function disposeModel(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    const mm = m.material as THREE.MeshStandardMaterial;
    for (const t of [mm.map, mm.normalMap, mm.roughnessMap, mm.metalnessMap, mm.aoMap]) t?.dispose();
    mm.dispose();
  });
}

/**
 * Load a glTF model, scale it to `height`, rotate it and stand it with its base centred on `at`.
 * The scene's teardown frees `material.map`; the model's other maps go with their material.
 */
function placeModel(b: Build, tex: SanctuaryTextures, manager: THREE.LoadingManager, id: string, at: THREE.Vector3, height: number, rot: THREE.Euler) {
  new GLTFLoader(manager).load(
    `${MODEL_ASSET}${id}/${id}.gltf`,
    (g) => {
      const o = g.scene;
      // the intro was torn down while this was in flight
      if (tex.isDisposed()) return disposeModel(o);
      const size = new THREE.Box3().setFromObject(o).getSize(V());
      o.scale.setScalar(height / size.y);
      o.rotation.copy(rot);
      o.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(o);
      o.position.set(at.x - (box.min.x + box.max.x) / 2, at.y - box.min.y, at.z - (box.min.z + box.max.z) / 2);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        b.shade(m);
        const mm = m.material as THREE.MeshStandardMaterial;
        for (const t of [mm.map, mm.normalMap, mm.roughnessMap, mm.metalnessMap, mm.aoMap]) if (t) t.anisotropy = Math.min(8, tex.maxAniso);
        mm.addEventListener("dispose", () => {
          for (const t of [mm.normalMap, mm.roughnessMap, mm.metalnessMap, mm.aoMap]) t?.dispose();
        });
      });
      b.group.add(o);
    },
    undefined,
    tex.loadError(id),
  );
}

export function placeBust(b: Build, tex: SanctuaryTextures, manager: THREE.LoadingManager) {
  placeModel(b, tex, manager, "marble_bust_01", BUST_POS, 0.6, new THREE.Euler(0, 0.85, 0));
}
