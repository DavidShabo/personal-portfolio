import { lerp, rng, type Rng } from "../math";
import { canvas, type Imgs } from "./common";
import { GRIP_HALF_UP, LOWER, UPPER, type LimbSpec } from "./limb-solver";

/**
 * The bow's colour, normal and ARM (ambient occlusion, roughness, metalness) maps, painted on
 * three canvases. Scanned wood, veneer and leather form the base; bands of paint, cord wraps,
 * gilding, wear and scratches are drawn over them.
 *
 * Canvas x runs along the bow (the grain), canvas y around the section. Around the section:
 * 0 the outer side (+X), 64 the belly (archer side), 128 the inner side, 192 the back.
 */

export const TEX_W = 256; // around the section
export const TEX_H = 1024; // along the bow
const L_TOT = UPPER.L + LOWER.L;

/**
 * Texture v along the bow, from the lower tip (0) to the upper tip (1). Not linear: the grip and
 * the knees, where the ornament is, get more of the texture than the plain run of the limbs.
 */
const V_MAP = (() => {
  const M = 1024;
  const cum = new Float64Array(M + 1);
  for (let i = 1; i <= M; i++) {
    const s = ((i - 0.5) / M) * L_TOT - LOWER.L;
    const L = s > 0 ? UPPER.L : LOWER.L;
    const a = Math.abs(s);
    cum[i] =
      cum[i - 1] + 1 + 3.2 * Math.exp(-((a / 0.26) ** 2)) + 1.3 * Math.exp(-(((a - 0.84 * L) / 0.09) ** 2));
  }
  for (let i = 0; i <= M; i++) cum[i] /= cum[M];
  return cum;
})();

/** Texture v of the point `s` along a limb. */
export function vOf(sp: LimbSpec, s: number) {
  const sigma = sp.sign > 0 ? LOWER.L + s : LOWER.L - s;
  const f = Math.min(1, Math.max(0, sigma / L_TOT)) * (V_MAP.length - 1);
  const i = Math.min(V_MAP.length - 2, Math.floor(f));
  return lerp(V_MAP[i], V_MAP[i + 1], f - i);
}
/** Canvas row of the point `s` along a limb. */
function rowOf(sp: LimbSpec, s: number) {
  return vOf(sp, s) * TEX_H;
}
/** First canvas row and row count covering s0..s1 along a limb. */
function rowsOf(sp: LimbSpec, s0: number, s1: number): [number, number] {
  const a = rowOf(sp, s0);
  const b = rowOf(sp, s1);
  return [Math.min(a, b), Math.abs(b - a)];
}

export interface BowCanvases {
  c: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  n: HTMLCanvasElement;
  ng: CanvasRenderingContext2D;
  a: HTMLCanvasElement;
  ag: CanvasRenderingContext2D;
}

export function makeBowCanvases(): BowCanvases {
  const { c, g } = canvas(TEX_H, TEX_W);
  const { c: n, g: ng } = canvas(TEX_H, TEX_W);
  const { c: a, g: ag } = canvas(TEX_H, TEX_W);
  return { c, g, n, ng, a, ag };
}

/* ------------------------------------------------------------------ */
/* Painting context                                                    */
/* ------------------------------------------------------------------ */

const W = TEX_W;
const H = TEX_H;

/** Colour, normal and ARM contexts plus the seeded random stream every step draws from, in order. */
interface Painter {
  g: CanvasRenderingContext2D;
  ng: CanvasRenderingContext2D;
  ag: CanvasRenderingContext2D;
  r: Rng;
}

const rgb = (rr: number, gg: number, bb: number) => `rgb(${rr},${gg},${bb})`;
/** Transposed transform: drawing x is "around", y is "along" the bow. */
const along = (ctx: CanvasRenderingContext2D) => ctx.setTransform(0, 1, 1, 0, 0, 0);
const identity = (ctx: CanvasRenderingContext2D) => ctx.setTransform(1, 0, 0, 1, 0, 0);

/** Draw a scanned image as a horizontal strip (grain along x), tiled along the bow. */
function strip(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource | undefined,
  y: number,
  h: number,
  srcY: number,
  srcH: number,
  tile = 512,
) {
  if (!img) return;
  for (let x = 0; x < TEX_H; x += tile) ctx.drawImage(img, 0, srcY, 1024, srcH, x, y, tile, h);
}

/** In the transposed frame: fill rows y..y+h with colour, optionally roughness/metal and a flattened normal. */
function fillRows(p: Painter, y: number, h: number, fill: string, rough?: number, metal = 0, flatten = 0) {
  p.g.fillStyle = fill;
  p.g.fillRect(0, y, W, h);
  if (rough !== undefined) {
    p.ag.fillStyle = rgb(255, rough, metal);
    p.ag.fillRect(0, y, W, h);
  }
  if (flatten > 0) {
    p.ng.fillStyle = `rgba(128,128,255,${flatten})`;
    p.ng.fillRect(0, y, W, h);
  }
}

/* ------------------------------------------------------------------ */
/* Base layers (identity transform: canvas y is "around")             */
/* ------------------------------------------------------------------ */

/** Normals: the walnut's fine grain everywhere; ARM: walnut AO/roughness everywhere. */
function paintScanBase(p: Painter, img: Imgs | null) {
  const { ng, ag } = p;
  ng.fillStyle = rgb(128, 128, 255);
  ng.fillRect(0, 0, H, W);
  strip(ng, img?.walnutNor, 0, W, 300, 256);
  ag.fillStyle = rgb(255, 150, 0);
  ag.fillRect(0, 0, H, W);
  strip(ag, img?.walnutArm, 0, W, 300, 256);
  ag.fillStyle = "rgba(255,150,0,0.55)"; // keep the scan's variation, set the overall level
  ag.fillRect(0, 0, H, W);
}

/** Fill a band of "around" rows with a flat colour, or a scan multiplied by a tint. */
function tinted(p: Painter, y: number, h: number, fallback: string, src: CanvasImageSource | undefined, srcY: number, mul: string) {
  const { g } = p;
  g.fillStyle = fallback;
  g.fillRect(0, y, H, h);
  if (!src) return;
  strip(g, src, y, h, srcY, h * 1.6);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = mul;
  g.fillRect(0, y, H, h);
  g.globalCompositeOperation = "source-over";
}

/** Call `fn` for a band of "around" rows y0..y1, split in two where it wraps past the seam. */
function wrapY(y0: number, y1: number, fn: (y: number, h: number) => void) {
  if (y0 < 0) {
    fn(y0 + W, -y0);
    fn(0, y1);
  } else if (y1 > W) {
    fn(y0, W - y0);
    fn(0, y1 - W);
  } else fn(y0, y1 - y0);
}

/**
 * The four faces: a dark amber belly, a madder-brown back, and on each side a stack of
 * light and dark layers (the look of a laminated bow) separated by thin dark lines.
 */
function paintFaces(p: Painter, img: Imgs | null) {
  tinted(p, 24, 80, "#4a301c", img?.flamed, 100, "#b07e4a"); // belly
  tinted(p, 152, 80, "#3a1810", img?.walnut, 520, "#6e2c1c"); // back
  const side = (center: number, bellySide: 1 | -1) => {
    const band = (from: number, to: number, fill: string, src: CanvasImageSource | undefined, srcY: number, mul: string) => {
      const a = center + from * bellySide;
      const b = center + to * bellySide;
      wrapY(Math.min(a, b), Math.max(a, b), (y, h) => tinted(p, y, h, fill, src, srcY + y, mul));
    };
    band(8, 25, "#5a3c22", img?.flamed, 300, "#d39a5c");
    band(-6, 6, "#7a5232", img?.walnut, 200, "#e0b888");
    band(-25, -8, "#c3a46e", img?.walnut, 700, "#f4dca8");
    for (const [a0, a1] of [
      [6, 8],
      [-8, -6],
    ]) {
      const a = center + a0 * bellySide;
      const b = center + a1 * bellySide;
      wrapY(Math.min(a, b), Math.max(a, b), (y, h) => {
        p.g.fillStyle = "rgba(18,11,7,0.85)";
        p.g.fillRect(0, y, H, h);
      });
    }
  };
  side(0, 1);
  side(128, -1);
  // roughness by face: a glossy belly, a satin back, rougher sides
  p.ag.fillStyle = "rgba(255,70,0,0.7)";
  p.ag.fillRect(0, 24, H, 80);
  p.ag.fillStyle = "rgba(255,80,0,0.7)";
  p.ag.fillRect(0, 152, H, 80);
}

/* ------------------------------------------------------------------ */
/* Ears, cord wraps, grip (transposed: x around, y along)              */
/* ------------------------------------------------------------------ */

/** The ears: black lacquer over wood, the grain still faintly showing, with a thin blue line. */
function paintEars(p: Painter) {
  const { g, r } = p;
  for (const sp of [UPPER, LOWER]) {
    const [y, h] = rowsOf(sp, sp.L * 0.84, sp.L);
    g.globalAlpha = 0.86;
    fillRows(p, y, h, "#1d1410", 70, 0, 0.4);
    g.globalAlpha = 1;
    for (let i = 0; i < 60; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(90,66,48,0.18)" : "rgba(8,6,5,0.25)";
      g.fillRect(r() * W, y + r() * h, 1 + r() * 2, 6 + r() * 30);
    }
    const [ly, lh] = rowsOf(sp, sp.L * 0.89, sp.L * 0.894);
    fillRows(p, ly, Math.max(1.5, lh), "#2b3f6a", 170, 0, 0.5);
  }
}

/** Cord wrap over rows y..y+h: individual turns, carried mostly by the normal and AO maps. */
function paintCordWrap(p: Painter, y: number, h: number, base: string, pitch: number) {
  const { g, ng, ag, r } = p;
  g.save();
  ng.save();
  ag.save();
  for (const ctx of [g, ng, ag]) {
    ctx.beginPath();
    ctx.rect(0, y, W, h);
    ctx.clip();
  }
  g.fillStyle = base;
  g.fillRect(0, y, W, h);
  ag.fillStyle = rgb(255, 215, 0);
  ag.fillRect(0, y, W, h);
  for (let yy = y - pitch; yy < y + h + pitch; yy += pitch * (0.92 + r() * 0.16)) {
    const gr = ng.createLinearGradient(0, yy, 0, yy + pitch);
    gr.addColorStop(0, rgb(36, 128, 170));
    gr.addColorStop(0.5, rgb(128, 128, 255));
    gr.addColorStop(1, rgb(220, 128, 170));
    ng.fillStyle = gr;
    ng.fillRect(0, yy, W, pitch);
    // fibres and the shadowed gap between turns
    const k = 0.85 + r() * 0.3;
    g.fillStyle = `rgba(${Math.round(255 * k)},${Math.round(236 * k)},${Math.round(200 * k)},0.12)`;
    g.fillRect(0, yy + pitch * 0.25, W, pitch * 0.4);
    g.fillStyle = "rgba(40,26,14,0.55)";
    g.fillRect(0, yy - 0.35, W, 0.7);
    ag.fillStyle = rgb(110, 230, 0);
    ag.fillRect(0, yy - 0.4, W, 0.8);
  }
  for (let i = 0; i < 160; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(60,40,22,0.18)" : "rgba(255,240,210,0.12)";
    g.fillRect(r() * W, y + r() * h, 2 + r() * 10, 0.6);
  }
  g.restore();
  ng.restore();
  ag.restore();
}

/** Grip: leather, darkened where the hand sits, bound at both ends with cord; cord on the knees. */
function paintGripAndKnees(p: Painter, img: Imgs | null) {
  const { g, ng, ag } = p;
  const [y, h] = rowsOf(UPPER, 0, 0.062);
  const [y0] = rowsOf(LOWER, 0, 0.1);
  const y1 = y + h;
  identity(g);
  identity(ng);
  if (img?.leather) {
    g.drawImage(img.leather, 0, 0, 1024, 256 * 1.8, y0, 0, y1 - y0, W);
    g.globalCompositeOperation = "multiply";
    g.fillStyle = "#b08a70";
    g.fillRect(y0, 0, y1 - y0, W);
    g.globalCompositeOperation = "source-over";
  } else {
    g.fillStyle = "#3a2216";
    g.fillRect(y0, 0, y1 - y0, W);
  }
  if (img?.leatherNor) ng.drawImage(img.leatherNor, 0, 0, 1024, 256 * 1.8, y0, 0, y1 - y0, W);
  along(g);
  along(ng);
  ag.fillStyle = rgb(255, 120, 0);
  ag.fillRect(0, y0, W, y1 - y0);
  const mid = rowOf(UPPER, 0);
  const grime = g.createLinearGradient(0, y0, 0, y1);
  grime.addColorStop(0, "rgba(20,12,8,0.1)");
  grime.addColorStop((mid - y0) / (y1 - y0), "rgba(20,12,8,0.35)");
  grime.addColorStop(1, "rgba(20,12,8,0.1)");
  g.fillStyle = grime;
  g.fillRect(0, y0, W, y1 - y0);
  paintCordWrap(p, y0, (y1 - y0) * 0.16, "#b9a27a", 3.4);
  paintCordWrap(p, y1 - (y1 - y0) * 0.14, (y1 - y0) * 0.14, "#b9a27a", 3.4);
  for (const sp of [UPPER, LOWER]) {
    const [ky, kh] = rowsOf(sp, sp.L * 0.795, sp.L * 0.875);
    paintCordWrap(p, ky, kh, "#c7b08a", 2.8);
  }
  // the riser panel above the grip: clay-red paint over the wood
  const [ry, rh] = rowsOf(UPPER, 0.062, GRIP_HALF_UP);
  g.globalAlpha = 0.78;
  fillRows(p, ry, rh, "#8a3c22", 175, 0, 0.3);
  g.globalAlpha = 1;
}

/* ------------------------------------------------------------------ */
/* Painted ornament                                                    */
/* ------------------------------------------------------------------ */

const P_CLAY = "#a24b2a";
const P_BONE = "#d9ccb0";
const P_LAPIS = "#26406e";
const P_BLACK = "#1a1310";

/** Matte paint over rows y..y+h. */
function paint(p: Painter, y: number, h: number, fill: string) {
  p.g.globalAlpha = 0.9;
  fillRows(p, y, h, fill, 185, 0, 0.35);
  p.g.globalAlpha = 1;
}
function borders(p: Painter, y: number, h: number, col: string, th: number) {
  paint(p, y, th, col);
  paint(p, y + h - th, th, col);
}

/** Upper limb near the grip: a running meander in bone on red, blue borders. */
function paintMeander(p: Painter) {
  const { g, r } = p;
  const [y, h] = rowsOf(UPPER, 0.15, 0.205);
  paint(p, y, h, P_CLAY);
  borders(p, y, h, P_LAPIS, 2.6);
  const top = y + 3.4;
  const cell = (h - 6.8) / 5;
  const reps = 4;
  const cw = W / reps / 6;
  g.strokeStyle = P_BONE;
  g.globalAlpha = 0.88;
  for (let k = 0; k <= reps; k++) {
    g.save();
    g.translate(k * cw * 6 + (r() - 0.5) * 1.5, top);
    g.scale(cw, cell);
    g.lineWidth = 0.92 + r() * 0.1;
    g.beginPath();
    g.moveTo(-0.05, 4.5);
    g.lineTo(6.05, 4.5);
    g.moveTo(0.5, 4.5);
    g.lineTo(0.5, 0.5);
    g.lineTo(4.5, 0.5);
    g.lineTo(4.5, 3.0);
    g.lineTo(2.5, 3.0);
    g.lineTo(2.5, 1.8);
    g.stroke();
    g.restore();
  }
  g.globalAlpha = 1;
}

/** Lower limb near the grip: a zigzag of blue and bone between red lines. */
function paintZigzag(p: Painter) {
  const { g, r } = p;
  const [y, h] = rowsOf(LOWER, 0.13, 0.178);
  paint(p, y, h, P_BONE);
  borders(p, y, h, P_CLAY, 3);
  const reps = 9;
  const uw = W / reps;
  g.globalAlpha = 0.9;
  for (let k = 0; k < reps; k++) {
    const x0 = k * uw + (r() - 0.5) * 2.5;
    g.fillStyle = P_LAPIS;
    g.beginPath();
    g.moveTo(x0, y + h - 3);
    g.lineTo(x0 + uw * 0.5, y + 3 + (r() - 0.5) * 1.2);
    g.lineTo(x0 + uw, y + h - 3);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = 1;
}

/** Mid-limb rings (upper: a pair of lines, lower: a row of dots); below the knees, tongues and a stripe. */
function paintRingsAndTongues(p: Painter) {
  const { g, r } = p;
  const [y] = rowsOf(UPPER, 0.48, 0.5);
  paint(p, y, 2.2, P_CLAY);
  paint(p, y + 4.4, 1.6, P_LAPIS);
  const [y2, h2] = rowsOf(LOWER, 0.5, 0.522);
  paint(p, y2, h2, P_BLACK);
  g.fillStyle = P_BONE;
  for (let k = 0; k < 11; k++) {
    g.beginPath();
    g.ellipse((k + 0.5 + (r() - 0.5) * 0.15) * (W / 11), y2 + h2 / 2, 4.5, 2.2, 0, 0, Math.PI * 2);
    g.fill();
  }
  const [ty, th] = rowsOf(UPPER, 0.86, 0.9);
  paint(p, ty, th, P_BLACK);
  const reps = 10;
  for (let k = 0; k < reps; k++) {
    const x = (k + 0.5) * (W / reps) + (r() - 0.5) * 2;
    g.fillStyle = k % 2 ? P_CLAY : P_BONE;
    g.beginPath();
    g.ellipse(x, ty + th * 0.55, W / reps / 2 - 3, th * 0.36, 0, 0, Math.PI * 2);
    g.fill();
  }
  const [sy, sh] = rowsOf(LOWER, 0.83, 0.86);
  paint(p, sy, sh, P_BONE);
  paint(p, sy + sh * 0.3, sh * 0.4, P_CLAY);
}

/** Thin gilt bands (metallic in the ARM map), rubbed through to the red ground in places. */
function paintGilding(p: Painter) {
  const { g, ag, r } = p;
  const gild = (sp: LimbSpec, s: number, thick: number) => {
    const y = rowOf(sp, s) - thick / 2;
    fillRows(p, y, thick, "#c9963c", 70, 255, 0.7);
    for (let i = 0; i < 26; i++) {
      const corner = 32 + 64 * Math.floor(r() * 4);
      const x = corner + (r() - 0.5) * 40;
      const w = 2 + r() * 8;
      const yy = y + r() * thick - 0.5;
      g.fillStyle = r() < 0.6 ? "#6e2a1c" : "#4a2c18";
      g.fillRect(x, yy, w, 1 + r() * 1.5);
      ag.fillStyle = rgb(255, 190, 0);
      ag.fillRect(x, yy, w, 1.5);
    }
    for (let i = 0; i < 30; i++) {
      ag.fillStyle = rgb(255, 40 + r() * 80, 255);
      ag.fillRect(r() * W, y + r() * thick, 2 + r() * 5, 0.8);
    }
  };
  gild(UPPER, 0.064, 6);
  gild(UPPER, GRIP_HALF_UP + 0.002, 5);
  gild(LOWER, 0.102, 6);
  gild(UPPER, UPPER.L * 0.79, 5);
  gild(LOWER, LOWER.L * 0.79, 5);
}

/* ------------------------------------------------------------------ */
/* Wear and age                                                        */
/* ------------------------------------------------------------------ */

/** Paint rubbed off near the hand and chipped elsewhere: patches of the unpainted `worn` copy show through. */
function paintWear(p: Painter, worn: HTMLCanvasElement) {
  const { g, r } = p;
  const rub = (cx: number, cy: number, rx: number, ry: number) => {
    g.save();
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, (r() - 0.5) * 0.6, 0, Math.PI * 2);
    g.clip();
    g.globalAlpha = 0.6 + r() * 0.4;
    identity(g);
    g.drawImage(worn, 0, 0);
    g.restore();
  };
  for (const [sp, s0, s1, n] of [
    [UPPER, 0.15, 0.205, 26],
    [LOWER, 0.13, 0.178, 22],
    [UPPER, 0.062, 0.124, 10],
  ] as [LimbSpec, number, number, number][]) {
    const [y, h] = rowsOf(sp, s0, s1);
    for (let i = 0; i < n; i++) {
      const x = r() < 0.7 ? 40 + r() * 50 : r() * W;
      const near = sp.sign > 0 ? y : y + h;
      rub(x, near + (r() - 0.5) * h * 0.9, 2 + r() * 7, 1 + r() * 3);
    }
  }
  for (let i = 0; i < 60; i++) rub(r() * W, r() * H, 0.8 + r() * 2.5, 0.6 + r() * 1.5);
}

/** Fine scratches in the lacquer and specks of grime. */
function paintAge(p: Painter) {
  const { g, ag, r } = p;
  for (let i = 0; i < 160; i++) {
    const x = r() * W;
    const y = r() * H;
    const len = 2 + r() * 10;
    const a = (r() - 0.5) * 1.2;
    g.strokeStyle = r() < 0.5 ? "rgba(240,220,190,0.12)" : "rgba(10,6,4,0.2)";
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len * 0.3);
    g.stroke();
    ag.strokeStyle = rgb(255, 210, 0);
    ag.lineWidth = 0.6;
    ag.beginPath();
    ag.moveTo(x, y);
    ag.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len * 0.3);
    ag.stroke();
  }
  for (let i = 0; i < 1200; i++) {
    g.fillStyle = r() < 0.6 ? "rgba(20,12,8,0.18)" : "rgba(240,220,180,0.08)";
    g.fillRect(r() * W, r() * H, 1, 1);
  }
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

/** Paint all three maps; `img` is null for the flat stand-in painted before the scans load. */
export function paintBow(t: BowCanvases, img: Imgs | null) {
  const p: Painter = { g: t.g, ng: t.ng, ag: t.ag, r: rng(1234) };
  for (const ctx of [p.g, p.ng, p.ag]) {
    identity(ctx);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
  paintScanBase(p, img);
  paintFaces(p, img);

  for (const ctx of [p.g, p.ng, p.ag]) along(ctx);
  paintEars(p);
  paintGripAndKnees(p, img);

  // keep the surface as it is now to show through where the paint wears away
  identity(p.g);
  const { c: worn, g: wg } = canvas(H, W);
  wg.drawImage(t.c, 0, 0);
  along(p.g);

  paintMeander(p);
  paintZigzag(p);
  paintRingsAndTongues(p);
  paintGilding(p);
  paintWear(p, worn);
  paintAge(p);

  for (const ctx of [p.g, p.ng, p.ag]) identity(ctx);
  // the wood's figure shows faintly through paint and lacquer everywhere
  if (img?.walnut) {
    p.g.globalCompositeOperation = "overlay";
    p.g.globalAlpha = 0.35;
    strip(p.g, img.walnut, 0, W, 600, 300);
    p.g.globalAlpha = 1;
    p.g.globalCompositeOperation = "source-over";
  }
}
