import * as THREE from "three";
import { createLandscape } from "../landscape";
import { rng } from "../math";
import { BOW_POS, SUN_POS } from "../world";
import {
  addStonework,
  buildColumns,
  buildEntablature,
  buildFallenDrums,
  buildToppledCapitalAndPlinth,
  layFoundationsAndRubble,
  layPaving,
  laySteps,
} from "./architecture";
import type { Build } from "./build";
import { createLights } from "./lights";
import { loadSanctuaryTextures } from "./materials";
import { buildBronzes, placeBust } from "./props";
import { buildTerrain } from "./terrain";
import { buildGrass, buildTrees } from "./vegetation";

/**
 * The sanctuary the archer stands in: a ruined hilltop temple terrace. Everything within about
 * 25 m of the bow is built here; the sky, clouds and far mountains come from the landscape.
 *
 * Scanned PBR textures (Poly Haven, CC0) are projected in world space onto procedurally built
 * Doric architecture, with a scanned bust on a plinth. One low sun casts a shadow map on
 * desktop; phones use shadows painted into the floor map instead.
 *
 * The build steps share one seeded random stream, so they run in a fixed order.
 */
export function createEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  manager: THREE.LoadingManager,
): { update(time: number, camera: THREE.Camera): void } {
  const landscape = createLandscape(renderer, scene, manager);
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const shadows = !coarse;
  const group = new THREE.Group();
  group.name = "sanctuary";
  scene.add(group);
  const b: Build = {
    group,
    R: rng(1977),
    coarse,
    shadows,
    shade: (o, cast = true, receive = true) => {
      o.castShadow = cast && shadows;
      o.receiveShadow = receive && shadows;
      return o;
    },
    arch: [],
    casters: [],
    blocks: [],
    slabRects: [],
    holes: [],
  };

  const tex = loadSanctuaryTextures(renderer, manager, coarse);
  const sunDir = SUN_POS.clone().sub(BOW_POS).normalize();
  const lights = createLights(scene, sunDir, shadows);
  const uTime = { value: 0 };

  buildColumns(b);
  buildEntablature(b);
  buildToppledCapitalAndPlinth(b);
  layPaving(b);
  laySteps(b);
  layFoundationsAndRubble(b);
  const drums = buildFallenDrums(b);
  buildTerrain(b, tex);
  buildTrees(b, tex, sunDir);
  buildGrass(b);
  buildBronzes(b, tex, uTime);
  placeBust(b, tex, manager);
  // last: needs every shadow caster, and makes the final draws from the random stream
  addStonework(b, tex, drums, sunDir);

  return {
    update(time: number, camera: THREE.Camera) {
      landscape.update(time, camera);
      uTime.value = time;
      lights.update(time);
    },
  };
}
