import * as THREE from "three";
import { lerp, smoothstep } from "./math";
import { SUN_POS } from "./world";

/**
 * Camera framing for the two held shots, adapted to the screen's aspect ratio.
 *
 * Aim: a three-quarter view of the bow from behind its right shoulder, the bow in the
 * left-centre third against the cloud beyond the colonnade, the sun up and to the right.
 * Greet: looking out toward the sun, pitched so the sun sits in the upper part of the frame
 * and the greeting text has clear sky and cloud below it.
 */

/**
 * Where the greeting shot starts (it then pushes slowly toward the sun). High and to the right
 * of the terrace, so the standing temple corner stays below and left of the greeting text.
 */
export const GREET_POS = new THREE.Vector3(2.5, 21, 12);
/** The greeting shot is this many degrees wider than the aim shot. */
export const GREET_FOV_EXTRA = 4;
/**
 * Where the sun sits in the greeting shot: its offset above the frame centre as a share of
 * the half-height of the frame.
 */
const GREET_SUN_HEIGHT = 0.36;
/** Aspect ratios the aim framing is tuned between: portrait phone .. wide desktop. */
const ASPECT_TALL = 0.7;
const ASPECT_WIDE = 1.35;

export interface Shots {
  aimPos: THREE.Vector3;
  aimLook: THREE.Vector3;
  /** vertical field of view of the aim shot, degrees */
  aimFov: number;
  greetLook: THREE.Vector3;
}

/** Fill `out` with the framing for a screen of the given aspect ratio. */
export function frameShots(aspect: number, out: Shots) {
  const k = smoothstep(ASPECT_TALL, ASPECT_WIDE, aspect);
  // on wide screens the shot is a little wider and higher so the corner's entablature fits at full draw
  out.aimPos.set(lerp(1.01, 1.7, k), 1.9, lerp(2.5, 3.7, k));
  out.aimLook.set(lerp(-1.97, -0.86, k), lerp(1.46, 3.6, k), -10);
  out.aimFov = lerp(68, 57, k);
  const half = THREE.MathUtils.degToRad(out.aimFov + GREET_FOV_EXTRA) / 2;
  const run = GREET_POS.z - SUN_POS.z;
  const pitch = Math.atan2(SUN_POS.y - GREET_POS.y, run) - Math.atan(GREET_SUN_HEIGHT * Math.tan(half));
  out.greetLook.set(SUN_POS.x, GREET_POS.y + Math.tan(pitch) * run, SUN_POS.z);
}
