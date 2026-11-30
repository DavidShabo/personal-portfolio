import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NOISE_GLSL } from "../glsl";
import { hash1 } from "../math";
import { TEMPLE_CRAG, heightAt, polar } from "./mountains";
import { LIGHT_GLSL, SKY_GLSL } from "./sky";
import type { LandscapeUniforms } from "./uniforms";

/**
 * Small distant props on the mountains, merged into one vertex-coloured mesh: a temple on the
 * island crag, and a line of cypresses with rows of olive trees on a spur of the near range.
 */

const STONE = 0xcdbb9c;
const STONE_DARK = 0x8a7a66;
const CYPRESS = 0x1a2420;
const OLIVE = 0x2f3529;

/** Collects coloured, transformed primitives for one merged mesh. */
class PropBuilder {
  parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  /** Takes ownership of `g`: keeps position and normal, bakes in the transform and a colour. */
  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, pos: THREE.Vector3, rotY = 0, scale = new THREE.Vector3(1, 1, 1), tilt = 0) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    for (const name of Object.keys(geo.attributes)) {
      if (name !== "position" && name !== "normal") geo.deleteAttribute(name);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    this.e.set(tilt, rotY, tilt * 0.6);
    this.q.setFromEuler(this.e);
    this.m.compose(pos, this.q, scale);
    geo.applyMatrix4(this.m);
    const c = new THREE.Color(color);
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.parts.push(geo);
  }
}

/** A small hexastyle Doric temple; origin at the centre of the stylobate base. */
function addTemple(pb: PropBuilder, at: THREE.Vector3, rotY: number, s: number, ruined: boolean) {
  const local = (x: number, y: number, z: number) =>
    new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).multiplyScalar(s).add(at);
  const scale = () => new THREE.Vector3(s, s, s);
  const W = 12;
  const D = 22;
  for (let i = 0; i < 3; i++) {
    const g = new THREE.BoxGeometry(W + 2 - i * 0.8, 0.5, D + 2 - i * 0.8);
    pb.add(g, STONE, local(0, 0.25 + i * 0.5, 0), rotY, scale());
  }
  const colH = 5.6;
  const y0 = 1.5;
  const colGeo = new THREE.CylinderGeometry(0.42, 0.52, colH, 7, 1);
  for (let row = 0; row < 2; row++) {
    const z = row === 0 ? D / 2 - 0.4 : -D / 2 + 0.4;
    for (let i = 0; i < 6; i++) {
      if (ruined && row === 1 && (i === 1 || i === 4)) continue;
      const x = -W / 2 + 0.6 + (i * (W - 1.2)) / 5;
      pb.add(colGeo.clone(), STONE, local(x, y0 + colH / 2, z), rotY, scale());
    }
  }
  // side colonnades, a few columns each
  for (const side of [-1, 1]) {
    for (let i = 1; i < 6; i++) {
      if (ruined && side === 1 && i > 2) continue;
      const z = D / 2 - 0.4 - (i * (D - 0.8)) / 6;
      pb.add(colGeo.clone(), STONE, local(side * (W / 2 - 0.6), y0 + colH / 2, z), rotY, scale());
    }
  }
  colGeo.dispose();
  // entablature
  const eTop = y0 + colH;
  const entLen = ruined ? D * 0.6 : D;
  const entZ = ruined ? D / 2 - entLen / 2 : 0;
  pb.add(new THREE.BoxGeometry(W, 0.9, entLen), STONE, local(0, eTop + 0.45, entZ), rotY, scale());
  pb.add(new THREE.BoxGeometry(W + 0.3, 0.8, entLen + 0.3), STONE_DARK, local(0, eTop + 1.3, entZ), rotY, scale());
  // pediment, only on the front
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2 - 0.3, 0);
  shape.lineTo(W / 2 + 0.3, 0);
  shape.lineTo(0, 2.4);
  shape.closePath();
  const ped = new THREE.ExtrudeGeometry(shape, { depth: ruined ? 1.2 : D, bevelEnabled: false, curveSegments: 1 });
  const pz = ruined ? D / 2 - 1.2 : -D / 2;
  pb.add(ped, STONE, local(0, eTop + 1.7, pz), rotY, scale());
  // cella wall behind the colonnade
  pb.add(new THREE.BoxGeometry(W - 3.2, colH * 0.9, D - 6), STONE_DARK, local(0, y0 + colH * 0.45, -0.5), rotY, scale());
}

function addCypress(pb: PropBuilder, at: THREE.Vector3, h: number, k: number) {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.5, 0.3),
    new THREE.Vector2(0.78, 0.22 * h),
    new THREE.Vector2(0.72, 0.5 * h),
    new THREE.Vector2(0.42, 0.78 * h),
    new THREE.Vector2(0.1, 0.97 * h),
    new THREE.Vector2(0, h),
  ];
  const g = new THREE.LatheGeometry(pts, 8);
  const w = 0.85 + hash1(k) * 0.4;
  pb.add(g, CYPRESS, at, hash1(k + 3) * 6, new THREE.Vector3(w, 1, w), (hash1(k + 5) - 0.5) * 0.08);
}

/** A line of cypresses along a spur of the near range, left of the sun, and olive rows below it. */
function addSpurTrees(pb: PropBuilder, lod: number) {
  const n = Math.round(11 * Math.max(0.6, lod));
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const th = -34 - t * 8 - (hash1(i + 500) - 0.5) * 0.8;
    const d = -4 + Math.sin(t * 3) * 2 + (hash1(i + 510) - 0.5) * 1.5;
    const p = polar(th, 125 + d);
    const y = heightAt(p.x, p.z);
    if (y < -4) continue;
    p.y = y - 0.3;
    addCypress(pb, p, 5.5 + hash1(i + 520) * 3.5, i + 530);
  }
  const olive = new THREE.SphereGeometry(1, 7, 5);
  const rows = 5;
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const d = -12 + r * 1.8;
    const per = Math.round(3 * Math.max(0.6, lod));
    for (let i = 0; i < per; i++) {
      k++;
      const th = -33 - (i / per) * 10 - hash1(k + 600) * 0.7;
      const p = polar(th, 125 + d);
      const y = heightAt(p.x, p.z);
      if (y < -5) continue;
      p.y = y + 0.4;
      const sc = 0.8 + hash1(k + 610) * 0.5;
      pb.add(olive.clone(), OLIVE, p, hash1(k + 620) * 3, new THREE.Vector3(sc * 0.9, sc * 0.55, sc * 0.75));
    }
  }
  olive.dispose();
}

function buildPropGeometry(lod: number) {
  const pb = new PropBuilder();
  const y = heightAt(TEMPLE_CRAG.x, TEMPLE_CRAG.z);
  addTemple(pb, new THREE.Vector3(TEMPLE_CRAG.x, y - 0.4, TEMPLE_CRAG.z), 0.28, 0.85, false);
  addSpurTrees(pb, lod);
  const geo = mergeGeometries(pb.parts);
  for (const g of pb.parts) g.dispose();
  return geo;
}

/** Vertex colour times a triplanar cliff texture, lit by the sun and sky, fading into the haze. */
function makePropMaterial(u: LandscapeUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vWorld;
      varying vec3 vN;
      varying vec3 vCol;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vN = normal;
        vCol = color;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uCliffD;
      uniform float uTexReady;
      varying vec3 vWorld;
      varying vec3 vN;
      varying vec3 vCol;
      ${NOISE_GLSL}
      ${SKY_GLSL}
      ${LIGHT_GLSL}
      void main() {
        vec3 n = normalize(vN);
        vec3 toCam = vWorld - cameraPosition;
        float dist = length(toCam);
        vec3 dir = toCam / dist;
        vec3 bw = abs(n);
        vec3 tex = texture2D(uCliffD, vWorld.zy * 0.25).rgb * bw.x + texture2D(uCliffD, vWorld.xy * 0.25).rgb * bw.z + texture2D(uCliffD, vWorld.xz * 0.25).rgb * bw.y;
        tex /= bw.x + bw.y + bw.z;
        vec3 alb = vCol * mix(vec3(1.0), tex / 0.45, 0.6 * uTexReady);
        float ndl = max(dot(n, uSunDir), 0.0);
        vec3 amb = mix(uSkyLow, uSkyUp, n.y * 0.5 + 0.5);
        vec3 col = alb * (uSunCol * ndl + amb * 0.8);
        col = aerial(col, dir, dist, 0.0024);
        float mist = smoothstep(2.0, -9.0, vWorld.y) * 0.6;
        col = mix(col, hazeColor(dir) * 0.9, mist);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createFarProps(scene: THREE.Scene, uniforms: LandscapeUniforms, lod: number) {
  scene.add(new THREE.Mesh(buildPropGeometry(lod), makePropMaterial(uniforms)));
}
