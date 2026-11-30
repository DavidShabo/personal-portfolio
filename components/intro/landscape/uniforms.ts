import * as THREE from "three";
import { skyRotation, HDR_SUN_EL } from "./sky";

/**
 * One uniforms object shared by every landscape material, so the sky, the light and the loaded
 * textures are set in one place. Texture slots start as `blank` until their image arrives.
 */
export function createLandscapeUniforms(sunDir: THREE.Vector3, blank: THREE.Texture, puffTex: THREE.Texture) {
  return {
    uSunDir: { value: sunDir },
    uTime: { value: 0 },
    uSky: { value: blank as THREE.Texture },
    uSkyRot: { value: skyRotation(sunDir) },
    uSunEl: { value: new THREE.Vector2(Math.asin(sunDir.y), THREE.MathUtils.DEG2RAD * HDR_SUN_EL) },
    /** scales the HDRI's radiance into the scene's exposure */
    uSkyGain: { value: 0.085 },
    /** 0 until the HDRI has loaded: the sky shader shows a flat fallback */
    uSkyReady: { value: 0 },
    // the sun as it arrives through the morning air, and the dome's light from above and from the horizon
    uSunCol: { value: new THREE.Color(1.0, 0.68, 0.4).multiplyScalar(1.25) },
    uSkyUp: { value: new THREE.Color(0.17, 0.2, 0.26) },
    uSkyLow: { value: new THREE.Color(0.24, 0.21, 0.19) },
    uSlopeD: { value: blank as THREE.Texture },
    uSlopeN: { value: blank as THREE.Texture },
    uCliffD: { value: blank as THREE.Texture },
    uCliffN: { value: blank as THREE.Texture },
    /** 0 until the slope and cliff diffuse maps have loaded */
    uTexReady: { value: 0 },
    uPuff: { value: puffTex },
  };
}
export type LandscapeUniforms = ReturnType<typeof createLandscapeUniforms>;
