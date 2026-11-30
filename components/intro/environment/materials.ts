import * as THREE from "three";
import { NOISE_GLSL } from "../glsl";
import { SHARED_ASSET } from "../world";
import { FLOOR_MIN, FLOOR_SIZE } from "./layout";

/**
 * Materials for the sanctuary: the scanned PBR texture sets (Poly Haven, CC0), a
 * MeshStandardMaterial variant that projects them in world space, and the brazier's flame and
 * embers.
 */

const ASSET = "/assets/intro/sanctuary/";

export interface PBRSet {
  diff: THREE.Texture;
  nor: THREE.Texture;
  arm: THREE.Texture;
}

/**
 * Loads the texture sets and owns them. Textures that only live in custom uniforms are not seen
 * by the scene's teardown (it frees `material.map` only), so they are released together through
 * `releaseAll`, which the materials using them call on dispose.
 */
export function loadSanctuaryTextures(renderer: THREE.WebGLRenderer, manager: THREE.LoadingManager, coarse: boolean) {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const loader = new THREE.TextureLoader(manager);
  const owned: THREE.Texture[] = [];
  let disposed = false;
  const loadError = (what: string) => (err: unknown) => {
    if (process.env.NODE_ENV !== "production") console.warn(`sanctuary: could not load ${what}`, err);
  };
  const tex = (url: string, srgb: boolean) => {
    const t = loader.load(
      url,
      (loaded) => {
        if (disposed) loaded.dispose();
      },
      undefined,
      loadError(url),
    );
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, maxAniso);
    owned.push(t);
    return t;
  };
  const pbr = (name: string, hi = false, diffUrl = `${ASSET}${name}_diff${hi ? "_2k" : ""}.jpg`): PBRSet => ({
    diff: tex(diffUrl, true),
    nor: tex(`${ASSET}${name}_nor${hi ? "_2k" : ""}.jpg`, false),
    arm: tex(`${ASSET}${name}_arm.jpg`, false),
  });
  const stone = pbr("stone");
  const paving = pbr("paving", !coarse);
  // the rock's diffuse is the same scan as the landscape's cliff
  const rock = pbr("rock", false, `${SHARED_ASSET}cliff_diff.jpg`);
  const bark = pbr("bark");
  const sprig = tex(`${ASSET}olive_sprig.png`, true);
  sprig.wrapS = sprig.wrapT = THREE.ClampToEdgeWrapping;

  return {
    stone,
    paving,
    rock,
    bark,
    sprig,
    maxAniso,
    loadError,
    /** true once the sanctuary has been torn down (late loads should free themselves) */
    isDisposed: () => disposed,
    /** keep a texture made elsewhere (the floor map) with the rest */
    own: (t: THREE.Texture) => owned.push(t),
    releaseAll: () => {
      disposed = true;
      owned.forEach((t) => t.dispose());
    },
  };
}
export type SanctuaryTextures = ReturnType<typeof loadSanctuaryTextures>;

/* ------------------------------------------------------------------ */
/* World-space (triplanar) projection                                  */
/* ------------------------------------------------------------------ */

export interface TriOpts {
  /** texture repeats per metre */
  scale: number;
  color?: THREE.ColorRepresentation;
  roughness?: number;
  normalScale?: number;
  ao?: number;
  vertexColors?: boolean;
  /** the floor map (floor-map.ts) and whether its painted shadows are used */
  floor?: { map: THREE.Texture; baked: boolean };
  /** rain-washed vertical streaks, for standing marble */
  streak?: boolean;
}

const TRI_VERT_PARS = /* glsl */ `
  varying vec3 vTpPos;
  varying vec3 vTpNrm;
  varying float vTpRand;
`;
const TRI_VERT = /* glsl */ `
  {
    vec4 tw = vec4(transformed, 1.0);
    vec3 tn = objectNormal;
    #ifdef USE_INSTANCING
    tw = instanceMatrix * tw;
    tn = mat3(instanceMatrix) * tn;
    vTpRand = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    #else
    vTpRand = 0.0;
    #endif
    tw = modelMatrix * tw;
    vTpPos = tw.xyz;
    vTpNrm = normalize(mat3(modelMatrix) * tn);
  }
`;
const TRI_FRAG_PARS = /* glsl */ `
  uniform sampler2D tpMap;
  uniform sampler2D tpNor;
  uniform sampler2D tpArm;
  uniform float tpScale;
  uniform float tpNormalScale;
  uniform float tpAo;
  varying vec3 vTpPos;
  varying vec3 vTpNrm;
  varying float vTpRand;
  #ifdef TP_FLOOR
  uniform sampler2D tpFloor;
  uniform vec2 tpFloorMin;
  uniform float tpFloorSize;
  #endif
  vec3 tpW;
  vec2 tpUX;
  vec2 tpUY;
  vec2 tpUZ;
  vec3 tpArmV;
`;
const TRI_MAP = /* glsl */ `
  {
    vec3 n = normalize(vTpNrm);
    tpW = pow(abs(n), vec3(4.0));
    tpW /= (tpW.x + tpW.y + tpW.z);
    vec3 p = vTpPos * tpScale + vec3(vTpRand * 7.13, vTpRand * 3.71, vTpRand * 5.27);
    tpUX = p.zy;
    tpUY = p.xz;
    tpUZ = p.xy;
    vec3 c = texture2D(tpMap, tpUX).rgb * tpW.x + texture2D(tpMap, tpUY).rgb * tpW.y + texture2D(tpMap, tpUZ).rgb * tpW.z;
    // a second, much larger sample breaks up the repeat
    vec3 q = vTpPos * tpScale * 0.11;
    float big = dot(texture2D(tpMap, q.xz + q.y * 0.37 + 0.5).rgb, vec3(0.333));
    c *= 0.78 + 0.5 * big;
    #ifdef TP_FLOOR
    // coarse weathered limestone: keep it warm but less yellow than the scan
    c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.75) * 1.04;
    #endif
    #ifdef TP_STREAK
    {
      // rain-washed streaks run down the vertical faces, darker under ledges, never on top faces
      float around = dot(vTpPos.xz, vec2(0.71, 0.71));
      float s1 = texture2D(tpMap, vec2(around * 1.9 + vTpRand * 3.1, vTpPos.y * 0.03)).g;
      float s2 = texture2D(tpMap, vec2(around * 4.3 + 0.37, vTpPos.y * 0.07 + 0.5)).g;
      float st = smoothstep(0.5, 0.78, s1 * 0.55 + s2 * 0.45);
      float vertical = 1.0 - smoothstep(0.55, 0.9, abs(n.y));
      c *= mix(1.0, 0.74, st * vertical);
      c = mix(c, c * vec3(1.06, 0.97, 0.86), smoothstep(0.35, 0.0, s2) * 0.5);
    }
    #endif
    diffuseColor.rgb *= c;
    tpArmV = texture2D(tpArm, tpUX).rgb * tpW.x + texture2D(tpArm, tpUY).rgb * tpW.y + texture2D(tpArm, tpUZ).rgb * tpW.z;
    #ifdef TP_FLOOR
    if (n.y > 0.8 && vTpPos.y > -0.16) {
      vec4 fm = texture2D(tpFloor, (vTpPos.xz - tpFloorMin) / tpFloorSize);
      diffuseColor.rgb *= fm.r * 2.0;
      // inlaid ochre and red stone, worn down with the slab
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 0.92, 0.5), fm.g * 0.75);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 0.55, 0.42), fm.b * 0.7);
      tpArmV.g = mix(tpArmV.g, tpArmV.g * 0.7, fm.g);
      #ifdef TP_BAKED
      diffuseColor.rgb *= mix(0.48, 1.0, fm.a);
      #endif
    }
    #endif
  }
`;
const TRI_NORMAL = /* glsl */ `
  {
    vec3 n = normalize(vTpNrm);
    vec3 tx = texture2D(tpNor, tpUX).xyz * 2.0 - 1.0;
    vec3 ty = texture2D(tpNor, tpUY).xyz * 2.0 - 1.0;
    vec3 tz = texture2D(tpNor, tpUZ).xyz * 2.0 - 1.0;
    tx.xy *= tpNormalScale;
    ty.xy *= tpNormalScale;
    tz.xy *= tpNormalScale;
    tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x);
    ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y);
    tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
    vec3 wn = normalize(tx.zyx * tpW.x + ty.xzy * tpW.y + tz.xyz * tpW.z);
    normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
  }
`;
const TRI_AO = /* glsl */ `
  {
    float ambientOcclusion = mix(1.0, tpArmV.r, tpAo);
    reflectedLight.indirectDiffuse *= ambientOcclusion;
    #if defined( USE_ENVMAP ) && defined( STANDARD )
    float dotNV = saturate(dot(geometryNormal, geometryViewDir));
    reflectedLight.indirectSpecular *= computeSpecularOcclusion(dotNV, ambientOcclusion, material.roughness);
    #endif
  }
`;

/** MeshStandardMaterial whose maps are projected from world space (no UVs needed, no visible seams). */
export function triMat(set: PBRSet, o: TriOpts) {
  const m = new THREE.MeshStandardMaterial({
    color: o.color ?? 0xffffff,
    roughness: o.roughness ?? 1,
    metalness: 0,
    vertexColors: o.vertexColors ?? false,
  });
  const uniforms: Record<string, THREE.IUniform> = {
    tpMap: { value: set.diff },
    tpNor: { value: set.nor },
    tpArm: { value: set.arm },
    tpScale: { value: o.scale },
    tpNormalScale: { value: o.normalScale ?? 1 },
    tpAo: { value: o.ao ?? 1 },
  };
  if (o.floor) {
    uniforms.tpFloor = { value: o.floor.map };
    uniforms.tpFloorMin = { value: new THREE.Vector2(FLOOR_MIN, FLOOR_MIN) };
    uniforms.tpFloorSize = { value: FLOOR_SIZE };
  }
  const key = `tri${o.floor ? (o.floor.baked ? "fb" : "f") : ""}${o.streak ? "s" : ""}`;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    if (o.floor) {
      sh.defines = sh.defines ?? {};
      sh.defines.TP_FLOOR = "";
      if (o.floor.baked) sh.defines.TP_BAKED = "";
    }
    if (o.streak) {
      sh.defines = sh.defines ?? {};
      sh.defines.TP_STREAK = "";
    }
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\n" + TRI_VERT_PARS)
      .replace("#include <project_vertex>", "#include <project_vertex>\n" + TRI_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + TRI_FRAG_PARS)
      .replace("#include <map_fragment>", TRI_MAP)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * tpArmV.g;")
      .replace("#include <normal_fragment_maps>", TRI_NORMAL)
      .replace("#include <aomap_fragment>", TRI_AO);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/* ------------------------------------------------------------------ */
/* Flame and embers                                                    */
/* ------------------------------------------------------------------ */

/** A flame on a quad that turns about the vertical to face the camera. */
export function makeFlameMaterial(uTime: THREE.IUniform) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 toCam = cameraPosition - c;
        vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x));
        float s = length(modelMatrix[0].xyz);
        vec3 wp = c + right * position.x * s + vec3(0.0, position.y * s, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        float y = vUv.y;
        float x = vUv.x - 0.5;
        x += (vnoise(vec2(y * 3.0 - uTime * 3.1, uTime * 0.7)) - 0.5) * 0.3 * y;
        float width = 0.4 * pow(1.0 - y, 0.85) * smoothstep(0.0, 0.16, y);
        float n = vnoise(vec2(vUv.x * 6.0, y * 5.0 - uTime * 4.7));
        float edge = width - abs(x) + (n - 0.5) * 0.12;
        float a = smoothstep(0.0, 0.07, edge);
        a *= smoothstep(1.0, 0.55, y + (n - 0.5) * 0.35);
        float core = smoothstep(0.04, 0.2, edge) * (1.0 - y * 0.9);
        vec3 c = mix(vec3(0.75, 0.24, 0.06), vec3(1.9, 1.2, 0.6), core);
        gl_FragColor = vec4(c, a);
      }
    `,
  });
}

/** Glowing coals: dark with hot spots that pulse. */
export function makeEmberMaterial(uTime: THREE.IUniform) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vW;
      ${NOISE_GLSL}
      void main() {
        float n = vnoise(vW.xz * 34.0 + vec2(uTime * 0.3, -uTime * 0.2)) * 0.7 + vnoise(vW.xy * 60.0) * 0.3;
        float pulse = 0.75 + 0.25 * sin(uTime * 6.0 + vW.x * 50.0) * sin(uTime * 3.7 + vW.z * 40.0);
        float glow = smoothstep(0.42, 0.78, n) * pulse;
        vec3 c = mix(vec3(0.03, 0.018, 0.012), vec3(1.15, 0.34, 0.07), glow);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
}
