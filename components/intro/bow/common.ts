import * as THREE from "three";
import { rng } from "../math";

/** Helpers shared by the bow and the arrow: canvases, scanned images, merge-ready geometry. */

export function makeGold() {
  return new THREE.MeshStandardMaterial({
    color: 0xe0aa45,
    metalness: 1,
    roughness: 0.28,
    emissive: 0x6b3d08,
    emissiveIntensity: 0.55,
  });
}

export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

export function canvasTexture(c: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Free textures together with a material. The scene's teardown disposes each material and its
 * `map`, but not other maps it does not know about; this ties those to the material's dispose event.
 */
export function disposeWith(mat: THREE.Material, ...tex: THREE.Texture[]) {
  mat.addEventListener("dispose", () => tex.forEach((t) => t.dispose()));
}

/* Scanned PBR images (Poly Haven, CC0). The canvases are painted at once with flat stand-ins
   and repainted when the scans arrive. */
const ASSET = "/assets/intro/bow/";
const FILES = {
  walnut: "walnut_diff.jpg",
  walnutNor: "walnut_nor.jpg",
  walnutArm: "walnut_arm.jpg",
  flamed: "flamed_diff.jpg",
  leather: "leather_diff.jpg",
  leatherNor: "leather_nor.jpg",
  bamboo: "bamboo_diff.jpg",
  bambooNor: "bamboo_nor.jpg",
} as const;
export type ImgKey = keyof typeof FILES;
export type Imgs = Partial<Record<ImgKey, HTMLImageElement>>;

/** Load a set of scans, then call `done` once with whichever loaded (a failed one is left out). */
function loadImgs(keys: ImgKey[], manager: THREE.LoadingManager, done: (imgs: Imgs) => void) {
  const loader = new THREE.ImageLoader(manager);
  const out: Imgs = {};
  let left = keys.length;
  const finish = () => {
    if (--left === 0) done(out);
  };
  for (const k of keys) {
    loader.load(
      ASSET + FILES[k],
      (im) => {
        out[k] = im;
        finish();
      },
      undefined,
      finish,
    );
  }
}

/**
 * Repaint canvas textures once their scans arrive, unless `mat` has been disposed by then
 * (the intro was torn down while the images were in flight).
 */
export function repaintWhenLoaded(
  mat: THREE.Material,
  keys: ImgKey[],
  manager: THREE.LoadingManager,
  repaint: (imgs: Imgs) => void,
) {
  let disposed = false;
  mat.addEventListener("dispose", () => (disposed = true));
  loadImgs(keys, manager, (imgs) => {
    if (!disposed) repaint(imgs);
  });
}

/** Give every vertex of a geometry one colour (linear), so small parts can share a mesh. */
export function tint(geo: THREE.BufferGeometry, hex: string, jitter = 0, seed = 1) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const k = 1 + (r() - 0.5) * jitter;
    arr[i * 3] = c.r * k;
    arr[i * 3 + 1] = c.g * k;
    arr[i * 3 + 2] = c.b * k;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Strip a primitive down to position/normal/uv/color so different kinds can be merged. */
export function clean(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) {
    if (!["position", "normal", "uv", "color"].includes(name)) g.deleteAttribute(name);
  }
  if (!g.attributes.uv) {
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  return g;
}

/**
 * Triangle indices for a grid of `rows` x `cols` quads whose vertices run `stride` per row,
 * starting at vertex `base`. `flip` reverses the winding.
 */
export function gridIndex(rows: number, cols: number, stride: number, flip = false, base = 0, idx: number[] = []) {
  for (let k = 0; k < rows; k++) {
    for (let j = 0; j < cols; j++) {
      const a = base + k * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  return idx;
}
