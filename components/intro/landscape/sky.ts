import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import type { LandscapeUniforms } from "./uniforms";

/**
 * The sky: a photographed sunrise (Poly Haven HDRI, CC0) on a dome around the camera, turned
 * and warped so the photograph's sun lands on SUN_POS. The same sky is baked into the scene's
 * environment map, so it also lights the PBR materials.
 */

const ASSET = "/assets/intro/landscape/";
/** Where the sun is in the HDRI (qwantani_sunset_puresky): equirect u, and elevation in degrees. */
export const HDR_SUN_U = 0.6;
export const HDR_SUN_EL = 6.06;

/** The sky's radiance in a world direction, and the horizon haze colour that matches it. */
export const SKY_GLSL = /* glsl */ `
  uniform sampler2D uSky;
  uniform mat3 uSkyRot;
  uniform vec2 uSunEl; // x: sun elevation in the world, y: in the photograph (radians)
  uniform float uSkyGain;
  uniform float uSkyReady;
  vec3 skyFallback(vec3 d) {
    float h = max(d.y, 0.0);
    vec3 c = mix(vec3(0.62, 0.6, 0.6), vec3(0.36, 0.47, 0.62), smoothstep(0.0, 0.5, h));
    return c * (uSkyGain / 0.5);
  }
  // radiance of the photographed sky in a world direction
  vec3 skyRadiance(vec3 d) {
    vec3 r = uSkyRot * d;
    // the photograph's sun is lower than ours: stretch the sky between horizon and sun so the
    // horizon stays put and the sun lands on SUN_POS (above it, ease back to the zenith)
    float e = asin(clamp(d.y, -1.0, 1.0));
    float k = uSunEl.y / uSunEl.x;
    float lo = e * k;
    float hi = uSunEl.y + (e - uSunEl.x) * (1.5707963 - uSunEl.y) / (1.5707963 - uSunEl.x);
    float eh = e < 0.0 ? e : mix(lo, hi, smoothstep(uSunEl.x * 0.8, uSunEl.x * 1.25, e));
    vec2 uv = vec2(atan(r.z, r.x) * 0.15915494 + 0.5, eh * 0.31830989 + 0.5);
    vec3 c = texture2D(uSky, uv).rgb * uSkyGain;
    // the stretch would smear the photograph's own sun glow into a pillar under ours:
    // flatten the brightest light near the photographed sun to the level of the sky
    // either side of it (the sun shader draws the real glow, round)
    vec2 su = vec2(${HDR_SUN_U.toFixed(3)}, uSunEl.y * 0.31830989 + 0.5);
    vec2 dd = vec2(fract(uv.x - su.x + 0.5) - 0.5, (uv.y - su.y) * 0.5) * 6.2831853;
    float w = 1.0 - smoothstep(0.12, 0.6, length(dd));
    if (w > 0.0) {
      vec3 side = texture2D(uSky, vec2(uv.x - 0.11, uv.y)).rgb + texture2D(uSky, vec2(uv.x + 0.11, uv.y)).rgb;
      // the stretched photo right under the sun is replaced by the sky beside it
      c = mix(c, side * 0.5 * uSkyGain, w * 0.85);
      const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
      float cap = dot(side, LW) * 0.5 * uSkyGain * 1.15;
      float l = dot(c, LW);
      float lc = l <= cap ? l : cap * (1.0 + log(l / cap) * 0.12);
      c *= mix(1.0, lc / max(l, 1e-5), w);
    }
    return mix(skyFallback(d), c, uSkyReady);
  }
  // the haze at the horizon in this direction: what distant things fade into
  vec3 hazeColor(vec3 dir) {
    vec3 f = normalize(vec3(dir.x, 0.0, dir.z));
    vec3 a = skyRadiance(normalize(f + vec3(0.0, 0.03, 0.0)));
    vec3 b = skyRadiance(normalize(f + vec3(0.0, 0.09, 0.0)));
    return mix(a, b, 0.4);
  }
`;

/** Light shared by the hand-written landscape shaders, in the same units as the sky. Needs SKY_GLSL. */
export const LIGHT_GLSL = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uSkyUp;
  uniform vec3 uSkyLow;
  // fade toward the horizon haze with distance (transmittance of the air)
  vec3 aerial(vec3 col, vec3 dir, float dist, float k) {
    float T = exp(-max(dist - 15.0, 0.0) * k);
    return col * T + hazeColor(dir) * (1.0 - T);
  }
`;

function makeSkyMaterial(u: LandscapeUniforms) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: u,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        gl_FragColor = vec4(skyRadiance(normalize(vDir)), 1.0);
      }
    `,
  });
}

/** World direction -> HDRI direction: a turn about the vertical that puts the HDRI sun's azimuth on SUN_POS. */
export function skyRotation(sunDir: THREE.Vector3) {
  const a = (HDR_SUN_U - 0.5) * Math.PI * 2;
  const hdrSun = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
  const yaw = Math.atan2(sunDir.x, sunDir.z) - Math.atan2(hdrSun.x, hdrSun.z);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  return new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
}

/**
 * Add the sky dome and bake the environment map from it: once now from the flat fallback,
 * again when the HDRI has loaded. Phones load a 1k copy of the same HDRI.
 */
export function createSky(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  uniforms: LandscapeUniforms,
  manager: THREE.LoadingManager,
  coarse: boolean,
  isDisposed: () => boolean,
) {
  const material = makeSkyMaterial(uniforms);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const bakeEnvironment = () => {
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(1000, 32, 16);
    envScene.add(new THREE.Mesh(envGeo, material));
    const old = scene.environment;
    scene.environment = pmrem.fromScene(envScene, 0, 1, 3000).texture;
    old?.dispose();
    envGeo.dispose();
  };
  bakeEnvironment();
  scene.environmentIntensity = 1.0;
  new HDRLoader(manager).load(ASSET + (coarse ? "sky_1k.hdr" : "sky_2k.hdr"), (tex) => {
    if (isDisposed()) {
      tex.dispose();
      return;
    }
    uniforms.uSky.value = tex;
    uniforms.uSkyReady.value = 1;
    bakeEnvironment();
    pmrem.dispose();
  });
  return { mesh, material, pmrem };
}
