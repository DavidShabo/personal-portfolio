import * as THREE from "three";
import { NOISE_GLSL, UV_VERTEX_GLSL } from "./glsl";
import { SUN_POS, SUN_RADIUS } from "./world";

/**
 * The sun, drawn procedurally on one camera-facing quad (one draw call). Everything is in
 * units of the disc radius, so it holds up at any distance.
 *
 * From the terrace it is a small, very bright disc with a wide warm glow and faint rays. As
 * the arrow closes in (`boost` 0..1) the quad is scaled up and the shader lowers its own
 * exposure, the way a camera would, so surface detail becomes visible: animated cells, a
 * darker rim, a few spots, and arcs and streaks around the edge. At the end everything goes
 * to white for the impact.
 */

/** quad half-size in disc radii: the aureole is wide and very faint at the edge */
const EXTENT = 12;

const SUN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uBoost;
  varying vec2 vUv;
  #define TAU 6.28318530718
  ${NOISE_GLSL}

  // jittered-grid cells: x = distance to the nearest centre, y = distance to the wall
  vec2 cells(vec2 x, float t) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    float d1 = 8.0;
    float d2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 h = vec2(hash(n + g), hash(n + g + 19.7));
        vec2 o = 0.5 + 0.38 * sin(t * (0.6 + h) + h * TAU); // slow churning
        float d = length(g + o - f);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
      }
    }
    return vec2(d1, 0.5 * (d2 - d1));
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0 * ${EXTENT.toFixed(1)};
    float px = length(fwidth(p)) * 0.7;     // one screen pixel, in disc radii
    float r = length(p);
    float ang = atan(p.y, p.x);
    float boost = uBoost;

    // 0 from the terrace, 1 once the arrow is close: by flight progress, or by
    // how large the disc has grown on screen
    float near = max(smoothstep(0.08, 0.55, boost), smoothstep(80.0, 400.0, 1.0 / px));
    // the camera stops down as the disc grows (exposure is linear, so ease it)
    float expo = mix(1.0, 0.06, near * (2.0 - near));
    float white = smoothstep(0.82, 1.0, boost);

    vec3 col = vec3(0.0);
    float alpha = 0.0;

    // up close the limb has no edge: it melts into the glare over a few percent of the radius
    float soft = max(px, 0.09 * near);
    if (r < 1.0 + soft) {
      /* ---------------- the disc ---------------- */
      float mu = sqrt(max(1.0 - r * r, 0.0));
      // foreshortened surface coordinates: cells squash toward the limb
      vec2 dir = p / max(r, 1e-4);
      vec2 sp = dir * (asin(min(r, 1.0)) * 1.15);
      float t = uTime;

      vec2 g1 = cells(sp * 24.0 + vec2(3.0, 7.0), t * 0.35);
      float gran = smoothstep(0.0, 0.16, g1.y) * (1.0 - 0.45 * smoothstep(0.05, 0.7, g1.x));
      vec2 g2 = cells(sp * 63.0, t * 0.5);
      float fine = smoothstep(0.0, 0.2, g2.y);
      float detail = smoothstep(0.004, 0.0015, px); // the fine scale only once resolvable
      gran = mix(gran, gran * (0.75 + 0.25 * fine), detail);
      // larger, slowly drifting brightness variation
      float meso = fbm(sp * 4.0 + vec2(t * 0.01, 0.0));

      // darker and redder toward the edge
      float limb = 1.0 - (0.6 * (1.0 - mu) + 0.22 * (1.0 - mu) * (1.0 - mu)) * mix(1.0, 0.15, near);
      vec3 base = mix(vec3(0.85, 0.16, 0.015), vec3(1.0, 0.5, 0.12), pow(mu, 0.6));
      // the core runs white-hot even when stopped down
      base = mix(base, vec3(1.0, 0.72, 0.38), pow(mu, 3.0) * 0.4);
      // from far the eye only sees the white-hot centre
      base = mix(vec3(1.0, 0.8, 0.6), base, near);

      float tex = mix(mix(0.55, 0.25, near), 1.0 + 0.2 * near, gran) * (0.85 + 0.3 * meso);
      tex = mix(1.0, tex, mix(0.25, 1.0, near) * (0.35 + 0.65 * mu));

      // bright veins showing near the edge
      float fac = smoothstep(0.55, 0.8, fbm(sp * 9.0 + 11.0)) * (1.0 - mu) * 0.9;

      // a group of spots: dark cores with streaked surrounds
      vec2 sc = vec2(0.34, -0.22);
      float spots = 0.0;
      for (int k = 0; k < 3; k++) {
        vec2 c = sc + vec2(float(k) * 0.075, sin(float(k) * 2.3) * 0.035);
        float rad = 0.045 - float(k) * 0.011;
        vec2 dv = p - c;
        float d = length(dv) / rad;
        float fil = 0.75 + 0.25 * sin(atan(dv.y, dv.x) * 46.0 + vnoise(dv * 90.0) * 3.0);
        float pen = (1.0 - smoothstep(0.85, 1.05, d)) * fil * 0.55;
        float umb = 1.0 - smoothstep(0.35, 0.5, d);
        spots = max(spots, max(pen, umb * 0.92));
      }

      float I = limb * tex * (1.0 + fac) * (1.0 - spots);
      col = base * I;

      // intensity: blinding from far, readable up close, then white heat
      col *= 26.0 * expo;
      // up close the centre is far brighter than the limb: it blooms and burns
      col *= 1.0 + near * 0.7 * pow(mu, 2.5);
      // and the very core is simply overexposed
      col += vec3(1.0, 0.92, 0.8) * near * 1.6 * pow(mu, 4.0);
      // the heat of the impact: the surface brightens through to white
      col *= 1.0 + white * 3.0;
      col = mix(col, vec3(1.0, 0.95, 0.88) * (4.0 + 50.0 * white), white * white);

      alpha = 1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.3, r);
      col *= alpha;
    }

    /* ---------------- the rim: thin red edge, arcs, radial streaks ---------------- */
    float h = max(r - 1.0, 0.0);
    {
      // thin red rim with a fine fringe
      float spic = 0.6 + 0.4 * vnoise(vec2(ang * 140.0, uTime * 0.3));
      float chromo = exp(-h / (0.012 * spic)) * step(1.0, r + px);
      vec3 cc = vec3(1.0, 0.2, 0.08) * chromo * 0.45;

      // a few fibrous arcs and plumes anchored on the edge
      float prom = 0.0;
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float a0 = fi * 1.71 + 0.6 + sin(fi * 7.3) * 0.4;
        float span = 0.08 + 0.05 * fract(fi * 0.618);
        float da = (ang - a0);
        da = mod(da + 0.5 * TAU, TAU) - 0.5 * TAU;
        float x = da / span;                             // -1..1 across the arch
        float arch = (0.09 + 0.1 * fract(fi * 0.37)) * sqrt(max(1.0 - x * x, 0.0));
        float shell = exp(-pow((h - arch) / (0.012 + 0.01 * fract(fi * 0.71)), 2.0));
        float body = exp(-h / (0.03 + arch * 0.6)) * step(abs(x), 1.0) * 0.5;
        float fib = vnoise(vec2(da * 260.0, h * 40.0 - uTime * 0.05 + fi * 9.0));
        prom += (shell + body) * smoothstep(1.0, 0.6, abs(x)) * (0.4 + 0.9 * fib);
      }
      cc += vec3(1.0, 0.3, 0.1) * prom * 0.45;

      // uneven radial streaks
      float streak = vnoise(vec2(ang * 7.0, log(1.0 + h) * 1.5 - uTime * 0.01))
                   * 0.75 + vnoise(vec2(ang * 15.0, 3.0)) * 0.25;
      float corona = exp(-h * 3.5) * (0.25 + 0.9 * streak * streak);
      cc += vec3(1.0, 0.86, 0.72) * corona * 0.6;
      // glare hugging the edge
      cc += vec3(1.0, 0.62, 0.3) * (exp(-h * 9.0) * 0.35 + exp(-h * 2.6) * 0.45 + exp(-h * 0.7) * 0.22);
      cc *= step(1.0, r);

      // these only read once the camera has stopped down close to the disc
      col += cc * near * (1.0 + white * 2.0);
    }

    /* ---------------- the atmosphere around it, as seen from the ground ---------------- */
    {
      float far = 1.0 - near;
      // aureole: forward scattering in the haze, falling off roughly with angle squared
      vec3 aure = vec3(1.0, 0.6, 0.3) * (3.2 / (1.0 + 3.0 * h * h) - 0.05 * h)
                + vec3(1.0, 0.48, 0.2) * exp(-h * 0.5) * 0.35;
      aure = max(aure, 0.0) * 0.4;
      // faint rays
      float beams = vnoise(vec2(ang * 9.0, uTime * 0.02)) * 0.6 + vnoise(vec2(ang * 31.0, 5.0)) * 0.4;
      beams = smoothstep(0.35, 0.85, beams);
      aure *= 0.85 + 0.35 * beams * smoothstep(0.3, 2.5, h);
      // a lens would add a soft core bloom right around the disc
      aure += vec3(1.0, 0.75, 0.5) * exp(-h * 9.0) * 1.6;
      float edge = 1.0 - smoothstep(0.6, 1.0, r / ${EXTENT.toFixed(1)});
      col += aure * edge * far * step(1.0, r + px * 0.5);
      // at the very end the whole field fills with light
      // the impact: the glare swallows the disc with no edge anywhere
      col += vec3(1.0, 0.95, 0.88) * (4.0 + 50.0 * white) * white * white * exp(-max(r - 0.85, 0.0) * 1.6);
    }

    /* ---------------- light spilling across the edge, both ways ---------------- */
    {
      // monotonic: as bright as the limb all the way in, so there is never a ring
      float e = max(r - 1.0, 0.0);
      vec3 spill = vec3(1.0, 0.78, 0.52) * (0.85 * exp(-e * 8.0) + 0.3 * exp(-e * 2.2));
      // inside, the surface shows through it; outside, it fades into the streaks
      col += spill * near * (1.0 - white * 0.5);
    }

    // up close the disc is pure light added to the sky behind it, so it can never read
    // darker than its surroundings or show the sky as a ring around it
    gl_FragColor = vec4(col, alpha * (1.0 - near));
  }
`;

function makeSunMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // premultiplied: the disc covers what is behind it, the light around it adds
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: { value: 0 }, uBoost: { value: 0 } },
    vertexShader: UV_VERTEX_GLSL,
    fragmentShader: SUN_FRAG,
  });
}

/** how much the sun is drawn larger as the arrow closes in (the fall into it) */
export function sunSwell(boost: number) {
  return 1 + 3 * boost * boost;
}

export function createSun(): {
  group: THREE.Object3D;
  update(time: number, boost: number, camera: THREE.Camera): void;
} {
  const group = new THREE.Group();
  group.position.copy(SUN_POS);

  const mat = makeSunMaterial();
  const size = SUN_RADIUS * EXTENT * 2;
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  disc.frustumCulled = false;
  disc.renderOrder = -1;
  group.add(disc);

  function update(time: number, boost: number, camera: THREE.Camera) {
    mat.uniforms.uTime.value = time;
    mat.uniforms.uBoost.value = boost;
    // the group is never rotated, so the local quaternion is the world one
    disc.quaternion.copy(camera.quaternion);
    // the last stretch of the flight feels like falling into it
    disc.scale.setScalar(sunSwell(boost));
  }

  return { group, update };
}
