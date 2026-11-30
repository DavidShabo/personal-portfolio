import * as THREE from "three";
import type { makeArrow, makeBow } from "./bow";
import { GREET_FOV_EXTRA, GREET_POS, frameShots, type Shots } from "./framing";
import { FULL_DRAG, MIN_DRAW } from "./gesture";
import { clamp01, easeInOutCubic, lerp, smoothstep } from "./math";
import { BOW_POS, SUN_POS, SUN_RADIUS } from "./world";
import { sunSwell, type createSun } from "./sun";
import type { createPostProcessing } from "./post";

/**
 * What happens in the intro, frame by frame: the camera through its phases, the visitor's
 * draw gesture, the bow and string, the arrow's flight, and the lens effects that follow it.
 *
 *   greet  -> camera looks out at the sun while the greeting shows
 *   pan    -> camera glides down to the bow
 *   aim    -> visitor presses, pulls back and releases
 *   flight -> camera chases the arrow into the sun
 *   impact -> white-gold flash, then the portfolio is revealed
 */

export type Phase = "greet" | "pan" | "aim" | "flight" | "impact";

export interface IntroCallbacks {
  onPhase(phase: Phase): void;
  /** 0..1 while the visitor is drawing the bow */
  onDraw(amount: number): void;
  /** 0..1 opacity of the full-screen flash */
  onFlash(amount: number): void;
  onDone(): void;
  /** a nudge for the hint: a too-short draw, or the idle demonstration */
  onNudge?(kind: "short" | "demo"): void;
}

/* ---------------------------- timing (s) ---------------------------- */

const GREET_TIME = 2.0;
const PAN_TIME = 2.4;
/** The pan stops a little wide of the aim pose (this share of the way back from the bow), then settles in. */
const SETTLE_WIDE = 0.14;
const SETTLE_TIME = 0.9;
/** Greeting push toward the sun, m/s. */
const GREET_PUSH = 0.35;
/** Idle in the aim phase (wall-clock): show the gesture after DEMO_AT, shoot by itself after AUTO_AT. */
const DEMO_AT = 6;
const AUTO_AT = 14;
/** The demonstration: the string comes back to DEMO_DRAW and relaxes over DEMO_LEN, then rests DEMO_REST. */
const DEMO_LEN = 1.8;
const DEMO_REST = 0.2;
const DEMO_DRAW = 0.4;
/** After impact, hold this long before handing over to the page. */
const IMPACT_HOLD = 0.3;

/* ---------------------------- drawing ---------------------------- */

/** Draw added per second while Space/Enter is held, and while the intro shoots by itself. */
const KEY_DRAW_RATE = 1.2;
const AUTO_DRAW_RATE = 0.9;
/** The automatic shot is released at this draw. */
const AUTO_RELEASE_DRAW = 0.9;
/** How fast the drawn amount follows the gesture (exponential approach, 1/s); slower when automatic. */
const DRAW_FOLLOW = 14;
const AUTO_DRAW_FOLLOW = 6;
/** A too-short release twangs the string if it was drawn past TWANG_MIN, by at least TWANG_AMOUNT. */
const TWANG_MIN = 0.02;
const TWANG_AMOUNT = 0.06;
/** After release the string rings: decay (1/s) and angular frequency (rad/s) of the vibration. */
const STRING_RING_DECAY = 16;
const STRING_RING_FREQ = 62;
/** How far forward of rest (as a draw) the ringing string may go. */
const STRING_MIN = -0.12;

/* ---------------------------- flight ---------------------------- */

/** Flight duration for the weakest and the fullest draw, s. */
const FLIGHT_TIME_WEAK = 4.9;
const FLIGHT_TIME_FULL = 3.7;
/** Distance along the aim of the flight curve's control point, m: the arrow leaves straight, then curves into the sun. */
const FLIGHT_REACH = 95;
/** The flight ends (impact) at this share of its duration. */
const IMPACT_AT = 0.95;
/** Spin of the arrow about its shaft, rad/s. */
const ARROW_SPIN = 2.2;
/** Chase-camera shake at the end of the flight: amount (m) and frequencies (rad/s). */
const SHAKE_AMOUNT = 0.012;
const SHAKE_FREQ_X = 47;
const SHAKE_FREQ_Y = 53;
/** Extra field of view (degrees) by the end of the flight; less with reduced motion. */
const FLIGHT_FOV_WIDEN = 22;
const FLIGHT_FOV_WIDEN_CALM = 10;
/** Chase camera, from release to impact: distance behind the arrow, height above and offset beside it (m). */
const CHASE_BACK: [number, number] = [1.0, 0.85];
const CHASE_UP: [number, number] = [0.17, 0.12];
const CHASE_SIDE: [number, number] = [0.2, 0.13];
/** How far ahead of the arrow the chase camera looks (m), and how long it takes to swing in behind (s). */
const CHASE_LOOK_AHEAD = 5;
const CHASE_SWING_TIME = 1.1;
/** Arrow head glow: emissive intensity at release, and how much it gains by impact. */
const HEAD_HEAT = 1.6;
const HEAD_HEAT_GAIN = 4;

/** Flight progress along the curve for time share u: leaves at 22% of its final speed and accelerates. */
const flightEase = (u: number) => 0.22 * u + 0.78 * u * u;
/** d(flightEase)/du: the arrow's relative speed, which stretches the trail. */
const flightSpeed = (u: number) => 0.22 + 1.56 * u;

/* ---------------------------- idle motion ---------------------------- */

/** How fast the bow follows the pointer (1/s), and how far it turns (rad per unit of pointer offset). */
const POINTER_FOLLOW = 5;
const POINTER_PITCH = 0.05;
const POINTER_YAW = 0.09;
/** The bow is held tilted back (pitch) and canted (roll), rad. */
const BOW_PITCH = 0.26;
const BOW_ROLL = -0.16;
/** While drawing, the camera leans in (m) and narrows its field of view (degrees), at full draw. */
const DRAW_LEAN = 0.18;
const DRAW_ZOOM = 3;
/** Camera and bow breathing: rate (rad/s) and amplitude (m or rad). */
const BREATHE_RATE = 0.9;
const CAMERA_BREATHE = 0.012;
const BOW_BOB = 0.008;
const BOW_SWAY_RATE = 0.7;
const BOW_SWAY = 0.012;
/** Where the arrow sits on the bow before release (beside the grip, on the string). */
const ARROW_REST_X = 0.045;
const ARROW_REST_Y = 0.012;

const FORWARD = new THREE.Vector3(0, 0, -1);
const SPIN_AXIS = new THREE.Vector3(0, 0, 1);

export interface DirectorParts {
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  bow: ReturnType<typeof makeBow>;
  arrow: ReturnType<typeof makeArrow>;
  sun: ReturnType<typeof createSun>;
  post: ReturnType<typeof createPostProcessing>;
  environment: { update(time: number, camera: THREE.Camera): void };
}

export class Director {
  phase: Phase = "greet";
  private phaseTime = 0;
  private time = 0;

  private shots: Shots = { aimPos: new THREE.Vector3(), aimLook: new THREE.Vector3(), aimFov: 50, greetLook: new THREE.Vector3() };
  private look = SUN_POS.clone();
  private camFrom = new THREE.Vector3();
  private lookFrom = new THREE.Vector3();

  /* input */
  private pointerDown = false;
  private keyDown = false;
  private startX = 0;
  private startY = 0;
  private drawTarget = 0;
  private draw = 0;
  /** pointer position in -1..1, and its smoothed value that the bow follows */
  private aimX = 0;
  private aimY = 0;
  private aimXs = 0;
  private aimYs = 0;
  /** after release the string rings back to rest */
  private snapFrom = 0;
  private snapTime = -1;
  /**
   * Seconds in the aim phase since the visitor last pressed anything. Measured on the wall
   * clock, so a slow device (where frame time is clamped) does not stretch the wait.
   */
  private idle = 0;
  private lastInputAt = performance.now();
  private demoShown = false;
  private autoFire = false;

  /* flight */
  private flightDur = 4;
  private flightCurve: THREE.QuadraticBezierCurve3 | null = null;
  private arrowPos = new THREE.Vector3();
  private arrowTan = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private settleOffset = new THREE.Vector3();

  constructor(
    private p: DirectorParts,
    private cb: IntroCallbacks,
    private reduceMotion: boolean,
  ) {}

  private setPhase(next: Phase) {
    if (next === "aim") this.lastInputAt = performance.now();
    this.phase = next;
    this.phaseTime = 0;
    this.cb.onPhase(next);
  }

  /** Re-frame for a new screen aspect ratio. */
  layout(aspect: number) {
    frameShots(aspect, this.shots);
  }

  /** Where the pan ends: a little wide of the aim pose, before settling in. */
  private settleFrom(out: THREE.Vector3) {
    const { aimPos } = this.shots;
    this.settleOffset.subVectors(aimPos, BOW_POS).multiplyScalar(SETTLE_WIDE);
    return out.copy(aimPos).add(this.settleOffset);
  }

  /* ---------------------------- input ---------------------------- */

  /** Any input restarts the idle clock and cancels a pending demonstration or automatic shot. */
  private wake() {
    this.idle = 0;
    this.lastInputAt = performance.now();
    this.demoShown = false;
    if (this.autoFire) {
      this.autoFire = false;
      this.drawTarget = 0;
    }
  }

  /** Released below MIN_DRAW: a little twang of the string and a nudge of the hint instead of silence. */
  private tooShort() {
    if (this.draw > TWANG_MIN) {
      this.snapFrom = Math.max(this.draw, TWANG_AMOUNT);
      this.snapTime = 0;
    }
    this.drawTarget = 0;
    this.cb.onNudge?.("short");
  }

  pointerDownAt(x: number, y: number) {
    if (this.phase !== "aim") return false;
    this.wake();
    this.pointerDown = true;
    this.startX = x;
    this.startY = y;
    return true;
  }

  pointerMoveTo(x: number, y: number, w: number, h: number) {
    this.aimX = (x / w) * 2 - 1;
    this.aimY = (y / h) * 2 - 1;
    if (!this.pointerDown || this.phase !== "aim") return;
    const dist = Math.hypot(x - this.startX, y - this.startY);
    this.drawTarget = clamp01(dist / (Math.min(w, h) * FULL_DRAG));
  }

  pointerUp() {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    if (this.phase !== "aim") return;
    if (this.draw >= MIN_DRAW && this.drawTarget >= MIN_DRAW) this.release();
    else this.tooShort();
  }

  /** Space/Enter held down (only called in the aim phase). */
  keyPressed() {
    if (!this.keyDown) this.wake();
    this.keyDown = true;
  }

  keyReleased() {
    if (!this.keyDown) return;
    this.keyDown = false;
    if (this.phase !== "aim") return;
    if (this.draw >= MIN_DRAW) this.release();
    else this.tooShort();
  }

  /** Let the arrow go: it leaves the bow and flies a curve from its pose into the sun. */
  private release() {
    const { camera, scene, arrow } = this.p;
    const power = clamp01(this.draw);
    this.snapFrom = this.draw;
    this.snapTime = 0;
    this.drawTarget = 0;
    this.pointerDown = false;
    this.keyDown = false;

    scene.attach(arrow.group); // keep its world pose, leave the bow
    arrow.group.getWorldPosition(this.arrowPos);
    arrow.group.getWorldQuaternion(this.tmpQ);
    const fwd = FORWARD.clone().applyQuaternion(this.tmpQ);
    this.flightCurve = new THREE.QuadraticBezierCurve3(
      this.arrowPos.clone(),
      this.arrowPos.clone().addScaledVector(fwd, FLIGHT_REACH),
      SUN_POS.clone(),
    );
    this.flightDur = lerp(FLIGHT_TIME_WEAK, FLIGHT_TIME_FULL, power);
    this.camFrom.copy(camera.position);
    this.lookFrom.copy(this.look);
    this.cb.onDraw(0);
    this.setPhase("flight");
  }

  /* ---------------------------- frame ---------------------------- */

  /**
   * Advance by dt seconds. `ready` is false until the assets have loaded (the greeting's clock
   * waits for the picture). Returns false once the intro has handed over and nothing should be drawn.
   */
  update(dt: number, ready: boolean) {
    const { camera } = this.p;
    this.time += dt;
    if (this.phase !== "greet" || ready) this.phaseTime += dt;

    let fov = this.shots.aimFov;
    let boost = 0;
    if (this.phase === "greet") fov = this.updateGreet();
    else if (this.phase === "pan") fov = this.updatePan();
    else if (this.phase === "aim") fov = this.updateAim(dt);
    else if (this.phase === "flight" && this.flightCurve) [fov, boost] = this.updateFlight(this.flightCurve);
    else if (this.phase === "impact") {
      boost = 1;
      if (this.phaseTime > IMPACT_HOLD) {
        this.cb.onDone();
        return false; // the caller disposes us
      }
    }

    this.updateBow(dt);
    this.p.sun.update(this.time, boost, camera);
    this.p.post.setBoost(boost);
    this.p.environment.update(this.time, camera);

    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(this.look);
    camera.updateMatrixWorld();
    this.updateGlare(boost);
    return true;
  }

  private updateGreet() {
    const { camera } = this.p;
    // slow push toward the sun
    camera.position.copy(GREET_POS);
    camera.position.z -= this.phaseTime * GREET_PUSH;
    this.look.copy(this.shots.greetLook);
    if (this.phaseTime >= GREET_TIME) {
      this.camFrom.copy(camera.position);
      this.lookFrom.copy(this.look);
      this.setPhase("pan");
    }
    return this.shots.aimFov + GREET_FOV_EXTRA;
  }

  private updatePan() {
    const { aimLook, aimFov } = this.shots;
    const k = easeInOutCubic(clamp01(this.phaseTime / PAN_TIME));
    this.p.camera.position.lerpVectors(this.camFrom, this.settleFrom(this.tmp), k);
    this.look.lerpVectors(this.lookFrom, aimLook, k);
    if (this.phaseTime >= PAN_TIME) this.setPhase("aim");
    return lerp(aimFov + GREET_FOV_EXTRA, aimFov, k);
  }

  /** The drawn amount for this frame: from the key, the idle demonstration or the automatic shot. */
  private updateDrawTarget(dt: number) {
    if (this.keyDown) this.drawTarget = clamp01(this.drawTarget + dt * KEY_DRAW_RATE);
    // nobody stuck: show the gesture, then shoot for them
    if (this.pointerDown || this.keyDown) this.lastInputAt = performance.now();
    this.idle = (performance.now() - this.lastInputAt) / 1000;
    const idle = this.idle;
    if (this.autoFire) {
      this.drawTarget = clamp01(this.drawTarget + dt * AUTO_DRAW_RATE);
      if (this.draw > AUTO_RELEASE_DRAW) this.release();
    } else if (idle >= AUTO_AT) {
      this.autoFire = true;
      this.cb.onNudge?.("demo");
    } else if (idle >= DEMO_AT && idle < DEMO_AT + DEMO_LEN) {
      if (!this.demoShown) {
        this.demoShown = true;
        this.cb.onNudge?.("demo");
      }
      // the string comes back a little by itself and relaxes
      this.drawTarget = DEMO_DRAW * Math.sin((Math.PI * (idle - DEMO_AT)) / DEMO_LEN);
    } else if (idle >= DEMO_AT + DEMO_LEN && idle < DEMO_AT + DEMO_LEN + DEMO_REST) {
      this.drawTarget = 0;
    }
  }

  private updateAim(dt: number) {
    const { camera } = this.p;
    const { aimPos, aimLook, aimFov } = this.shots;
    this.updateDrawTarget(dt);
    this.draw += (this.drawTarget - this.draw) * (1 - Math.exp(-dt * (this.autoFire ? AUTO_DRAW_FOLLOW : DRAW_FOLLOW)));
    // the demonstration does not fill the meter
    const demo = this.idle >= DEMO_AT && !this.autoFire && !this.pointerDown && !this.keyDown;
    if (this.phase === "aim") this.cb.onDraw(demo ? 0 : this.draw);
    const breathe = this.reduceMotion ? 0 : Math.sin(this.time * BREATHE_RATE) * CAMERA_BREATHE;
    this.settleFrom(camera.position).lerp(aimPos, easeInOutCubic(clamp01(this.phaseTime / SETTLE_TIME)));
    camera.position.y += breathe;
    // lean in a little as the string comes back
    camera.position.z += this.draw * DRAW_LEAN;
    this.look.copy(aimLook);
    return aimFov - this.draw * DRAW_ZOOM;
  }

  /** Move the arrow along its curve and chase it; returns [fov, boost]. */
  private updateFlight(curve: THREE.QuadraticBezierCurve3): [number, number] {
    const { camera, arrow } = this.p;
    const { arrowPos, arrowTan, tmp, tmpQ } = this;
    const { aimFov } = this.shots;
    const t = this.phaseTime;
    const u = clamp01(t / this.flightDur);
    const s = flightEase(u);
    curve.getPoint(s, arrowPos);
    curve.getTangent(s, arrowTan).normalize();
    arrow.group.position.copy(arrowPos);
    arrow.group.quaternion.setFromUnitVectors(FORWARD, arrowTan);
    tmpQ.setFromAxisAngle(SPIN_AXIS, this.reduceMotion ? 0 : t * ARROW_SPIN);
    arrow.group.quaternion.multiply(tmpQ);
    arrow.group.scale.setScalar(1);
    // the trail widens a little and stretches out with speed
    const speed = flightSpeed(u);
    arrow.trail.scale.set(1 + speed, 1 + speed, 1.5 + speed * 9);
    arrow.trailMat.opacity = smoothstep(0.02, 0.3, u) * 0.9;
    arrow.headMat.emissiveIntensity = HEAD_HEAT + u * HEAD_HEAT_GAIN;

    // swing in close behind the arrow, low and a little to the side, so the
    // shaft, the head and the feathers all read at true size
    const blend = smoothstep(0, CHASE_SWING_TIME, t);
    const back = lerp(CHASE_BACK[0], CHASE_BACK[1], u);
    tmp.copy(arrowPos).addScaledVector(arrowTan, -back);
    tmp.y += lerp(CHASE_UP[0], CHASE_UP[1], u);
    tmp.x += lerp(CHASE_SIDE[0], CHASE_SIDE[1], smoothstep(0, 0.8, u));
    const shake = this.reduceMotion ? 0 : u * u * SHAKE_AMOUNT;
    tmp.x += Math.sin(this.time * SHAKE_FREQ_X) * shake;
    tmp.y += Math.cos(this.time * SHAKE_FREQ_Y) * shake;
    camera.position.lerpVectors(this.camFrom, tmp, blend);
    tmp.copy(arrowPos).addScaledVector(arrowTan, CHASE_LOOK_AHEAD);
    this.look.lerpVectors(this.lookFrom, tmp, blend);
    const fov = lerp(aimFov, aimFov + (this.reduceMotion ? FLIGHT_FOV_WIDEN_CALM : FLIGHT_FOV_WIDEN), smoothstep(0.05, 0.9, u));
    const boost = smoothstep(0.35, 1, u);
    // the screen fills with light toward the end (less, and later, with reduced motion)
    const flashMax = this.reduceMotion ? 0.75 : 1;
    this.cb.onFlash(Math.pow(smoothstep(this.reduceMotion ? 0.6 : 0.72, 0.93, u), this.reduceMotion ? 2.2 : 1.4) * flashMax);
    if (u >= IMPACT_AT) {
      this.cb.onFlash(flashMax);
      this.setPhase("impact");
    }
    return [fov, boost];
  }

  /** The string (following the draw, or ringing after release) and the bow's pose. */
  private updateBow(dt: number) {
    const { bow, arrow } = this.p;
    let stringDraw = this.draw;
    if (this.snapTime >= 0) {
      this.snapTime += dt;
      stringDraw = this.snapFrom * Math.exp(-this.snapTime * STRING_RING_DECAY) * Math.cos(this.snapTime * STRING_RING_FREQ);
      this.draw = 0;
    }
    bow.update(Math.max(STRING_MIN, stringDraw));

    // the bow sways with the pointer, canted like an archer holds it
    const follow = 1 - Math.exp(-dt * POINTER_FOLLOW);
    this.aimXs += (this.aimX - this.aimXs) * follow;
    this.aimYs += (this.aimY - this.aimYs) * follow;
    const settle = this.phase === "aim" ? 1 : 0.35;
    bow.group.rotation.set(
      BOW_PITCH - this.aimYs * POINTER_PITCH * settle,
      -this.aimXs * POINTER_YAW * settle,
      BOW_ROLL + Math.sin(this.time * BOW_SWAY_RATE) * BOW_SWAY,
    );
    bow.group.position.y = BOW_POS.y + Math.sin(this.time * BREATHE_RATE) * BOW_BOB;
    if (arrow.group.parent === bow.group) {
      arrow.group.position.set(ARROW_REST_X, ARROW_REST_Y, bow.nock.z);
    }
  }

  /** Veiling glare around the sun, growing as the arrow closes in. */
  private updateGlare(boost: number) {
    const { camera, post } = this.p;
    const { tmp } = this;
    const grade = post.grade;
    tmp.copy(SUN_POS).project(camera);
    const onScreen = tmp.z < 1 && Math.abs(tmp.x) < 2.5 && Math.abs(tmp.y) < 2.5;
    (grade.uniforms.uSunUv.value as THREE.Vector2).set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5);
    grade.uniforms.uGlare.value = onScreen ? 0.05 + 0.75 * smoothstep(0.1, 0.85, boost) : 0;
    // the disc's radius on screen, so the glare never draws a ring across it
    const dist = camera.position.distanceTo(SUN_POS);
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    grade.uniforms.uSunR.value = (SUN_RADIUS * sunSwell(boost)) / Math.max(dist, 1) / halfH / 2;
    grade.uniforms.uTime.value = this.time;
  }
}
