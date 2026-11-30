import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lerp } from "../math";
import type { Build } from "./build";
import { makeFloorMap, type Rect } from "./floor-map";
import { V, bake, chippedBlock, col, makeCapital, makeShaft, mat } from "./geometry";
import {
  BUST_POS,
  CAP_H,
  COLUMNS,
  COL_H,
  COL_RB,
  COL_RT,
  LAPIS,
  MADDER,
  PLAT,
  ROCK_TOP,
  STEP_H,
  STEP_T,
  collapse,
  rockYAt,
} from "./layout";
import { triMat, type SanctuaryTextures } from "./materials";

/**
 * The temple remains: columns, a fragment of entablature, paving, steps, foundations, rubble and
 * fallen drums. Everything carved from stone is merged into one mesh (`b.arch`); the paving and
 * step blocks are instanced (`b.blocks`). All steps draw from the shared random stream `b.R`,
 * so they must run in the order createEnvironment calls them.
 */

export function buildColumns(b: Build) {
  const { R } = b;
  const sub = b.coarse ? 3 : 5;
  COLUMNS.forEach((c, i) => {
    const shaft = makeShaft({ h: c.h, full: COL_H, rb: COL_RB, rt: COL_RT, broken: !c.standing, sub, seed: 100 + i, slip: c.slip });
    shaft.applyMatrix4(mat(V(c.x, 0, c.z), 0, R() * 0.3));
    b.arch.push(shaft);
    b.casters.push({ kind: "cyl", x: c.x, z: c.z, r: COL_RB * 0.95, h: c.h + (c.standing ? CAP_H : 0) });
    if (c.standing) {
      const cap = makeCapital(R, COL_RT);
      cap.applyMatrix4(mat(V(c.x, c.h, c.z), 0, (R() - 0.5) * 0.04, 0, V(1, 1.25, 1)));
      b.arch.push(cap);
    }
  });
}

/** The architrave, frieze and a stub of cornice still standing on the two corner columns. */
export function buildEntablature(b: Build) {
  const { R } = b;
  const cx = -6.2;
  const top = COL_H + CAP_H; // underside of the architrave
  const zf = -7.6 - 0.75; // front face, flush with the corner abacus
  const zb = -4.9; // axis of the second column, where the architrave block ends
  const face = cx + 0.66; // outer (+x) face of the architrave
  // faint traces of the original paint
  const lapisTint = new THREE.Color(1, 1, 1).lerp(col(LAPIS), 0.16);
  const madderTint = new THREE.Color(1, 1, 1).lerp(col(MADDER), 0.1);
  const block = (x: number, y: number, z: number, sx: number, sy: number, sz: number, tint?: THREE.Color, c = 0.035, rx = 0, rz = 0) => {
    const g = chippedBlock(R, c, 0.5);
    g.applyMatrix4(mat(V(x, y, z), rx, 0, rz, V(sx, sy, sz)));
    b.arch.push(tint ? bake(g, { color: tint }) : g);
  };
  // architrave in two courses
  const AH = 0.8;
  block(cx + 0.33, top + AH / 2, (zf + zb) / 2, 0.66, AH, zb - zf);
  block(cx - 0.33, top + AH / 2, (zf + zb) / 2 - 0.02, 0.66, AH, zb - zf - 0.04);
  // the thin band along the top of the architrave
  block(face + 0.03, top + AH - 0.04, (zf + zb) / 2, 0.07, 0.08, zb - zf - 0.02, madderTint, 0.08);
  // frieze: alternating grooved triglyphs and recessed plain panels
  const fy = top + AH;
  const FH = 0.82;
  const TW = 0.6;
  const c0 = zf + TW / 2;
  const c2 = zb;
  const c1 = (c0 + c2) / 2;
  const fEnd = c2 + 0.02; // the frieze breaks off over the second column
  block(cx - 0.12, fy + FH / 2, (zf + fEnd) / 2, 1.08, FH, fEnd - zf, undefined, 0.03);
  [c0, c1, c2].forEach((tz, i) => {
    const broken = i === 2;
    const w = broken ? TW * 0.55 : TW;
    const zc = broken ? tz - TW / 2 + w / 2 : tz;
    // small strip under the band, below each triglyph
    block(face + 0.02, top + AH - 0.12, zc, 0.05, 0.06, w * 0.95, madderTint, 0.12);
    // the triglyph: raised bars with a band on top
    block(face + 0.0, fy + FH / 2, zc, 0.1, FH, w, lapisTint, 0.02);
    const bars = broken ? 2 : 3;
    for (let k = 0; k < bars; k++) {
      const bz = zc - w / 2 + (TW * (k + 0.5)) / 3;
      block(face + 0.075, fy + FH / 2 - 0.05, bz, 0.06, FH - 0.1, TW / 3 - 0.08, lapisTint, 0.1);
    }
    block(face + 0.07, fy + FH - 0.045, zc, 0.08, 0.09, w, lapisTint, 0.08);
  });
  // plain panels set back between the triglyphs; one keeps a trace of its paint
  [
    [c0 + TW / 2, c1 - TW / 2],
    [c1 + TW / 2, c2 - TW / 2],
  ].forEach(([z0, z1], i) => block(face - 0.07, fy + FH / 2 - 0.02, (z0 + z1) / 2, 0.08, FH - 0.08, z1 - z0 - 0.02, i === 0 ? madderTint : undefined, 0.03));
  // a stub of the cornice over the corner, with a drip ledge under it, broken off along the flank
  const GH = 0.34;
  const gLen = 1.95;
  block(cx + 0.15, fy + FH + GH / 2, zf - 0.3 + gLen / 2, 1.75, GH, gLen, undefined, 0.05);
  block(cx + 0.95, fy + FH + 0.04, zf - 0.3 + gLen / 2 - 0.1, 0.3, 0.06, gLen - 0.35, undefined, 0.08);
  // the broken end: a wedge of the next cornice block still attached
  block(cx + 0.05, fy + FH + GH * 0.35, zf - 0.3 + gLen + 0.22, 1.2, GH * 0.7, 0.5, undefined, 0.16, 0.25, 0.1);
  b.casters.push({
    kind: "box",
    pts: [V(cx - 0.66, top, zf), V(face, top, zf), V(cx - 0.66, top, zb), V(face, top, zb), V(cx - 0.66, fy + FH + GH, zf), V(face, fy + FH + GH, zb)],
  });
}

/** A capital lying upside down against a drum, and the plinth that carries the bust. */
export function buildToppledCapitalAndPlinth(b: Build) {
  const { R } = b;
  const cap = makeCapital(R, COL_RT * 0.95);
  cap.applyMatrix4(mat(V(3.0, 0.75, -6.4), 0.12, -0.9, Math.PI / 2 - 0.08, V(1, 1.25, 1)));
  b.arch.push(cap);
  // a pillar with a moulded cap and base
  const p1 = chippedBlock(R, 0.035, 0.7);
  p1.applyMatrix4(mat(V(BUST_POS.x, 0.6, BUST_POS.z), 0, 0.55, 0.01, V(0.46, 1.0, 0.46)));
  const p2 = chippedBlock(R, 0.05, 0.7);
  p2.applyMatrix4(mat(V(BUST_POS.x, 1.16, BUST_POS.z), 0, 0.55, 0.01, V(0.58, 0.12, 0.58)));
  const p3 = chippedBlock(R, 0.05, 0.7);
  p3.applyMatrix4(mat(V(BUST_POS.x, 0.05, BUST_POS.z), 0, 0.55, 0, V(0.62, 0.1, 0.62)));
  b.arch.push(p1, p2, p3);
  b.casters.push({ kind: "cyl", x: BUST_POS.x, z: BUST_POS.z, r: 0.28, h: 1.8 });
}

/* ------------------------------------------------------------------ */
/* Paving, steps, foundations                                          */
/* ------------------------------------------------------------------ */

/** Queue one instanced stone block with a slightly varied warm tint. */
function addBlock(b: Build, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) {
  const { R } = b;
  b.blocks.push({ m: mat(V(x, y, z), rx, ry, rz, V(sx, sy, sz)), c: new THREE.Color().setHSL(0.09 + R() * 0.03, 0.08 + R() * 0.1, 0.86 + R() * 0.14) });
}

const nearColumn = (x: number, z: number) =>
  COLUMNS.some((c) => Math.hypot(c.x - x, c.z - z) < 1.3) || Math.hypot(x - BUST_POS.x, z - BUST_POS.z) < 0.8;

/**
 * Rows of slabs across the terrace, back to front. Slabs are missing in the collapsed corner,
 * along the worn edges and at random; missing ones near the terrace are kept as `holes`.
 */
export function layPaving(b: Build) {
  const { R } = b;
  let z = PLAT.z1;
  while (z > PLAT.z0 + 0.05) {
    let d = 0.86 + R() * 0.3;
    if (z - d - PLAT.z0 < 0.4) d = z - PLAT.z0;
    let x = PLAT.x0;
    let first = true;
    while (x < PLAT.x1 - 0.05) {
      let w = first ? 0.4 + R() * 1.0 : 0.95 + R() * 0.7;
      first = false;
      if (PLAT.x1 - x - w < 0.4) w = PLAT.x1 - x;
      const cx = x + w / 2;
      const cz = z - d / 2;
      x += w;
      const rr = Math.hypot(cx, cz);
      const cv = collapse(cx, cz);
      const edgeDist = Math.min(cx - PLAT.x0, PLAT.x1 - cx, cz - PLAT.z0, PLAT.z1 - cz);
      const bite = (cz - PLAT.z0 < 1.0 || PLAT.x1 - cx < 1.0) && !nearColumn(cx, cz) && Math.abs(cx - 0.4) > 1.4 && R() < 0.3;
      const gone = cv > 0.9 + R() * 1.6 || bite || (cx > 4.4 && cz > 3.6 && R() < 0.7) || (rr > 3.2 && !nearColumn(cx, cz) && R() < 0.06);
      const rect: Rect = { x0: cx - w / 2, z0: cz - d / 2, x1: cx + w / 2, z1: cz + d / 2 };
      if (gone) {
        if (cv < 2.6) b.holes.push(rect);
        continue;
      }
      b.slabRects.push(rect);
      laySlab(b, cx, cz, w, d, rr, edgeDist);
    }
    z -= d;
  }
}

/** One slab: settled close to the archer, looser and sunken further out; a few are cracked in two. */
function laySlab(b: Build, cx: number, cz: number, w: number, d: number, rr: number, edgeDist: number) {
  const { R } = b;
  const calm = rr < 2.8 ? 0.25 : 1;
  const loose = edgeDist < 1 ? 2.5 : 1;
  let y = -0.15 + (R() - 0.5) * 0.02 * calm;
  let tx = (R() - 0.5) * 0.02 * calm * loose;
  let tz = (R() - 0.5) * 0.02 * calm * loose;
  if (rr > 2.8 && R() < 0.07) {
    y -= 0.04 + R() * 0.05;
    tx += (R() - 0.5) * 0.06;
    tz += (R() - 0.5) * 0.06;
  }
  const ry = (R() - 0.5) * 0.012;
  if (w > 1.15 && R() < 0.1) {
    const f = 0.35 + R() * 0.3;
    const w1 = w * f;
    const w2 = w - w1;
    addBlock(b, cx - w / 2 + w1 / 2, y, cz, w1 - 0.014, 0.3, d - 0.014, tx, ry, tz);
    addBlock(b, cx + w / 2 - w2 / 2, y - 0.015, cz, w2 - 0.024, 0.3, d - 0.014, tx + 0.03, ry + 0.02, tz - 0.02);
  } else addBlock(b, cx, y, cz, w - 0.014, 0.3, d - 0.014, tx, ry, tz);
}

/** Three steps down the front and the right side, with blocks missing and shoved out of line. */
export function laySteps(b: Build) {
  const { R } = b;
  for (let k = 1; k <= 3; k++) {
    const top = -STEP_H * k;
    const hgt = -ROCK_TOP + top + 0.05;
    const yc = top - hgt / 2;
    {
      const zo = PLAT.z0 - STEP_T * k;
      const zi = PLAT.z0 - STEP_T * (k - 1) + 0.25;
      let x = PLAT.x0 - 0.2 + R() * 0.4;
      const xEnd = PLAT.x1 + STEP_T * k;
      while (x < xEnd - 0.05) {
        let w = 1.1 + R() * 0.8;
        if (xEnd - x - w < 0.4) w = xEnd - x;
        const cx = x + w / 2;
        const cz = (zo + zi) / 2;
        x += w;
        if (collapse(cx, cz) > 0.4 + R() * 1.4) continue;
        if (R() < 0.08 + 0.07 * k) continue;
        const shove = R() < 0.4 ? R() * 0.18 : 0;
        addBlock(b, cx, yc - shove * 0.4, cz - shove, w - 0.03, hgt, zi - zo, (R() - 0.5) * 0.03, (R() - 0.5) * 0.04, (R() - 0.5) * 0.02);
      }
    }
    {
      const xo = PLAT.x1 + STEP_T * k;
      const xi = PLAT.x1 + STEP_T * (k - 1) - 0.25;
      let z = PLAT.z0 - STEP_T * (k - 1);
      while (z < PLAT.z1 - 0.05) {
        let d = 1.1 + R() * 0.8;
        if (PLAT.z1 - z - d < 0.4) d = PLAT.z1 - z;
        const cz = z + d / 2;
        const cx = (xo + xi) / 2;
        z += d;
        if (collapse(cx, cz) > 0.4 + R() * 1.4) continue;
        if (cz > 3.4 && R() < 0.6) continue;
        if (R() < 0.08 + 0.07 * k) continue;
        const shove = R() < 0.4 ? R() * 0.18 : 0;
        addBlock(b, cx + shove, yc - shove * 0.4, cz, xo - xi, hgt, d - 0.03, (R() - 0.5) * 0.02, (R() - 0.5) * 0.04, (R() - 0.5) * 0.03);
      }
    }
  }
}

/** Blocks that slid off onto the rock: x, z. */
const RUBBLE: [number, number][] = [
  [5.6, -8.4],
  [6.7, -7.5],
  [4.7, -9.3],
  [7.6, -8.8],
  [8.4, -6.9],
  [3.4, -9.9],
  [8.7, -1.6],
  [9.4, 0.8],
  [-10.9, -3.2],
  [-10.8, 1.4],
  // below the front steps
  [-6.3, -10.4],
  [-3.1, -10.7],
  [-0.6, -10.9],
  [2.0, -10.6],
  [-8.7, -10.1],
  [1.1, -11.6],
];

/** Foundation courses along the open left and back edges, the slumped corner, and rubble. */
export function layFoundationsAndRubble(b: Build) {
  const { R } = b;
  const fh = -STEP_H - ROCK_TOP + 0.04;
  const fy = -STEP_H - fh / 2;
  let z = PLAT.z0 - 0.1;
  while (z < PLAT.z1) {
    const d = 1.2 + R() * 0.7;
    addBlock(b, PLAT.x0 + 0.38 + (R() - 0.5) * 0.08, fy, z + d / 2, 0.8, fh, d - 0.03, 0, (R() - 0.5) * 0.04, (R() - 0.5) * 0.03);
    z += d;
  }
  let x = PLAT.x0;
  while (x < PLAT.x1 + 0.4) {
    const w = 1.2 + R() * 0.7;
    if (!(x > 4.2 && R() < 0.6)) addBlock(b, x + w / 2, fy, PLAT.z1 - 0.38 + (R() - 0.5) * 0.08, w - 0.03, fh, 0.8, (R() - 0.5) * 0.03, (R() - 0.5) * 0.04, 0);
    x += w;
  }
  // the collapsed corner: blocks slumped along the diagonal
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4;
    const px = lerp(6.25, 3.75, t);
    const pz = lerp(-5.75, -8.25, t);
    addBlock(b, px + 0.1, -0.78 - R() * 0.1, pz - 0.1, 1.1, 0.9, 0.85, (R() - 0.5) * 0.1, Math.PI / 4 + (R() - 0.5) * 0.3, (R() - 0.5) * 0.1);
  }
  for (const [rx, rz] of RUBBLE) {
    const s = 0.5 + R() * 0.6;
    addBlock(b, rx, rockYAt(rx, rz) + s * 0.25, rz, s * (1 + R()), s * 0.7, s * (0.8 + R() * 0.6), (R() - 0.5) * 0.7, R() * 3, (R() - 0.5) * 0.7);
  }
  addBlock(b, 5.2, -0.62, -7.3, 2.1, 0.52, 0.95, 0.05, -0.6, -0.33);
}

/** Column drums lying where they rolled; one drum geometry, instanced. */
export function buildFallenDrums(b: Build) {
  const geo = makeShaft({ h: 1.0, full: 1.0, rb: 0.57, rt: 0.56, broken: false, capBottom: true, capTop: true, sub: b.coarse ? 3 : 5, seed: 501, drums: [0, 1.0] });
  geo.translate(0, -0.5, 0);
  const matrices: THREE.Matrix4[] = [];
  const lying = (x: number, z: number, yaw: number, y = 0.57, roll = 0, s = 1) => {
    const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, Math.PI / 2 + roll, "YXZ")), V(s, s, s));
    matrices.push(m);
    b.casters.push({ kind: "cyl", x, z, r: 0.62 * s, h: y + 0.57 * s });
  };
  lying(-4.4, -6.9, 0.35);
  lying(-3.2, -7.5, 0.5, 0.57, 0.04);
  lying(-5.0, -9.4, 1.2, -0.1, 0.14);
  lying(-8.4, -9.6, 0.3, -0.5, 0.25);
  lying(4.6, -4.6, 0.2);
  lying(7.6, -8.0, 0.9, rockYAt(7.6, -8.0) + 0.35, 0.3);
  lying(-3.6, 2.4, 0.9);
  // one still standing upright
  matrices.push(mat(V(-3.4, 0.5, 4.0), 0, 0.4, 0.03));
  return { geo, matrices };
}

/**
 * The stone meshes. Runs last: the floor map's painted shadows need every caster, and the slab
 * shapes are the last draws from the random stream.
 */
export function addStonework(b: Build, tex: SanctuaryTextures, drums: ReturnType<typeof buildFallenDrums>, sunDir: THREE.Vector3) {
  const stoneMat = triMat(tex.stone, { scale: 1 / 2.1, color: 0xf7f3ec, vertexColors: true, normalScale: 1.0, roughness: 0.92, streak: true });
  stoneMat.addEventListener("dispose", tex.releaseAll);
  const archGeo = mergeGeometries(b.arch)!;
  b.arch.forEach((g) => g.dispose());
  b.group.add(b.shade(new THREE.Mesh(archGeo, stoneMat)));
  const dm = new THREE.InstancedMesh(drums.geo, stoneMat, drums.matrices.length);
  drums.matrices.forEach((m, i) => dm.setMatrixAt(i, m));
  dm.computeBoundingSphere();
  b.group.add(b.shade(dm));

  const floorMap = makeFloorMap(b.coarse ? 512 : 1024, b.slabRects, b.casters, sunDir, tex.maxAniso);
  tex.own(floorMap);
  const slabMat = triMat(tex.paving, { scale: 1 / 0.95, color: 0xeee0cc, normalScale: 1.5, floor: { map: floorMap, baked: !b.shadows } });
  slabMat.addEventListener("dispose", tex.releaseAll);
  // three block shapes, dealt out in turn
  const variants = [chippedBlock(b.R, 0.016, 0.4), chippedBlock(b.R, 0.026, 0.6), chippedBlock(b.R, 0.014, 0.3)];
  variants.forEach((geo, vi) => {
    const mine = b.blocks.filter((_, i) => i % variants.length === vi);
    const im = new THREE.InstancedMesh(geo, slabMat, mine.length);
    mine.forEach((blk, i) => {
      im.setMatrixAt(i, blk.m);
      im.setColorAt(i, blk.c!);
    });
    im.computeBoundingSphere();
    b.group.add(b.shade(im));
  });
}
