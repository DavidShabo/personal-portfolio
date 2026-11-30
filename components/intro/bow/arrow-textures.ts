import * as THREE from "three";
import { rng, smoothstep } from "../math";
import { canvas, canvasTexture, type Imgs } from "./common";

/** Canvas-painted maps for the arrow: shaft, bronze head, feathers and the light trail behind it. */

/** Length of the arrow from the nock to the point. */
export const ARROW_LEN = 1.2;

/* ------------------------------------------------------------------ */
/* Shaft                                                               */
/* ------------------------------------------------------------------ */

/** Shaft canvas size: x along the arrow (nock end at x = 0), y around it. */
export const SHAFT_TW = 1024;
export const SHAFT_TH = 64;

/** Canvas column of a distance d (m) from the nock. */
const shaftRow = (d: number) => (d / ARROW_LEN) * SHAFT_TW;

/** Base layers, x along the shaft (the grain): reed scan up to the foreshaft, wood scan after it. */
function paintShaftScans(g: CanvasRenderingContext2D, ng: CanvasRenderingContext2D, img: Imgs | null) {
  const W = SHAFT_TH;
  const H = SHAFT_TW;
  const reedEnd = shaftRow(0.945);
  g.fillStyle = "#c6a061";
  g.fillRect(0, 0, reedEnd, W);
  g.fillStyle = "#8a4a2a";
  g.fillRect(reedEnd, 0, H - reedEnd, W);
  ng.fillStyle = "rgb(128,128,255)";
  ng.fillRect(0, 0, H, W);
  if (img?.bamboo) {
    g.drawImage(img.bamboo, 0, 400, 1024, 90, 0, 0, reedEnd, W);
    g.globalCompositeOperation = "multiply";
    g.fillStyle = "#f2d9a6"; // dried reed, a little more straw than bamboo
    g.fillRect(0, 0, reedEnd, W);
    g.globalCompositeOperation = "source-over";
  }
  if (img?.bambooNor) ng.drawImage(img.bambooNor, 0, 400, 1024, 90, 0, 0, reedEnd, W);
  if (img?.walnut) {
    g.drawImage(img.walnut, 0, 200, 300, 120, reedEnd, 0, H - reedEnd, W);
    g.globalCompositeOperation = "multiply";
    g.fillStyle = "#e09a70"; // reddish foreshaft wood
    g.fillRect(reedEnd, 0, H - reedEnd, W);
    g.globalCompositeOperation = "source-over";
  }
  if (img?.walnutNor) ng.drawImage(img.walnutNor, 0, 200, 300, 120, reedEnd, 0, H - reedEnd, W);
}

/** Nodes, cresting, bindings and grime, drawn with x around the shaft and y along it. */
function paintShaftDetail(g: CanvasRenderingContext2D, ng: CanvasRenderingContext2D) {
  const W = SHAFT_TH;
  const r = rng(555);
  const row = shaftRow;
  g.setTransform(0, 1, 1, 0, 0, 0);
  ng.setTransform(0, 1, 1, 0, 0, 0);
  const rows = (a: number, b: number, fill: string, alpha = 1) => {
    g.globalAlpha = alpha;
    g.fillStyle = fill;
    g.fillRect(0, row(a), W, row(b) - row(a));
    g.globalAlpha = 1;
  };
  // reed nodes: a darker swollen ring
  for (const d of [0.43, 0.8]) {
    rows(d - 0.008, d + 0.008, "#6e5028", 0.45);
    rows(d - 0.0022, d + 0.0022, "#3e2c16", 0.8);
    const gr = ng.createLinearGradient(0, row(d - 0.008), 0, row(d + 0.008));
    gr.addColorStop(0, "rgb(70,128,230)");
    gr.addColorStop(0.5, "rgb(128,128,255)");
    gr.addColorStop(1, "rgb(186,128,230)");
    ng.fillStyle = gr;
    ng.fillRect(0, row(d - 0.008), W, row(d + 0.008) - row(d - 0.008));
  }
  // cresting: painted rings in front of the feathers, slightly uneven
  const wob = () => (r() - 0.5) * 0.002;
  rows(0.268 + wob(), 0.292 + wob(), "#1b1411", 0.92);
  rows(0.297, 0.303 + wob(), "#7a2a1e", 0.9);
  rows(0.308 + wob(), 0.313, "#b88a3a", 0.9);
  rows(0.318, 0.322 + wob(), "#1b1411", 0.92);
  rows(0.345 + wob(), 0.349, "#7a2a1e", 0.9);
  // thread bindings: turns carried by the normal map
  const thread = (a: number, b: number, base: string) => {
    rows(a, b, base);
    for (let y = row(a); y < row(b); y += 1.7) {
      const gr = ng.createLinearGradient(0, y, 0, y + 1.7);
      gr.addColorStop(0, "rgb(50,128,180)");
      gr.addColorStop(0.5, "rgb(128,128,255)");
      gr.addColorStop(1, "rgb(206,128,180)");
      ng.fillStyle = gr;
      ng.fillRect(0, y, W, 1.7);
      g.fillStyle = "rgba(20,8,6,0.45)";
      g.fillRect(0, y, W, 0.5);
    }
  };
  thread(0.02, 0.046, "#6e2219");
  thread(0.226, 0.262, "#6e2219");
  thread(0.93, 0.956, "#b9a37a");
  thread(1.16, 1.2, "#b9a37a");
  // dark glue over the forward ends of the bindings
  rows(0.255, 0.262, "#140d0a", 0.9);
  rows(0.95, 0.956, "#140d0a", 0.9);
  // handling grime near the nock
  const grime = g.createLinearGradient(0, 0, 0, row(0.12));
  grime.addColorStop(0, "rgba(40,26,16,0.35)");
  grime.addColorStop(1, "rgba(40,26,16,0)");
  g.fillStyle = grime;
  g.fillRect(0, 0, W, row(0.12));
  g.setTransform(1, 0, 0, 1, 0, 0);
  ng.setTransform(1, 0, 0, 1, 0, 0);
}

/** Reed shaft, painted rings, thread bindings and a wooden foreshaft; `img` is null before the scans load. */
export function paintShaft(c: HTMLCanvasElement, n: HTMLCanvasElement, img: Imgs | null) {
  const g = c.getContext("2d")!;
  const ng = n.getContext("2d")!;
  for (const ctx of [g, ng]) ctx.setTransform(1, 0, 0, 1, 0, 0);
  paintShaftScans(g, ng, img);
  paintShaftDetail(g, ng);
}

/* ------------------------------------------------------------------ */
/* Head                                                                */
/* ------------------------------------------------------------------ */

/** Bronze colour and roughness: dark specks and dull patches, fine polishing scratches. */
export function paintBronze() {
  const { c, g } = canvas(256, 256);
  const { c: rc, g: rg } = canvas(256, 256);
  const r = rng(99);
  g.fillStyle = "#8c653a";
  g.fillRect(0, 0, 256, 256);
  rg.fillStyle = "rgb(255,52,255)";
  rg.fillRect(0, 0, 256, 256);
  // many tiny specks, a few soft dull patches
  for (let i = 0; i < 1400; i++) {
    const x = r() * 256;
    const y = r() * 256;
    const big = r() < 0.03;
    const rad = big ? 6 + r() * 10 : 0.4 + r() * 1.2;
    const k = r();
    g.fillStyle = big
      ? "rgba(60,40,22,0.08)"
      : k < 0.6
        ? "rgba(52,34,18,0.14)"
        : k < 0.9
          ? "rgba(225,190,130,0.1)"
          : "rgba(52,90,74,0.14)";
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
    rg.fillStyle = big ? "rgba(255,150,255,0.25)" : k < 0.6 ? "rgba(255,170,255,0.5)" : "rgba(255,40,255,0.4)";
    rg.beginPath();
    rg.arc(x, y, rad, 0, Math.PI * 2);
    rg.fill();
  }
  // fine polishing scratches along the blade
  for (let i = 0; i < 200; i++) {
    const y = r() * 256;
    rg.fillStyle = "rgba(255,40,255,0.4)";
    rg.fillRect(r() * 256, y, 10 + r() * 50, 0.6);
  }
  const map = canvasTexture(c, true);
  const rough = canvasTexture(rc, false);
  for (const t of [map, rough]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return { map, rough };
}

/* ------------------------------------------------------------------ */
/* Feathers                                                            */
/* ------------------------------------------------------------------ */

/** Feather atlas size, and the height of each of its two rows (one feather colour per row). */
export const FEATHER_TW = 512;
export const FEATHER_TH = 128;
const FEATHER_ROW = 64;

/** Height of the shield-cut vane outline at t (0 rear .. 1 front), as a share of the row. */
function vaneHeight(t: number) {
  if (t < 0.04) return 0.88 + 0.06 * Math.sin((t / 0.04) * Math.PI * 0.5);
  if (t < 0.42) return 0.94 + 0.04 * Math.sin(((t - 0.04) / 0.38) * Math.PI);
  if (t < 0.62) {
    const k = (t - 0.42) / 0.2;
    return 0.94 - 0.42 * (1 - Math.cos(k * Math.PI * 0.5)) - 0.06 * Math.sin(k * Math.PI);
  }
  const k = (t - 0.62) / 0.38;
  return 0.52 * (1 - k) ** 1.4 + 0.05;
}

/**
 * Feather atlas: the top row is the two red feathers, the bottom row the off-white one.
 * x runs from the rear of the feather (at the nock end) to its front; y from the tip of the
 * vane down to the quill.
 */
export function paintFeathers() {
  const W = FEATHER_TW;
  const { c, g } = canvas(W, FEATHER_TH);
  const r = rng(4242);
  const variants = [
    { y0: 0, base: "#6c1d17", tip: "#9a3a28", dark: "#2e0c09", rach: "#e0d2b4" },
    { y0: FEATHER_ROW, base: "#e9d8b4", tip: "#f4ead2", dark: "#7d6446", rach: "#fbf3e0" },
  ];
  for (const v of variants) {
    const vane = (t: number) => v.y0 + 61 - vaneHeight(t) * 58;
    // the vane, with a ragged edge
    g.fillStyle = v.base;
    g.beginPath();
    g.moveTo(0, v.y0 + 62);
    for (let i = 0; i <= 96; i++) {
      const t = i / 96;
      g.lineTo(t * W, vane(t) + (r() < 0.15 ? r() * 3 : 0));
    }
    g.lineTo(W, v.y0 + 62);
    g.closePath();
    g.fill();
    // tone: lighter toward the edge, darker at the root
    const grad = g.createLinearGradient(0, v.y0, 0, v.y0 + 64);
    grad.addColorStop(0, v.tip);
    grad.addColorStop(0.7, "rgba(0,0,0,0)");
    grad.addColorStop(1, v.dark);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = grad;
    g.fillRect(0, v.y0, W, 64);
    // barbs raking back toward the nock end; some clump together into a darker line
    for (let x = -60; x < W; x += 1.4 + r() * 1.6) {
      const clump = r() < 0.12;
      g.strokeStyle = clump ? "rgba(0,0,0,0.38)" : r() < 0.5 ? "rgba(0,0,0,0.16)" : "rgba(255,240,220,0.14)";
      g.lineWidth = clump ? 1.2 : 0.8;
      const bend = (r() - 0.5) * 6;
      g.beginPath();
      g.moveTo(x + 52, v.y0 + 62);
      g.quadraticCurveTo(x + 22 + bend, v.y0 + 38, x + bend * 0.5, v.y0 + 2);
      g.stroke();
    }
    // a few faint bars on the light feather
    if (v.y0 === FEATHER_ROW) {
      for (let k = 0; k < 4; k++) {
        const x = 70 + k * 92 + r() * 20;
        g.strokeStyle = "rgba(120,96,70,0.35)";
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(x + 50, v.y0 + 62);
        g.quadraticCurveTo(x + 22, v.y0 + 38, x, v.y0 + 2);
        g.stroke();
      }
    }
    g.globalCompositeOperation = "source-over";
    // the quill along the root
    g.fillStyle = v.rach;
    g.fillRect(0, v.y0 + 58.5, W, 3.5);
    // splits: gaps cut into the vane
    g.globalCompositeOperation = "destination-out";
    for (let k = 0; k < 5; k++) {
      const x = 40 + r() * (W - 120);
      const depth = 0.3 + r() * 0.45;
      g.lineWidth = 1.4 + r() * 1.6;
      g.beginPath();
      g.moveTo(x, v.y0);
      g.quadraticCurveTo(x + 22 * depth, v.y0 + 38 * depth, x + 50 * depth, v.y0 + 62 * depth);
      g.stroke();
    }
    g.globalCompositeOperation = "source-over";
  }
  return canvasTexture(c, true);
}

/* ------------------------------------------------------------------ */
/* Trail                                                               */
/* ------------------------------------------------------------------ */

/**
 * Atlas for the light streak behind the arrow. Left half: the soft core, narrow at the arrow,
 * swelling a little, then thinning to nothing. Right half: two broken, wavering wisps.
 * Row 0 is the arrow end.
 */
export function makeTrailTexture() {
  const W = 64;
  const H = 256;
  const { c, g } = canvas(W, H);
  const r = rng(77);
  // core: a thin hot filament inside a soft halo
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const fade = Math.pow(1 - t, 1.8) * smoothstep(0, 0.05, t);
    const halo = 13 * (0.45 + 0.55 * smoothstep(0, 0.15, t)) * (1 - 0.6 * t);
    const grad = g.createLinearGradient(16 - halo, 0, 16 + halo, 0);
    grad.addColorStop(0, "rgba(255,180,100,0)");
    grad.addColorStop(0.3, `rgba(255,196,128,${0.1 * fade})`);
    grad.addColorStop(0.44, `rgba(255,222,170,${0.3 * fade})`);
    grad.addColorStop(0.5, `rgba(255,246,222,${0.4 * fade})`);
    grad.addColorStop(0.56, `rgba(255,222,170,${0.3 * fade})`);
    grad.addColorStop(0.7, `rgba(255,196,128,${0.1 * fade})`);
    grad.addColorStop(1, "rgba(255,180,100,0)");
    g.fillStyle = grad;
    g.fillRect(0, y, 32, 1);
  }
  // wisps: thin threads that waver, break and fade
  for (let k = 0; k < 2; k++) {
    const x0 = 32 + k * 16 + 8;
    let x = x0;
    let on = true;
    for (let y = 0; y < H; y++) {
      const t = y / H;
      if (r() < 0.04) on = !on;
      x += (r() - 0.5) * 0.9 + (x0 - x) * 0.05;
      if (!on) continue;
      const a = 0.3 * Math.pow(1 - t, 1.2) * smoothstep(0, 0.1, t);
      const grad = g.createLinearGradient(x - 3, 0, x + 3, 0);
      grad.addColorStop(0, "rgba(255,200,130,0)");
      grad.addColorStop(0.5, `rgba(255,232,190,${a})`);
      grad.addColorStop(1, "rgba(255,200,130,0)");
      g.fillStyle = grad;
      g.fillRect(x0 - 8, y, 16, 1);
    }
  }
  const tex = canvasTexture(c, true);
  tex.anisotropy = 1;
  return tex;
}
