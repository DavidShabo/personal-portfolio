import * as THREE from "three";
import { makeArrow, makeBow, makeGold } from "./bow";
import { Director, type IntroCallbacks, type Phase } from "./director";
import { createEnvironment } from "./environment";
import { createPostProcessing } from "./post";
import { createSun } from "./sun";
import { BOW_POS } from "./world";

/**
 * The intro scene: a temple terrace above a sea of clouds at dawn. This module builds the
 * renderer and the scene, waits for the assets, runs the frame loop and tears everything down;
 * what happens in each frame is in director.ts.
 */

export type { IntroCallbacks, Phase };

export interface IntroHandle {
  dispose(): void;
}

/** Frame time is clamped to this (s), so a stalled frame does not jump the animation. */
const MAX_DT = 0.05;
/** Show the scene anyway if the assets have not all arrived after this long (ms). */
const LOAD_TIMEOUT_MS = 10000;
/** If nothing was queued for loading by this much animation time (s), do not wait for anything. */
const NOTHING_QUEUED_AFTER = 0.25;
/** Fade in from black over this much wall-clock time (ms), however slowly frames arrive. */
const FADE_MS = 1000;

/** Undo steps run in reverse, on dispose or when construction fails halfway. */
function createTeardown() {
  const undo: (() => void)[] = [];
  const run = () => {
    while (undo.length) {
      try {
        undo.pop()!();
      } catch {
        /* keep tearing down */
      }
    }
  };
  return {
    push: (step: () => void) => undo.push(step),
    run,
    /** Build something; if it throws, undo everything built so far and rethrow. */
    guard: <T,>(build: () => T): T => {
      try {
        return build();
      } catch (err) {
        run();
        throw err;
      }
    },
  };
}

/**
 * Track every texture, model and HDRI the scene requests through one private LoadingManager,
 * so the intro can stay on black until they have all arrived.
 */
function trackLoading() {
  let started = false;
  let loaded = false;
  const manager = new THREE.LoadingManager(() => (loaded = true));
  manager.onStart = () => (started = true);
  const timeout = window.setTimeout(() => (loaded = true), LOAD_TIMEOUT_MS);
  return {
    manager,
    /** true once everything queued has loaded (or failed), or after the timeout */
    isLoaded(elapsed: number) {
      if (!loaded && !started && elapsed > NOTHING_QUEUED_AFTER) loaded = true;
      return loaded;
    },
    dispose: () => window.clearTimeout(timeout),
  };
}

function createRenderer(canvas: HTMLCanvasElement, coarse: boolean) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !coarse,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
  // tone mapping and exposure are applied by the grade pass (post.ts), not the renderer
  // soft shadows from the one sun light on desktop; phones use shadows painted into the floor
  renderer.shadowMap.enabled = !coarse;
  renderer.shadowMap.type = THREE.PCFShadowMap; // filtered (soft) in current three
  return renderer;
}

/** Free every geometry, material and `material.map` in the scene, and the environment map. */
function disposeScene(scene: THREE.Scene) {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    mesh.geometry?.dispose?.();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      (m as THREE.MeshBasicMaterial).map?.dispose?.();
      m.dispose?.();
    }
  });
  scene.environment?.dispose();
}

/** Build the scene: environment, sun, bow with the arrow on the string, and post-processing. */
function buildScene(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  manager: THREE.LoadingManager,
  coarse: boolean,
  teardown: ReturnType<typeof createTeardown>,
) {
  const { guard } = teardown;
  const environment = guard(() => createEnvironment(renderer, scene, manager));
  const sun = guard(() => createSun());
  scene.add(sun.group);
  const gold = guard(() => makeGold());
  const bow = guard(() => makeBow(gold, manager));
  bow.group.position.copy(BOW_POS);
  bow.group.rotation.order = "YXZ";
  scene.add(bow.group);
  const arrow = guard(() => makeArrow(gold, manager));
  bow.group.add(arrow.group);
  const post = guard(() => createPostProcessing(renderer, scene, camera, coarse));
  teardown.push(() => post.composer.dispose());
  return { camera, scene, environment, sun, bow, arrow, post };
}

/**
 * One frame's work: advance the clock, fade in once loaded, update the director and render.
 * The fade runs on wall-clock time so it takes the same second however slowly frames arrive.
 */
function createStepper(
  loading: ReturnType<typeof trackLoading>,
  director: Director,
  post: ReturnType<typeof createPostProcessing>,
) {
  const timer = new THREE.Timer();
  timer.connect(document);
  let elapsed = 0;
  let loadedAt = -1;
  return {
    timer,
    loaded: () => loading.isLoaded(elapsed),
    step(timestamp: number) {
      timer.update(timestamp);
      const dt = Math.min(timer.getDelta(), MAX_DT);
      elapsed += dt;
      const loaded = loading.isLoaded(elapsed);
      let fade = 0;
      if (loaded) {
        if (loadedAt < 0) loadedAt = performance.now();
        fade = Math.min(1, (performance.now() - loadedAt) / FADE_MS);
      }
      post.grade.uniforms.uFade.value = fade * fade * (3 - 2 * fade);
      // the greeting's clock only starts once the picture is up
      if (director.update(dt, loaded)) post.composer.render();
    },
  };
}

export function createIntro(canvas: HTMLCanvasElement, cb: IntroCallbacks): IntroHandle {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const teardown = createTeardown();
  const renderer = createRenderer(canvas, coarse);
  teardown.push(() => {
    renderer.dispose();
    renderer.forceContextLoss();
  });
  const loading = trackLoading();
  teardown.push(loading.dispose);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 2500);
  teardown.push(() => disposeScene(scene));
  const parts = buildScene(renderer, scene, camera, loading.manager, coarse, teardown);
  const director = new Director(parts, cb, reduceMotion);
  let disposed = false;

  function layout() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    parts.post.composer.setSize(w, h);
    camera.aspect = w / h;
    director.layout(w / h);
    camera.updateProjectionMatrix();
  }
  const removeInput = bindInput(canvas, director);
  window.addEventListener("resize", layout);
  teardown.push(() => {
    removeInput();
    window.removeEventListener("resize", layout);
  });
  teardown.guard(() => layout());

  const stepper = createStepper(loading, director, parts.post);
  // on an error or a lost GPU context (which cannot be drawn into again), go straight to the portfolio
  const bail = () => {
    renderer.setAnimationLoop(null);
    cb.onDone();
  };
  function frame(timestamp: number) {
    if (disposed) return;
    try {
      stepper.step(timestamp);
    } catch (err) {
      if (process.env.NODE_ENV !== "production") console.error(err);
      bail();
    }
  }
  function onContextLost(e: Event) {
    e.preventDefault();
    if (!disposed) bail();
  }
  canvas.addEventListener("webglcontextlost", onContextLost);
  teardown.push(() => canvas.removeEventListener("webglcontextlost", onContextLost));

  renderer.setAnimationLoop(frame);
  cb.onPhase("greet");

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      stepper.timer.dispose();
      teardown.run();
    },
  };
}

/** Pointer drag and Space/Enter draw the bow; returns a function that removes the listeners. */
function bindInput(canvas: HTMLCanvasElement, director: Director) {
  const isDrawKey = (e: KeyboardEvent) => e.code === "Space" || e.code === "Enter";
  function onPointerDown(e: PointerEvent) {
    if (director.pointerDownAt(e.clientX, e.clientY)) canvas.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: PointerEvent) {
    director.pointerMoveTo(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
  }
  function onPointerUp() {
    director.pointerUp();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (!isDrawKey(e) || director.phase !== "aim") return;
    // leave Space/Enter to focused buttons and links (Skip intro)
    if ((e.target as HTMLElement | null)?.closest?.("button, a")) return;
    e.preventDefault();
    director.keyPressed();
  }
  function onKeyUp(e: KeyboardEvent) {
    if (isDrawKey(e)) director.keyReleased();
  }
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  return () => {
    canvas.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
  };
}
