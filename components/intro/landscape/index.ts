import * as THREE from "three";
import { SHARED_ASSET, SUN_POS } from "../world";
import { createBirds } from "./birds";
import { createCloudSea, createCloudSprites, makePuffTexture } from "./clouds";
import { createFarProps } from "./far-props";
import { createMountains } from "./mountains";
import { createSky } from "./sky";
import { createLandscapeUniforms, type LandscapeUniforms } from "./uniforms";

/**
 * The world beyond the terrace: a photographed sunrise sky that also lights the scene, a sea of
 * cloud seen from above, cloud towers the arrow flies past, limestone ranges fading into the
 * haze, a temple on a far crag, trees on a spur, and birds.
 *
 * Draw calls: sky, mountains, props, cloud sea, cloud sprites, birds (6).
 */

const ASSET = "/assets/intro/landscape/";

type TextureSlot = "uSlopeD" | "uSlopeN" | "uCliffD" | "uCliffN";

/** Load the scanned slope and cliff textures into their uniform slots; mark them ready once both diffuse maps are in. */
function loadRockTextures(
  renderer: THREE.WebGLRenderer,
  uniforms: LandscapeUniforms,
  blank: THREE.Texture,
  manager: THREE.LoadingManager,
  isDisposed: () => boolean,
) {
  const loader = new THREE.TextureLoader(manager);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const load = (url: string, srgb: boolean, slot: TextureSlot) =>
    loader.load(url, (t) => {
      if (isDisposed()) {
        t.dispose();
        return;
      }
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = maxAniso;
      t.needsUpdate = true;
      uniforms[slot].value = t;
      if (uniforms.uSlopeD.value !== blank && uniforms.uCliffD.value !== blank) uniforms.uTexReady.value = 1;
    });
  load(ASSET + "slope_diff.jpg", true, "uSlopeD");
  load(ASSET + "slope_nor.jpg", false, "uSlopeN");
  // the same scan as the sanctuary rock's diffuse
  load(SHARED_ASSET + "cliff_diff.jpg", true, "uCliffD");
  load(ASSET + "cliff_nor.jpg", false, "uCliffN");
}

export function createLandscape(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  manager: THREE.LoadingManager,
): { update(time: number, camera: THREE.Camera): void } {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const lod = coarse ? 0.6 : 1;
  const sunDir = SUN_POS.clone().normalize();
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  blank.needsUpdate = true;
  const puffTex = makePuffTexture();
  const uniforms = createLandscapeUniforms(sunDir, blank, puffTex);
  let disposed = false;
  const isDisposed = () => disposed;

  const sky = createSky(renderer, scene, uniforms, manager, coarse, isDisposed);
  loadRockTextures(renderer, uniforms, blank, manager, isDisposed);
  createMountains(scene, uniforms, lod);
  createFarProps(scene, uniforms, lod);
  createCloudSea(scene, uniforms, lod, coarse);
  const clouds = createCloudSprites(scene, uniforms, lod);
  const birds = createBirds(scene, uniforms, coarse);

  // textures held only in uniforms are not freed by the scene's teardown: they go with the sky material
  sky.material.addEventListener("dispose", () => {
    disposed = true;
    sky.pmrem.dispose();
    clouds.dispose();
    for (const t of new Set([uniforms.uSky.value, uniforms.uSlopeD.value, uniforms.uSlopeN.value, uniforms.uCliffD.value, uniforms.uCliffN.value, puffTex, blank])) t.dispose();
  });

  return {
    update(time: number, camera: THREE.Camera) {
      uniforms.uTime.value = time;
      sky.mesh.position.copy(camera.position);
      clouds.update(camera);
      birds.update(time);
    },
  };
}
