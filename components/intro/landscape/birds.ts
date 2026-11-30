import * as THREE from "three";
import { hash1 } from "../math";
import { LIGHT_GLSL, SKY_GLSL } from "./sky";
import type { LandscapeUniforms } from "./uniforms";

/** Distant birds: a V of cranes drifting across the sky and an eagle circling over the left peaks. */

/** Wingbeat rate, radians per second. */
const FLAP_RATE = 3.4;
/** The cranes' route: start point, heading, speed (m/s) and how long before it loops (s). */
const SKEIN_START = new THREE.Vector3(52, 40, -150);
const SKEIN_HEADING = new THREE.Vector3(-0.8, 0.03, -0.6).normalize();
const SKEIN_SPEED = 2.6;
const SKEIN_LOOP = 140;
/** The eagle's circle: centre, radius, angular speed (rad/s) and bank angle. */
const EAGLE_CENTRE = new THREE.Vector3(-58, 34, -118);
const EAGLE_RADIUS = 14;
const EAGLE_RATE = 0.22;
const EAGLE_BANK = -0.35;

function makeBirdMaterial(u: LandscapeUniforms) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: u,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aWing;
      attribute vec2 aFlap; // phase, amplitude
      varying vec3 vWorld;
      void main() {
        vec3 p = position;
        float s = sin(uTime * ${FLAP_RATE.toFixed(1)} + aFlap.x);
        p.y += aWing * s * 1.5 * aFlap.y;
        p.x *= 1.0 - 0.12 * aWing * abs(s) * aFlap.y;
        vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      ${SKY_GLSL}
      ${LIGHT_GLSL}
      void main() {
        vec3 toCam = vWorld - cameraPosition;
        float dist = length(toCam);
        vec3 col = aerial(uSkyLow * 0.08, toCam / dist, dist, 0.0024);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** A low-poly bird. Local: forward -Z, wings along X, Y up. aWing: 0 at the body, 1 at the tips. */
function buildBirdGeometry() {
  const P: number[] = [];
  const W: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => {
    P.push(...a.slice(0, 3), ...b.slice(0, 3), ...c.slice(0, 3));
    W.push(a[3], b[3], c[3]);
  };
  // body and neck (a cross section so it reads from any side), trailing legs
  tri([0, 0, -2.3, 0], [0.18, 0, -0.2, 0], [0, 0, 1.4, 0]);
  tri([0, 0, -2.3, 0], [0, 0, 1.4, 0], [-0.18, 0, -0.2, 0]);
  tri([0, 0, -2.3, 0], [0, 0.2, -0.2, 0], [0, 0, 1.4, 0]);
  tri([0, 0, -2.3, 0], [0, 0, 1.4, 0], [0, -0.2, -0.2, 0]);
  tri([0, 0, 0.8, 0], [0.05, 0, 2.7, 0], [-0.05, 0, 2.7, 0]);
  for (const sx of [-1, 1]) {
    const sh0 = [0.12 * sx, 0, -0.5, 0];
    const sh1 = [0.12 * sx, 0, 0.35, 0];
    const el0 = [1.4 * sx, 0.2, -0.5, 0.45];
    const el1 = [1.4 * sx, 0.2, 0.55, 0.45];
    const tp0 = [2.6 * sx, 0.05, -0.15, 0.9];
    const tp1 = [3.0 * sx, 0.0, 0.35, 1];
    tri(sh0, el0, sh1);
    tri(sh1, el0, el1);
    tri(el0, tp0, el1);
    tri(el1, tp0, tp1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("aWing", new THREE.Float32BufferAttribute(W, 1));
  return g;
}

export function createBirds(scene: THREE.Scene, uniforms: LandscapeUniforms, coarse: boolean) {
  const CRANES = coarse ? 8 : 10;
  const geo = buildBirdGeometry();
  const flap = new Float32Array((CRANES + 1) * 2);
  for (let i = 0; i < CRANES + 1; i++) {
    flap[i * 2] = hash1(i + 700) * 6.28;
    // the eagle (last) mostly glides
    flap[i * 2 + 1] = i === CRANES ? 0.25 : 0.8 + hash1(i + 710) * 0.3;
  }
  geo.setAttribute("aFlap", new THREE.InstancedBufferAttribute(flap, 2));
  const birds = new THREE.InstancedMesh(geo, makeBirdMaterial(uniforms), CRANES + 1);
  birds.frustumCulled = false;
  scene.add(birds);
  // each crane's place in the V, relative to the leader
  const skein: THREE.Vector3[] = [];
  for (let i = 0; i < CRANES; i++) {
    const rank = Math.ceil(i / 2);
    const side = i === 0 ? 0 : i % 2 ? 1 : -1;
    skein.push(
      new THREE.Vector3(
        side * rank * 4.2 + (hash1(i + 800) - 0.5) * 2,
        (hash1(i + 810) - 0.5) * 2 - rank * 0.4,
        rank * 4.8 + (hash1(i + 820) - 0.5) * 3,
      ),
    );
  }
  const FWD = new THREE.Vector3(0, 0, -1);
  const skeinQ = new THREE.Quaternion().setFromUnitVectors(FWD, SKEIN_HEADING);
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);
  const q = new THREE.Quaternion();
  const roll = new THREE.Quaternion();
  const tmp = new THREE.Vector3();

  function update(time: number) {
    const travelled = (time % SKEIN_LOOP) * SKEIN_SPEED;
    for (let i = 0; i < CRANES; i++) {
      const o = skein[i];
      tmp.set(o.x, o.y, o.z).applyQuaternion(skeinQ);
      p.copy(SKEIN_START).addScaledVector(SKEIN_HEADING, travelled).add(tmp);
      p.y += Math.sin(time * 0.7 + i) * 0.35;
      s.setScalar(1.25);
      m.compose(p, skeinQ, s);
      birds.setMatrixAt(i, m);
    }
    const a = time * EAGLE_RATE;
    p.set(EAGLE_CENTRE.x + Math.cos(a) * EAGLE_RADIUS, EAGLE_CENTRE.y + Math.sin(a * 1.3) * 1.2, EAGLE_CENTRE.z + Math.sin(a) * EAGLE_RADIUS);
    tmp.set(-Math.sin(a), 0, Math.cos(a));
    q.setFromUnitVectors(FWD, tmp);
    roll.setFromAxisAngle(FWD, EAGLE_BANK);
    q.multiply(roll);
    s.setScalar(1.5);
    m.compose(p, q, s);
    birds.setMatrixAt(CRANES, m);
    birds.instanceMatrix.needsUpdate = true;
  }

  return { update };
}
