import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lerp, rng, smoothstep } from "../math";
import { canvas, canvasTexture, clean, disposeWith, gridIndex, repaintWhenLoaded, tint } from "./common";
import {
  ARROW_LEN,
  FEATHER_TH,
  SHAFT_TH,
  SHAFT_TW,
  makeTrailTexture,
  paintBronze,
  paintFeathers,
  paintShaft,
} from "./arrow-textures";

/**
 * The arrow: a textured shaft, a three-bladed bronze head, three feathers, small vertex-coloured
 * parts (nock, quills, glue), and the light trail that scene.ts stretches out in flight.
 *
 * Local space: the nock sits at the origin and the arrow points down -Z.
 */

const SHAFT_R = 0.0074;
const FLETCH_REAR = -0.034;
const FLETCH_FRONT = -0.236;
const FLETCH_H = 0.042;
/** Distances from the nock (m) of the thread bindings, as [start, end] pairs. */
const BINDINGS = [0.02, 0.046, 0.226, 0.262, 0.93, 0.956, 1.16, 1.2];
/** Distances from the nock of the two swollen reed nodes. */
const NODES = [0.43, 0.8];
const MADDER = "#8e2a22";

/* ------------------------------------------------------------------ */
/* Shaft                                                               */
/* ------------------------------------------------------------------ */

/** Shaft radius at z: slightly tapered foreshaft, swellings at the nodes and the bindings. */
function shaftRadius(z: number) {
  const d = -z;
  let r = d > 0.94 ? lerp(0.0069, 0.0062, (d - 0.94) / 0.26) : SHAFT_R;
  const node = (c: number) => Math.exp(-(((d - c) / 0.006) ** 2)) * 0.0007;
  r += node(NODES[0]) + node(NODES[1]);
  const bind = (a: number, b: number) => (d > a && d < b ? 0.0007 : 0);
  for (let i = 0; i < BINDINGS.length; i += 2) r += bind(BINDINGS[i], BINDINGS[i + 1]);
  return r;
}

/** Ring positions along the shaft: evenly spaced, plus extra rings at the binding edges and nodes. */
function shaftStations() {
  const zs = new Set<number>();
  for (let d = 0; d <= ARROW_LEN + 1e-6; d += 0.03) zs.add(+d.toFixed(4));
  for (const e of BINDINGS) {
    zs.add(e - 0.0005);
    zs.add(e + 0.0005);
  }
  for (const c of NODES) for (const k of [-0.008, -0.004, 0, 0.004, 0.008]) zs.add(c + k);
  return [...zs].filter((d) => d >= 0 && d <= ARROW_LEN).sort((a, b) => a - b);
}

function makeShaftGeometry() {
  const R = 8;
  const ds = shaftStations();
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  ds.forEach((d) => {
    const r = shaftRadius(-d);
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * Math.PI * 2;
      pos.push(Math.cos(a) * r, Math.sin(a) * r, -d);
      nrm.push(Math.cos(a), Math.sin(a), 0);
      uv.push(d / ARROW_LEN, j / R);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(gridIndex(ds.length - 1, R, R + 1));
  return geo;
}

function makeShaftMesh(manager: THREE.LoadingManager) {
  const shaftC = canvas(SHAFT_TW, SHAFT_TH).c;
  const shaftN = canvas(SHAFT_TW, SHAFT_TH).c;
  paintShaft(shaftC, shaftN, null);
  const map = canvasTexture(shaftC, true);
  const nor = canvasTexture(shaftN, false);
  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap: nor,
    normalScale: new THREE.Vector2(0.8, -0.8),
    roughness: 0.58,
    metalness: 0,
  });
  disposeWith(mat, nor);
  repaintWhenLoaded(mat, ["bamboo", "bambooNor", "walnut", "walnutNor"], manager, (imgs) => {
    paintShaft(shaftC, shaftN, imgs);
    map.needsUpdate = true;
    nor.needsUpdate = true;
  });
  return new THREE.Mesh(makeShaftGeometry(), mat);
}

/* ------------------------------------------------------------------ */
/* Head                                                                */
/* ------------------------------------------------------------------ */

/** Where the head's socket begins: it slides over the end of the shaft. */
const HEAD_Z0 = -ARROW_LEN + 0.03;
const BLADE_SEGS = 10;
const BLADE_LEN = 0.098;

/** One leaf-shaped blade at angle `th` around the axis, thick at the axis and sharp at the edge. */
function makeBlade(th: number, zStart: number) {
  const edge = (t: number) => 0.016 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 1.15) + 0.0035 * (1 - t);
  const er = new THREE.Vector3(Math.cos(th), Math.sin(th), 0);
  const pr = new THREE.Vector3(-Math.sin(th), Math.cos(th), 0);
  const pos: number[] = [];
  for (let i = 0; i < BLADE_SEGS; i++) {
    const t0 = i / BLADE_SEGS;
    const t1 = (i + 1) / BLADE_SEGS;
    const z0 = zStart - t0 * BLADE_LEN;
    const z1 = zStart - t1 * BLADE_LEN;
    const e0 = edge(t0);
    const e1 = edge(t1);
    const k0 = 0.0018 * (1 - t0);
    const k1 = 0.0018 * (1 - t1);
    for (const s of [1, -1]) {
      // axis side (thick) to edge (sharp)
      const A0 = er.clone().multiplyScalar(0.0015).addScaledVector(pr, k0 * s).setZ(z0);
      const A1 = er.clone().multiplyScalar(0.0015).addScaledVector(pr, k1 * s).setZ(z1);
      const E0 = er.clone().multiplyScalar(e0).setZ(z0);
      const E1 = er.clone().multiplyScalar(e1).setZ(z1);
      const tri = s > 0 ? [A0, E0, A1, A1, E0, E1] : [A0, A1, E0, A1, E1, E0];
      for (const v of tri) pos.push(v.x, v.y, v.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return clean(g);
}

/** Planar UVs for the head, and vertex colours: bright honed edges, darker green-brown hollows. */
function colourHead(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, -pos.getZ(i) * 9, (pos.getX(i) + pos.getY(i)) * 25);
  }
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const rad = Math.hypot(x, y);
    const onBlade = z < HEAD_Z0 - 0.024 ? 1 : 0;
    const polish = onBlade * smoothstep(0.006, 0.016, rad);
    const n = Math.sin(x * 900 + z * 310) * Math.sin(y * 760 - z * 420); // cheap mottling
    const patina = (1 - polish) * (0.35 + 0.35 * Math.max(0, n));
    col[i * 3] = lerp(0.82, 1.35, polish) * (1 - patina * 0.45);
    col[i * 3 + 1] = lerp(0.8, 1.25, polish) * (1 - patina * 0.15);
    col[i * 3 + 2] = lerp(0.74, 1.1, polish) * (1 - patina * 0.05);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
}

/** Socketed three-bladed head with a slender midrib carrying the blades to the point. */
function makeHeadGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const socket = new THREE.LatheGeometry(
    [
      [0.0, 0.0],
      [0.0074, 0.0],
      [0.0082, 0.006],
      [0.0072, 0.028],
      [0.0058, 0.04],
      [0.0, 0.042],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    10,
  );
  socket.rotateX(-Math.PI / 2);
  socket.translate(0, 0, HEAD_Z0);
  parts.push(clean(socket));
  const zStart = HEAD_Z0 - 0.026;
  for (let b = 0; b < 3; b++) parts.push(makeBlade((b / 3) * Math.PI * 2 + Math.PI / 6, zStart));
  const rib = new THREE.ConeGeometry(0.0042, BLADE_LEN + 0.008, 6);
  rib.rotateX(-Math.PI / 2);
  rib.translate(0, 0, zStart - (BLADE_LEN + 0.008) / 2 + 0.004);
  parts.push(clean(rib));
  const geo = mergeGeometries(parts)!;
  colourHead(geo);
  return geo;
}

function makeHeadMesh() {
  const bronze = paintBronze();
  const mat = new THREE.MeshStandardMaterial({
    map: bronze.map,
    roughnessMap: bronze.rough,
    color: 0xffffff,
    vertexColors: true,
    metalness: 1,
    roughness: 1,
  });
  disposeWith(mat, bronze.rough);
  // scene.ts raises emissiveIntensity in flight (1.6 to 5.6), which reads as a hot glint on the point
  mat.emissive.setRGB(0.4, 0.15, 0.035);
  mat.emissiveIntensity = 0;
  return new THREE.Mesh(makeHeadGeometry(), mat);
}

/* ------------------------------------------------------------------ */
/* Feathers and small parts                                            */
/* ------------------------------------------------------------------ */

function makeFletchingGeometry() {
  const NL = 16;
  const NH = 4;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const r = rng(808);
  for (let f = 0; f < 3; f++) {
    // the light feather points away from the bow, the two red ones at 120 degrees
    const theta = (f / 3) * Math.PI * 2 + (r() - 0.5) * 0.06;
    const er = [Math.cos(theta), Math.sin(theta)];
    const et = [-Math.sin(theta), Math.cos(theta)];
    const light = f === 0;
    const base = pos.length / 3;
    for (let i = 0; i <= NL; i++) {
      const t = i / NL;
      const z = lerp(FLETCH_REAR, FLETCH_FRONT, t);
      for (let k = 0; k <= NH; k++) {
        const w = k / NH;
        const rad = SHAFT_R + 0.0008 + w * FLETCH_H;
        // the vane cups a little and lies with a slight helical twist
        const side = 0.0045 * w * w + 0.0022 * (t - 0.5) * w;
        pos.push(er[0] * rad + et[0] * side, er[1] * rad + et[1] * side, z);
        uv.push(t, (light ? 64 : 0) / FEATHER_TH + (61 - w * 58) / FEATHER_TH);
      }
    }
    gridIndex(NL, NH, NH + 1, false, base, idx);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeFeatherMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    map: paintFeathers(),
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0,
  });
  // thin vanes: sunlight from behind shows through them
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#if NUM_DIR_LIGHTS > 0
      {
        vec3 L = directionalLights[ 0 ].direction;
        float thru = saturate( dot( -normal, L ) );
        float fwd = pow( saturate( dot( -geometryViewDir, L ) ), 3.0 );
        reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[ 0 ].color * ( 0.2 * thru + 0.25 * fwd );
      }
      #endif
      #include <lights_fragment_end>`,
    );
  };
  mat.customProgramCacheKey = () => "arrow-feather";
  return mat;
}

/** Nock, quills and glue dabs. Vertex-coloured so they share one draw call. */
function makeArrowDetails() {
  const parts: THREE.BufferGeometry[] = [];
  // nock: a collar and two prongs with the string slot between them (slot in the Y-Z plane)
  const collar = new THREE.CylinderGeometry(0.0083, 0.0078, 0.03, 10);
  collar.rotateX(Math.PI / 2);
  collar.translate(0, 0, -0.019);
  parts.push(tint(collar, "#cdb98f", 0.2, 3));
  for (const sx of [1, -1]) {
    // a segment of the collar's circle beyond the slot, extruded back past the string
    const R = 0.0079;
    const half = 0.0037;
    const a0 = Math.acos(half / R);
    const shape = new THREE.Shape();
    shape.moveTo(half, -Math.sin(a0) * R);
    shape.absarc(0, 0, R, -a0, a0, false);
    shape.lineTo(half, Math.sin(a0) * R);
    shape.closePath();
    const prong = new THREE.ExtrudeGeometry(shape, {
      depth: 0.0145,
      bevelEnabled: true,
      bevelThickness: 0.0012,
      bevelSize: 0.0006,
      bevelSegments: 2,
      curveSegments: 6,
    });
    if (sx < 0) prong.rotateZ(Math.PI);
    prong.translate(0, 0, -0.0045);
    parts.push(tint(prong, sx > 0 ? "#dccaa6" : "#d2bd96", 0.2, sx > 0 ? 4 : 14));
  }
  const ring = new THREE.TorusGeometry(0.0084, 0.0011, 4, 12);
  ring.translate(0, 0, -0.03);
  parts.push(tint(ring, MADDER, 0.05, 5));
  // quills and glue at the feather roots
  for (let f = 0; f < 3; f++) {
    const theta = (f / 3) * Math.PI * 2;
    const rr = SHAFT_R + 0.0013;
    const len = FLETCH_REAR - FLETCH_FRONT + 0.012;
    const quill = new THREE.CylinderGeometry(0.0013, 0.0017, len, 5);
    quill.rotateX(Math.PI / 2);
    quill.translate(Math.cos(theta) * rr, Math.sin(theta) * rr, (FLETCH_REAR + FLETCH_FRONT) / 2 - 0.004);
    parts.push(tint(quill, f === 0 ? "#f2ead8" : "#d8c6a6", 0.05, 6 + f));
    for (const [z, s] of [
      [FLETCH_FRONT - 0.024, 1],
      [FLETCH_REAR + 0.004, 0.7],
    ]) {
      const dab = new THREE.SphereGeometry(0.0036 * s, 6, 4);
      dab.scale(1, 0.75, 1.9);
      const a = theta + 0.35 * (f % 2 ? 1 : -1);
      dab.translate(Math.cos(a) * SHAFT_R, Math.sin(a) * SHAFT_R, z);
      parts.push(tint(dab, "#1b120d", 0.2, 9 + f));
    }
  }
  return mergeGeometries(parts.map(clean))!;
}

/* ------------------------------------------------------------------ */
/* Trail                                                               */
/* ------------------------------------------------------------------ */

function makeTrailMaterial() {
  const mat = new THREE.MeshBasicMaterial({
    map: makeTrailTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    opacity: 0,
  });
  // the chase camera rides inside the streak: let it thin out to nothing near the lens
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vTrailDepth;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvTrailDepth = -mvPosition.z;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vTrailDepth;")
      .replace(
        "#include <opaque_fragment>",
        "diffuseColor.a *= smoothstep( 0.15, 0.9, vTrailDepth );\n#include <opaque_fragment>",
      );
  };
  mat.customProgramCacheKey = () => "arrow-trail";
  return mat;
}

/**
 * One ribbon of the trail: `width` across, `len` long starting at z0, rolled by `roll` and
 * twisting by `twist` along its length, drifting off-axis by (offX, offY), using atlas columns u0..u1.
 */
function trailRibbon(width: number, len: number, z0: number, roll: number, offX: number, offY: number, u0: number, u1: number, twist: number) {
  const SEGS = 6;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= SEGS; i++) {
    const t = i / SEGS;
    const z = z0 + t * len;
    const a = roll + twist * t;
    const ox = offX * (0.4 + t);
    const oy = offY * (0.4 + t);
    for (const s of [-1, 1]) {
      pos.push(Math.cos(a) * (width / 2) * s + ox, Math.sin(a) * (width / 2) * s + oy, z);
      uv.push(s < 0 ? u0 : u1, t);
    }
    if (i < SEGS) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Streak of light behind the arrow: two crossed core ribbons and four loose wisps. */
function makeTrail(mat: THREE.Material) {
  const trail = new THREE.Group();
  const ribbons = [
    trailRibbon(0.032, 1, 0, 0, 0, 0, 0, 0.5, 0),
    trailRibbon(0.032, 1, 0, Math.PI / 2, 0, 0, 0, 0.5, 0),
    trailRibbon(0.014, 0.7, 0.05, 0.4, 0.014, 0.01, 0.5, 0.75, 0.5),
    trailRibbon(0.012, 0.55, 0.12, 2.1, -0.016, 0.012, 0.75, 1, -0.4),
    trailRibbon(0.011, 0.85, 0.02, 3.7, -0.008, -0.018, 0.5, 0.75, 0.7),
    trailRibbon(0.01, 0.4, 0.2, 5.2, 0.018, -0.012, 0.75, 1, -0.6),
  ];
  const mesh = new THREE.Mesh(mergeGeometries(ribbons)!, mat);
  mesh.frustumCulled = false;
  trail.add(mesh);
  trail.position.z = 0.02;
  return trail;
}

/* ------------------------------------------------------------------ */
/* The arrow                                                           */
/* ------------------------------------------------------------------ */

export function makeArrow(gold: THREE.Material, manager: THREE.LoadingManager) {
  const group = new THREE.Group();
  const shaft = makeShaftMesh(manager);
  const head = makeHeadMesh();
  const headMat = head.material as THREE.MeshStandardMaterial;

  // a single fine gilt ring behind the head
  const ferrule = new THREE.Mesh(new THREE.TorusGeometry(0.0072, 0.0011, 4, 14), gold);
  ferrule.position.z = -ARROW_LEN + 0.042;

  const feathers = new THREE.Mesh(makeFletchingGeometry(), makeFeatherMaterial());
  const detailMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  const details = new THREE.Mesh(makeArrowDetails(), detailMat);
  for (const m of [shaft, head, ferrule, feathers, details]) m.castShadow = true;
  shaft.receiveShadow = true;
  feathers.receiveShadow = true;

  const trailMat = makeTrailMaterial();
  const trail = makeTrail(trailMat);

  group.add(shaft, head, ferrule, feathers, details, trail);
  return { group, trail, trailMat, headMat };
}
