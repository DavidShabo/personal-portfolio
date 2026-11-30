import * as THREE from "three";
import { V } from "./geometry";
import { FIRE_POS } from "./layout";

/**
 * Lights for the sanctuary: the low sun (the only shadow caster, desktop only), a sky/ground
 * fill, warm bounce from the paving onto the bow, and the flickering brazier.
 */
export function createLights(scene: THREE.Scene, sunDir: THREE.Vector3, shadows: boolean) {
  const key = new THREE.DirectionalLight(0xffd6a8, 3.4);
  key.position.copy(sunDir).multiplyScalar(45);
  key.target.position.set(0, 0, -1.5);
  scene.add(key, key.target);
  if (shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    // fitted around the terrace as seen from the sun
    const c = key.shadow.camera;
    c.left = -13;
    c.right = 13;
    c.top = 9.5;
    c.bottom = -7.5;
    c.near = 18;
    c.far = 75;
    c.updateProjectionMatrix();
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.035;
    key.shadow.radius = 4;
  }
  const hemi = new THREE.HemisphereLight(0xa8b8d8, 0x6a5440, 0.35);
  const bounce = new THREE.PointLight(0xffc08a, 1.6, 6, 2);
  bounce.position.set(0.9, 0.7, 1.5);
  const fire = new THREE.PointLight(0xff9a55, 1.1, 3.5, 2);
  fire.position.copy(FIRE_POS).add(V(0, 0.15, 0));
  scene.add(hemi, bounce, fire);

  return {
    /** Flicker the brazier light: three incommensurate sines around 1.0. */
    update(time: number) {
      fire.intensity = 1.0 + 0.18 * Math.sin(time * 9.1) + 0.12 * Math.sin(time * 23.7 + 1.3) + 0.1 * Math.sin(time * 5.3);
    },
  };
}
