import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { UV_VERTEX_GLSL } from "./glsl";
import { lerp, smoothstep } from "./math";

/**
 * Post-processing: render, lens bloom (desktop only), then one grading pass that tone maps and
 * writes to the screen.
 */

/** Exposure applied before the ACES curve in the grade pass. */
const EXPOSURE = 0.7;
/** Bloom strength at rest, and how much the approach to the sun (`boost` 0..1) adds. */
const BLOOM_STRENGTH = 0.22;
const BLOOM_STRENGTH_BOOST = 0.35;
const BLOOM_RADIUS = 0.55;
/** Bloom threshold (linear radiance): only the sun blooms at rest; close to it, more of the frame does. */
const BLOOM_THRESHOLD = 4.0;
const BLOOM_THRESHOLD_NEAR = 1.9;

/**
 * The final pass, in place of OutputPass: a vignette, veiling glare around the sun, ACES filmic
 * tone mapping (with exposure `uExposure`), sRGB encoding, light film grain, and the fade from
 * black (`uFade`) while the intro's assets load. The renderer itself does no tone mapping: the
 * composer renders into intermediate targets and only this pass writes to the screen.
 */
export function makeGradePass(): ShaderPass & { setSize(w: number, h: number): void } {
  const pass = new ShaderPass({
    name: "GradeShader",
    uniforms: {
      tDiffuse: { value: null },
      uRes: { value: new THREE.Vector2(1, 1) },
      uExposure: { value: 1 },
      uFade: { value: 1 },
      // the sun on screen (uv) and how much veiling glare it throws
      uSunUv: { value: new THREE.Vector2(0.5, 0.7) },
      uGlare: { value: 0 },
      // the sun's radius on screen, in units of the screen height
      uSunR: { value: 0.02 },
      uTime: { value: 0 },
    },
    vertexShader: UV_VERTEX_GLSL,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uRes;
      uniform float uExposure;
      uniform float uFade;
      uniform vec2 uSunUv;
      uniform float uGlare;
      uniform float uSunR;
      uniform float uTime;
      varying vec2 vUv;

      // ACES filmic curve (Stephen Hill's fit, as in three.js)
      vec3 gradeFit(vec3 v) {
        vec3 a = v * (v + 0.0245786) - 0.000090537;
        vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
        return a / b;
      }
      vec3 aces(vec3 c) {
        const mat3 IN = mat3(
          vec3(0.59719, 0.07600, 0.02840),
          vec3(0.35458, 0.90834, 0.13383),
          vec3(0.04823, 0.01566, 0.83777));
        const mat3 OUT = mat3(
          vec3(1.60475, -0.10208, -0.00327),
          vec3(-0.53108, 1.10813, -0.07276),
          vec3(-0.07367, -0.00605, 1.07602));
        c *= uExposure / 0.6;
        c = OUT * gradeFit(IN * c);
        return clamp(c, 0.0, 1.0);
      }
      vec3 toSRGB(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c));
      }
      float grainHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec3 hdr = texture2D(tDiffuse, vUv).rgb;
        // vignette, applied before the curve like real lens falloff
        vec2 v = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
        hdr *= mix(1.0, 0.72, smoothstep(0.35, 1.15, length(v)));
        // veiling glare: light scattered in the air and the lens warms and lifts
        // everything near the sun, clouds and stone included
        if (uGlare > 0.0) {
          vec2 sd = (vUv - uSunUv) * vec2(uRes.x / uRes.y, 1.0);
          float d = length(sd);
          vec3 warm = vec3(1.0, 0.6, 0.3);
          // multiplied in away from the disc only, so the surface keeps its contrast
          float away = smoothstep(uSunR * 0.9, uSunR * 2.2 + 0.02, d);
          hdr = hdr * (1.0 + uGlare * 0.5 * exp(-d * 1.6) * warm)
              + warm * uGlare * (exp(-d * 5.0) * 0.5 * away + exp(-d * 1.3) * 0.22 * mix(0.25, 1.0, away));
        }
        vec3 col = toSRGB(aces(hdr));
        // fine film grain, strongest in the mid tones, hidden in the highlights
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float g = grainHash(gl_FragCoord.xy + fract(uTime * 7.13) * 917.0) - 0.5;
        col += g * 0.022 * (1.0 - lum) * smoothstep(0.0, 0.25, lum);
        gl_FragColor = vec4(col * uFade, 1.0);
      }
    `,
  }) as ShaderPass & { setSize(w: number, h: number): void };
  const res = pass.uniforms.uRes.value as THREE.Vector2;
  pass.setSize = (w: number, h: number) => {
    res.set(w, h);
  };
  return pass;
}

/** The composer with its passes; `setBoost` drives the bloom as the arrow nears the sun. */
export function createPostProcessing(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, coarse: boolean) {
  const composer = new EffectComposer(renderer);
  let bloom: UnrealBloomPass;
  let grade: ReturnType<typeof makeGradePass>;
  try {
    composer.addPass(new RenderPass(scene, camera));
    // phones skip the bloom and rely on the glow drawn around the sun itself
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD);
    bloom.enabled = !coarse;
    composer.addPass(bloom);
    grade = makeGradePass();
    grade.uniforms.uExposure.value = EXPOSURE;
    composer.addPass(grade);
  } catch (err) {
    composer.dispose();
    throw err;
  }

  return {
    composer,
    grade,
    setBoost(boost: number) {
      bloom.strength = BLOOM_STRENGTH + boost * BLOOM_STRENGTH_BOOST;
      bloom.threshold = lerp(BLOOM_THRESHOLD, BLOOM_THRESHOLD_NEAR, smoothstep(0.1, 0.8, boost));
    },
  };
}
