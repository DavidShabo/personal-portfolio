import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lerp, rng, sinBump } from "../math";
import { canvas, canvasTexture, clean, disposeWith, gridIndex, repaintWhenLoaded, tint } from "./common";
import { makeBowCanvases, paintBow, vOf } from "./bow-textures";
import {
  DRAW_LENGTH,
  LIMB_RAD,
  LIMB_SEG,
  LOWER,
  NOCK_X,
  NOCK_Y,
  SEAT_ALONG,
  SEAT_OUT,
  SERVING_R,
  STATIONS,
  STRING_R,
  STRING_REST_Z,
  UPPER,
  bracedLimb,
  section,
  solveLimb,
  type LimbState,
} from "./limb-solver";

/**
 * The bow: one deforming tube for both limbs and the grip, carved tips with the string loops,
 * a small gilt rosette on the riser, and the string. `update(draw)` re-solves the limbs for a
 * draw of 0..1 and rewrites the vertex buffers in place.
 *
 * Bow space: limbs along Y, +Z toward the archer (the string side), the arrow points down -Z.
 */

/* ------------------------------------------------------------------ */
/* Limb tube                                                           */
/* ------------------------------------------------------------------ */

/** Rings from the lower tip to the upper tip. */
const RINGS = LIMB_SEG * 2 + 1;
/** Vertices per ring: the seam is duplicated for the texture. */
const RV = LIMB_RAD + 1;
/** Superellipse exponent of the section: flatter faces, rounded corners. */
const SECTION_EXP = 0.72;

/**
 * The section outline around a ring (ex, en: across and through the limb, -1..1) and the
 * directions of its normals (gx, gn), for a superellipse section.
 */
function sectionProfile() {
  const ex = new Float32Array(RV);
  const en = new Float32Array(RV);
  const gx = new Float32Array(RV);
  const gn = new Float32Array(RV);
  for (let j = 0; j < RV; j++) {
    const a = (j / LIMB_RAD) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    ex[j] = Math.sign(ca) * Math.pow(Math.abs(ca), SECTION_EXP);
    en[j] = Math.sign(sa) * Math.pow(Math.abs(sa), SECTION_EXP);
    gx[j] = Math.sign(ca) * Math.pow(Math.abs(ca), 2 - SECTION_EXP);
    gn[j] = Math.sign(sa) * Math.pow(Math.abs(sa), 2 - SECTION_EXP);
  }
  return { ex, en, gx, gn };
}

/** Which limb and station each ring of the tube follows (lower tip -> grip -> upper tip), and the rings' UVs. */
function mapRings(upper: LimbState, lower: LimbState) {
  const uvs = new Float32Array(RINGS * RV * 2);
  const ringLimb: LimbState[] = [];
  const ringIdx = new Int32Array(RINGS);
  for (let k = 0; k < RINGS; k++) {
    if (k < LIMB_SEG) {
      ringLimb.push(lower);
      ringIdx[k] = LIMB_SEG - k;
    } else {
      ringLimb.push(upper);
      ringIdx[k] = k - LIMB_SEG;
    }
    const st = ringLimb[k];
    const v = vOf(st.sp, STATIONS[ringIdx[k]] * st.sp.L);
    for (let j = 0; j < RV; j++) {
      // u along the bow (the grain), v around the section
      uvs[(k * RV + j) * 2] = v;
      uvs[(k * RV + j) * 2 + 1] = j / LIMB_RAD;
    }
  }
  return { uvs, ringLimb, ringIdx };
}

/** The limb tube's geometry, and a writer that lays its rings along the current limb shapes. */
function createLimbTube(upper: LimbState, lower: LimbState) {
  const positions = new Float32Array(RINGS * RV * 3);
  const normals = new Float32Array(RINGS * RV * 3);
  const { ex, en, gx, gn } = sectionProfile();
  const { uvs, ringLimb, ringIdx } = mapRings(upper, lower);
  const index = gridIndex(RINGS - 1, LIMB_RAD, RV);
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const nrmAttr = new THREE.BufferAttribute(normals, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  nrmAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("normal", nrmAttr);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(index);

  function write() {
    for (let k = 0; k < RINGS; k++) {
      const st = ringLimb[k];
      const i = ringIdx[k];
      const sign = st.sp.sign;
      const phi = st.P[i];
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      const cx = st.X[i];
      const cy = st.Y[i] * sign;
      const cz = st.Z[i];
      // belly normal in bow space
      const by = -sign * sp;
      const bz = cp;
      const rx = st.rx[i];
      const rn = st.rn[i];
      for (let j = 0; j < RV; j++) {
        const o = (k * RV + j) * 3;
        const on = en[j] * rn;
        positions[o] = cx + ex[j] * rx;
        positions[o + 1] = cy + by * on;
        positions[o + 2] = cz + bz * on;
        let nx = gx[j] / rx;
        let nb = gn[j] / rn;
        const l = Math.hypot(nx, nb) || 1;
        nx /= l;
        nb /= l;
        normals[o] = nx;
        normals[o + 1] = by * nb;
        normals[o + 2] = bz * nb;
      }
    }
    posAttr.needsUpdate = true;
    nrmAttr.needsUpdate = true;
  }

  return { geometry, write };
}

/** The limb's painted material; repainted with the scanned images once they load. */
function makeLimbMaterial(manager: THREE.LoadingManager) {
  const bowTex = makeBowCanvases();
  paintBow(bowTex, null);
  const map = canvasTexture(bowTex.c, true);
  const nmap = canvasTexture(bowTex.n, false);
  const arm = canvasTexture(bowTex.a, false);
  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap: nmap,
    // the canvases are not flipped (flipY = false), so green points down the texture
    normalScale: new THREE.Vector2(1, -1),
    roughnessMap: arm,
    metalnessMap: arm,
    aoMap: arm,
    aoMapIntensity: 0.85,
    roughness: 1,
    metalness: 1,
    envMapIntensity: 1.25,
  });
  disposeWith(mat, nmap, arm);
  repaintWhenLoaded(mat, ["walnut", "walnutNor", "walnutArm", "flamed", "leather", "leatherNor"], manager, (imgs) => {
    paintBow(bowTex, imgs);
    map.needsUpdate = true;
    nmap.needsUpdate = true;
    arm.needsUpdate = true;
  });
  return mat;
}

/* ------------------------------------------------------------------ */
/* Rosette and tips                                                    */
/* ------------------------------------------------------------------ */

/** A small embossed sun on the riser: a boss and twelve rays of slightly unequal length. */
function makeRosette() {
  const r = rng(9);
  const shape = new THREE.Shape();
  const RAYS = 12;
  for (let i = 0; i <= RAYS * 2; i++) {
    const a = (i / (RAYS * 2)) * Math.PI * 2 + 0.13;
    const rad = i % 2 === 0 ? 0.0145 + (r() - 0.5) * 0.002 : 0.0082;
    if (i === 0) shape.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else shape.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  const rays = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0012,
    bevelEnabled: true,
    bevelThickness: 0.0005,
    bevelSize: 0.0005,
    bevelSegments: 1,
  });
  const boss = new THREE.SphereGeometry(0.0068, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  boss.rotateX(Math.PI / 2);
  boss.scale(1, 1, 0.55);
  boss.translate(0, 0, 0.0016);
  const ring = new THREE.TorusGeometry(0.0074, 0.0009, 4, 20);
  ring.translate(0, 0, 0.0018);
  const geo = mergeGeometries([clean(rays), clean(boss), clean(ring)])!;
  // face +X, lying on the side of the riser
  geo.rotateY(Math.PI / 2);
  return geo;
}

function makeRosetteMesh(gold: THREE.Material) {
  const rosette = new THREE.Mesh(makeRosette(), gold);
  const [rx] = section(UPPER, 0.093);
  rosette.position.set(rx + 0.0003, 0.093, 0.001);
  rosette.rotation.x = 0.21; // slightly off level
  rosette.castShadow = true;
  return rosette;
}

/** The turned tip of an ear, with the string groove, and the string loop seated in it. */
function makeTipGeometry(seed: number) {
  // profile (radius, height) up the ear; the groove is where the loop sits
  const prof: [number, number][] = [
    [0.0, -0.016],
    [0.0112, -0.016],
    [0.0119, -0.0135],
    [0.0117, -0.0105],
    [0.0108, -0.009],
    [0.0108, -0.002],
    [0.0101, 0.006],
    [0.0094, 0.0075], // an incised ring
    [0.0101, 0.009],
    [0.0104, 0.02],
    [0.0098, 0.024],
    [0.0069, 0.0265],
    [0.0066, 0.03],
    [0.0069, 0.0335],
    [0.0102, 0.036],
    [0.0107, 0.041],
    [0.0094, 0.048],
    [0.0066, 0.054],
    [0.0, 0.0575],
  ];
  const cap = new THREE.LatheGeometry(
    prof.map(([x, y]) => new THREE.Vector2(x, y)),
    14,
  );
  tint(cap, seed % 2 ? "#d8c7a2" : "#cdb995", 0.18, seed);
  // darken the groove and the incised ring
  const pos = cap.attributes.position;
  const col = cap.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const dark = Math.max(sinBump(y, 0.024, 0.036), sinBump(y, 0.0065, 0.0085)) * 0.55;
    col.setXYZ(i, col.getX(i) * (1 - dark), col.getY(i) * (1 - dark * 1.1), col.getZ(i) * (1 - dark * 1.3));
  }
  const loop = new THREE.TorusGeometry(SEAT_OUT, STRING_R * 1.05, 5, 16);
  loop.rotateX(Math.PI / 2);
  loop.translate(0, SEAT_ALONG, 0);
  tint(loop, "#b8a27a", 0.1, seed + 1);
  return mergeGeometries([clean(cap), clean(loop)])!;
}

/** Tip meshes that follow the rigid ears of the given limbs. */
function createTips(limbs: LimbState[]) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, envMapIntensity: 0.7 });
  const vX = new THREE.Vector3();
  const vT = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const tips = limbs.map((st, i) => {
    const mesh = new THREE.Mesh(makeTipGeometry(31 + i * 7), mat);
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = true;
    return { st, mesh };
  });

  function place() {
    for (const { st, mesh } of tips) {
      const sign = st.sp.sign;
      const N = LIMB_SEG;
      const phi = st.P[N];
      vT.set(0, sign * Math.cos(phi), Math.sin(phi));
      vB.set(0, -sign * Math.sin(phi), Math.cos(phi));
      vX.set(sign, 0, 0);
      mesh.matrix.makeBasis(vX, vT, vB);
      mesh.matrix.setPosition(st.X[N], st.Y[N] * sign, st.Z[N]);
      mesh.matrixWorldNeedsUpdate = true;
    }
  }

  return { meshes: tips.map((t) => t.mesh), place };
}

/* ------------------------------------------------------------------ */
/* String                                                              */
/* ------------------------------------------------------------------ */

/** Points per half string: tip -> contact on the ear, contact -> serving, serving -> nock. */
const SEG = [4, 12, 5];
const HALF = SEG[0] + SEG[1] + SEG[2];
/** Points along the whole string. */
const SP = HALF * 2 + 1;
/** Sides of the string tube. */
const SR = 6;
const SRV = SR + 1;
/** Length of the serving either side of the nock. */
const SERVING_LEN = 0.085;
/** How far along nock -> tip the contact point is placed sideways (X), for a smooth lead-in. */
const CONTACT_X_BLEND = 0.85;
/** Repeats of the twist texture per unit of string length. */
const TWIST_REPEAT = 26;

/** Two-ply twist for the string: two strands winding around each other. */
function makeTwistTexture() {
  const { c, g } = canvas(32, 32);
  g.fillStyle = "#cfc3a6";
  g.fillRect(0, 0, 32, 32);
  for (let k = -2; k < 4; k++) {
    g.fillStyle = "rgba(60,44,30,0.6)";
    g.beginPath();
    g.moveTo(k * 16, 0);
    g.lineTo(k * 16 + 3, 0);
    g.lineTo(k * 16 + 3 + 32, 32);
    g.lineTo(k * 16 + 32, 32);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(255,248,230,0.4)";
    g.beginPath();
    g.moveTo(k * 16 + 7, 0);
    g.lineTo(k * 16 + 9, 0);
    g.lineTo(k * 16 + 9 + 32, 32);
    g.lineTo(k * 16 + 7 + 32, 32);
    g.closePath();
    g.fill();
  }
  const t = canvasTexture(c, true);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Write points p0..p0+n of the centre line `pts`, evenly spaced from a to b. */
function setSegment(pts: Float32Array, p0: number, n: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  for (let k = 0; k <= n; k++) {
    const f = k / n;
    const p = (p0 + k) * 3;
    pts[p] = ax + (bx - ax) * f;
    pts[p + 1] = ay + (by - ay) * f;
    pts[p + 2] = az + (bz - az) * f;
  }
}

/**
 * Lay one half of the string's centre line: tip -> contact on the ear -> end of the serving ->
 * nock. The lower half fills points 0..HALF; the upper half (`reverse`) runs nock -> tip after it.
 */
function layStringHalf(pts: Float32Array, st: LimbState, nock: THREE.Vector3, reverse: boolean) {
  const sign = st.sp.sign;
  const tx = st.X[LIMB_SEG];
  const ty = st.tY * sign;
  const tz = st.tZ;
  const cx = lerp(NOCK_X, tx, CONTACT_X_BLEND);
  const cy = st.cY * sign;
  const cz = st.cZ;
  // the serving ends a fixed distance from the nock, along the string
  let dx = cx - nock.x;
  let dy = cy - nock.y;
  let dz = cz - nock.z;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl;
  dy /= dl;
  dz /= dl;
  const sx = nock.x + dx * SERVING_LEN;
  const sy = nock.y + dy * SERVING_LEN;
  const sz = nock.z + dz * SERVING_LEN;
  if (!reverse) {
    setSegment(pts, 0, SEG[0], tx, ty, tz, cx, cy, cz);
    setSegment(pts, SEG[0], SEG[1], cx, cy, cz, sx, sy, sz);
    setSegment(pts, SEG[0] + SEG[1], SEG[2], sx, sy, sz, nock.x, nock.y, nock.z);
  } else {
    setSegment(pts, HALF, SEG[2], nock.x, nock.y, nock.z, sx, sy, sz);
    setSegment(pts, HALF + SEG[2], SEG[1], sx, sy, sz, cx, cy, cz);
    setSegment(pts, HALF + SEG[2] + SEG[1], SEG[0], cx, cy, cz, tx, ty, tz);
  }
}

/** The string tube's buffers (rewritten every frame), its per-point radius and its colours. */
function makeStringGeometry() {
  const radius = new Float32Array(SP);
  const geometry = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(SP * SRV * 3), 3);
  const nrm = new THREE.BufferAttribute(new Float32Array(SP * SRV * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(SP * SRV * 2), 2);
  pos.setUsage(THREE.DynamicDrawUsage);
  nrm.setUsage(THREE.DynamicDrawUsage);
  uv.setUsage(THREE.DynamicDrawUsage);
  const colors = new Float32Array(SP * SRV * 3);
  const linen = new THREE.Color("#d6c7a2");
  const serve = new THREE.Color("#a8301f");
  const servingFrom = SEG[0] + SEG[1];
  const servingTo = SP - 1 - servingFrom;
  for (let p = 0; p < SP; p++) {
    const served = p >= servingFrom && p <= servingTo;
    radius[p] = served ? SERVING_R : STRING_R;
    const cc = served ? serve : linen;
    for (let j = 0; j < SRV; j++) colors.set([cc.r, cc.g, cc.b], (p * SRV + j) * 3);
  }
  geometry.setAttribute("position", pos);
  geometry.setAttribute("normal", nrm);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(gridIndex(SP - 1, SR, SRV, true));
  return { geometry, pos, nrm, uv, radius };
}

/** The string as one tube from tip to tip, thicker and red where it is served at the centre. */
function createString(upper: LimbState, lower: LimbState, nock: THREE.Vector3) {
  const { geometry, pos, nrm, uv, radius } = makeStringGeometry();
  const mat = new THREE.MeshStandardMaterial({
    map: makeTwistTexture(),
    vertexColors: true,
    roughness: 0.75,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = true;

  const pts = new Float32Array(SP * 3);
  const tA = new THREE.Vector3();
  const u1 = new THREE.Vector3();
  const u2 = new THREE.Vector3();
  const AX = new THREE.Vector3(1, 0, 0);
  /** Lay the centre line along the current limbs and sweep the tube around it. */
  function write() {
    layStringHalf(pts, lower, nock, false);
    layStringHalf(pts, upper, nock, true);
    const P = pos.array as Float32Array;
    const N = nrm.array as Float32Array;
    const U = uv.array as Float32Array;
    let dist = 0;
    for (let p = 0; p < SP; p++) {
      const a = Math.max(0, p - 1);
      const b = Math.min(SP - 1, p + 1);
      tA.set(pts[b * 3] - pts[a * 3], pts[b * 3 + 1] - pts[a * 3 + 1], pts[b * 3 + 2] - pts[a * 3 + 2]).normalize();
      u1.crossVectors(tA, AX).normalize();
      u2.crossVectors(tA, u1);
      if (p > 0) {
        dist += Math.hypot(pts[p * 3] - pts[p * 3 - 3], pts[p * 3 + 1] - pts[p * 3 - 2], pts[p * 3 + 2] - pts[p * 3 - 1]);
      }
      const rad = radius[p];
      for (let j = 0; j < SRV; j++) {
        const ang = (j / SR) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nx = u1.x * ca + u2.x * sa;
        const ny = u1.y * ca + u2.y * sa;
        const nz = u1.z * ca + u2.z * sa;
        const o = (p * SRV + j) * 3;
        P[o] = pts[p * 3] + nx * rad;
        P[o + 1] = pts[p * 3 + 1] + ny * rad;
        P[o + 2] = pts[p * 3 + 2] + nz * rad;
        N[o] = nx;
        N[o + 1] = ny;
        N[o + 2] = nz;
        U[(p * SRV + j) * 2] = j / SR;
        U[(p * SRV + j) * 2 + 1] = dist * TWIST_REPEAT;
      }
    }
    pos.needsUpdate = true;
    nrm.needsUpdate = true;
    uv.needsUpdate = true;
  }

  return { mesh, write };
}

/* ------------------------------------------------------------------ */
/* The bow                                                             */
/* ------------------------------------------------------------------ */

export function makeBow(gold: THREE.Material, manager: THREE.LoadingManager) {
  const group = new THREE.Group();
  const upper = bracedLimb(UPPER);
  const lower = bracedLimb(LOWER);

  const tube = createLimbTube(upper, lower);
  const limbMesh = new THREE.Mesh(tube.geometry, makeLimbMaterial(manager));
  limbMesh.frustumCulled = false;
  limbMesh.castShadow = true;
  limbMesh.receiveShadow = true;
  group.add(limbMesh);

  group.add(makeRosetteMesh(gold));

  const tips = createTips([upper, lower]);
  group.add(...tips.meshes);

  /** The nocking point on the string; scene.ts seats the arrow on it. */
  const nock = new THREE.Vector3(NOCK_X, NOCK_Y, STRING_REST_Z);
  const string = createString(upper, lower, nock);
  group.add(string.mesh);

  /** Pose the bow for a draw of 0..1 (slightly negative while the string rings forward). */
  function update(draw: number) {
    const zN = STRING_REST_Z + draw * DRAW_LENGTH;
    solveLimb(upper, zN);
    solveLimb(lower, zN);
    nock.set(NOCK_X, NOCK_Y, zN);
    tube.write();
    tips.place();
    string.write();
  }

  update(0);
  return { group, update, nock };
}
