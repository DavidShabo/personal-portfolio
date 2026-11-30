import * as THREE from "three";

/**
 * World layout shared by the scene modules. Units are metres; the top of the
 * terrace is y = 0 and the archer looks down -Z toward the sun.
 */

/** About 15 degrees above the horizon as seen from the terrace. */
export const SUN_POS = new THREE.Vector3(0, 66, -240);
/** Radius of the sun's disc, in world units at SUN_POS. */
export const SUN_RADIUS = 9;
/** Where the bow's grip is held. */
export const BOW_POS = new THREE.Vector3(0, 1.8, 0);

/** Asset folder for textures used by more than one part of the scene. */
export const SHARED_ASSET = "/assets/intro/shared/";
