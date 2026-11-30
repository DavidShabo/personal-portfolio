import type * as THREE from "three";
import type { Rng } from "../math";
import type { Caster, Rect } from "./floor-map";

/** One instance of an instanced mesh: its transform and tint. */
export interface Inst {
  m: THREE.Matrix4;
  c?: THREE.Color;
}

/** State shared by the steps that build the sanctuary (see createEnvironment). */
export interface Build {
  group: THREE.Group;
  /** the shared random stream: steps that use it must keep their order */
  R: Rng;
  /** touch device: fewer segments and instances, no shadow map */
  coarse: boolean;
  shadows: boolean;
  /** turn shadow casting/receiving on for an object (when shadows are on) */
  shade<T extends THREE.Object3D>(o: T, cast?: boolean, receive?: boolean): T;
  /** carved stone, merged into one mesh at the end */
  arch: THREE.BufferGeometry[];
  /** what throws a painted shadow on the floor map */
  casters: Caster[];
  /** paving, step and rubble blocks (instanced) */
  blocks: Inst[];
  /** footprints of the slabs still in place, and of the gaps where they are missing */
  slabRects: Rect[];
  holes: Rect[];
}
