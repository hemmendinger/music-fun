// @ts-check
// One kitten, drawn around its middle. Every kitten is put together from the
// same parts (head, ears, slit eyes, paws with pink pads, tail), so they all
// share one style; only the pose, the coat, the markings and the size differ.
//
// A kitten is designed in a circle of radius UNIT and scaled to its size.

import { limb, dot, oval } from '../stage/figures/paint.js';

/** @typedef {import('./looks.js').KittenLook} KittenLook */
/** @typedef {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D} Ctx */

/**
 * @typedef {object} KittenFrame
 * @property {number} x
 * @property {number} y
 * @property {number} size   Radius of the circle the kitten is drawn in.
 * @property {number} tilt   Degrees.
 * @property {number} glow   0 for unlit, 1 for fully lit.
 * @property {number} tail   0 for the tail curled up at rest, 1 for jolted straight out; a little over 1 while it overshoots.
 * @property {number} t      Time in milliseconds, for the tail's slow sway.
 */

export const UNIT = 50;

const RAD = Math.PI / 180;
const WHITE = [255, 255, 255];
const DARK = [20, 22, 28];
const PAD = [255, 143, 179];      // the pink of paw pads and noses
const EAR = [247, 163, 191];
const TAIL_PARTS = 9;
const TAIL_LENGTH = 46;

/** @param {string} hex "#rrggbb" @returns {number[]} */
function rgbOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, u) {
  return a.map((v, i) => v + (b[i] - v) * u);
}

function css(rgb) {
  return 'rgb(' + rgb.map((v) => Math.round(v)).join(', ') + ')';
}

/** How light a colour looks, 0 to 1. */
function lightness(rgb) {
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
}

/** @type {WeakMap<KittenLook, ReturnType<typeof makePalette>>} */
const unlit = new WeakMap();

/** The colours of a kitten. A lit kitten's coat is lifted towards white. */
function makePalette(look, glow) {
  const coat = rgbOf(look.color);
  const light = lightness(coat);
  // Only a little, so that a lit kitten keeps its own colour.
  const lift = (rgb) => (glow > 0 ? mix(rgb, WHITE, 0.2 * glow) : rgb);
  const pale = mix(coat, WHITE, 0.62);
  return {
    coat: css(lift(coat)),
    shade: css(lift(mix(coat, DARK, 0.3))),
    pale: css(lift(pale)),
    // A white or cream kitten gets a ginger patch; any other a darker one of its own colour.
    patch: css(lift(light > 0.8 ? [242, 145, 61] : mix(coat, DARK, 0.42))),
    paw: css(lift(look.pattern === 'socks' ? pale : coat)),
    pad: css(PAD),
    ear: css(EAR),
    // Dark slits would vanish on a dark coat, so a dark kitten's eyes are pale gold.
    eye: light < 0.4 ? '#ffe9a8' : '#23262e',
    mouth: 'rgba(40, 43, 52, 0.75)',
    whisker: light > 0.6 ? 'rgba(60, 64, 75, 0.5)' : 'rgba(255, 255, 255, 0.7)',
    halo: mix(coat, WHITE, 0.3).map((v) => Math.round(v)).join(', ')
  };
}

function paletteFor(look, glow) {
  if (glow > 0.004) return makePalette(look, glow);
  let p = unlit.get(look);
  if (!p) {
    p = makePalette(look, 0);
    unlit.set(look, p);
  }
  return p;
}

/** A filled shape with softened corners. */
function soft(ctx, points, color, round) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = round;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** A paw seen from underneath: one big pink pad and four toe pads. The toes point up before turning. */
function paw(ctx, x, y, r, turnDeg, c) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turnDeg * RAD);
  dot(ctx, 0, 0, r, c.paw);
  oval(ctx, 0, r * 0.24, r * 0.5, r * 0.36, 0, c.pad);
  for (const a of [-60, -21, 21, 60]) {
    dot(ctx, Math.sin(a * RAD) * r * 0.62, -Math.cos(a * RAD) * r * 0.62 + r * 0.1, r * 0.17, c.pad);
  }
  ctx.restore();
}

/** An eye: a tiny slit, its outer corner a little raised. */
function slit(ctx, x, y, turnDeg, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turnDeg * RAD);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-5.4, 0);
  ctx.quadraticCurveTo(0, -2.6, 5.4, 0);
  ctx.quadraticCurveTo(0, 2.6, -5.4, 0);
  ctx.fill();
  ctx.restore();
}

/** The head, the same on every kitten, with its middle at (cx, cy). */
function head(ctx, look, c, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  for (const s of [-1, 1]) {
    soft(ctx, [[s * 25, -5], [s * 22, -32], [s * 5, -18]], look.pattern === 'patch' && s === -1 ? c.patch : c.coat, 4);
    soft(ctx, [[s * 21, -11], [s * 20, -26], [s * 10.5, -18.5]], c.ear, 1.5);
  }
  oval(ctx, 0, 0, 26, 22, 0, c.coat);
  if (look.pattern === 'patch') oval(ctx, -11.5, -4, 10.5, 9.5, -15, c.patch);
  if (look.pattern === 'stripes') {
    for (const x of [-7, 0, 7]) limb(ctx, { x, y: -20 + Math.abs(x) * 0.25 }, { x: x * 0.8, y: -12.5 }, 2.6, c.shade);
  }
  oval(ctx, 0, 8.5, 10.5, 7, 0, c.pale);
  for (const s of [-1, 1]) {
    slit(ctx, s * 11.5, -1.5, -9 * s, c.eye);
    limb(ctx, { x: s * 9.5, y: 8 }, { x: s * 30, y: 5 }, 0.8, c.whisker);
    limb(ctx, { x: s * 9.5, y: 10 }, { x: s * 29, y: 13 }, 0.8, c.whisker);
  }
  soft(ctx, [[-2.4, 4.6], [2.4, 4.6], [0, 7.4]], c.pad, 1.2);
  ctx.strokeStyle = c.mouth;
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4.6, 9.8);
  ctx.quadraticCurveTo(-2.3, 12.8, 0, 8.8);
  ctx.quadraticCurveTo(2.3, 12.8, 4.6, 9.8);
  ctx.stroke();
  ctx.restore();
}

/**
 * The tail, from where it joins the body. At rest it curls round and sways
 * slowly; jolted it shoots out straight, longer and fluffed up, and trembles.
 * @param {number} baseDeg   The way the tail leaves the body: 0 points right, 90 down.
 * @param {number} curlDeg   How far round the resting tail curls, in all.
 */
function tail(ctx, look, c, x, y, baseDeg, curlDeg, out, t) {
  const calm = 1 - Math.min(1, Math.max(0, out));
  const sway = Math.sin(t / 900 + look.phase) * 10 * calm;
  const tremble = Math.sin(t / 21 + look.phase) * 3 * (1 - calm);
  const curl = curlDeg * (1 - 0.93 * out);
  const part = TAIL_LENGTH * (1 + 0.3 * out) / TAIL_PARTS;
  const width = 9.5 * (1 + 0.3 * (1 - calm));
  let from = { x, y };
  for (let i = 0; i < TAIL_PARTS; i++) {
    const u = (i + 0.5) / TAIL_PARTS;
    const angle = (baseDeg + (sway + tremble) * u + curl * Math.pow(u, 1.2)) * RAD;
    const to = { x: from.x + Math.cos(angle) * part, y: from.y + Math.sin(angle) * part };
    let color = c.coat;
    if (look.pattern === 'stripes' && i % 2 === 1) color = c.shade;
    if (look.pattern === 'socks' && i >= TAIL_PARTS - 2) color = c.pale;
    limb(ctx, from, to, width * (1 - 0.32 * u), color);
    from = to;
  }
}

/** Lying on its back: a long body with a pale belly and all four paws in the air. */
function bellyUp(ctx, look, c, out, t) {
  tail(ctx, look, c, 2, 34, 68, -215, out, t);
  for (const s of [-1, 1]) limb(ctx, { x: s * 9, y: 27 }, { x: s * 20, y: 33 }, 12, c.coat);
  oval(ctx, 0, 12, 20, 25, 0, c.coat);
  oval(ctx, 0, 14, 12.5, 18, 0, c.pale);
  for (const s of [-1, 1]) paw(ctx, s * 22, 35, 10, s * 40, c);
  head(ctx, look, c, 0, -20);
  for (const s of [-1, 1]) {
    limb(ctx, { x: s * 14, y: -2 }, { x: s * 14.5, y: 7 }, 10, c.coat);
    paw(ctx, s * 14.5, 9, 8.5, 180 - s * 14, c);
  }
}

/** Facing you with both front paws held out, big and close. */
function pawsForward(ctx, look, c, out, t) {
  tail(ctx, look, c, 15, 32, 12, -215, out, t);
  oval(ctx, 0, 24, 21, 20, 0, c.coat);
  oval(ctx, 0, 27, 12, 13, 0, c.pale);
  for (const s of [-1, 1]) paw(ctx, s * 12, 41, 8.5, s * 12, c);
  for (const s of [-1, 1]) limb(ctx, { x: s * 13, y: 15 }, { x: s * 28, y: 8 }, 11, c.coat);
  head(ctx, look, c, 0, -10);
  for (const s of [-1, 1]) paw(ctx, s * 30, 6, 13, s * 16, c);
}

/**
 * The soft light round a lit kitten. Drawn before any kitten, so the light
 * falls behind them all.
 * @param {Ctx} ctx @param {KittenLook} look @param {KittenFrame} frame
 */
export function drawGlow(ctx, look, frame) {
  const glow = Math.min(1, Math.max(0, frame.glow));
  if (glow <= 0.004) return;
  const c = paletteFor(look, 0);
  const reach = frame.size * (2.1 + 0.08 * Math.sin(frame.t / 170 + look.phase));
  const light = ctx.createRadialGradient(frame.x, frame.y, frame.size * 0.3, frame.x, frame.y, reach);
  light.addColorStop(0, 'rgba(' + c.halo + ', ' + (0.85 * glow).toFixed(3) + ')');
  light.addColorStop(0.5, 'rgba(' + c.halo + ', ' + (0.32 * glow).toFixed(3) + ')');
  light.addColorStop(1, 'rgba(' + c.halo + ', 0)');
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(frame.x, frame.y, reach, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * @param {Ctx} ctx @param {KittenLook} look @param {KittenFrame} frame
 */
export function drawKitten(ctx, look, frame) {
  const c = paletteFor(look, Math.min(1, Math.max(0, frame.glow)));
  const k = frame.size / UNIT;
  ctx.save();
  ctx.translate(frame.x, frame.y);
  ctx.rotate(frame.tilt * RAD);
  ctx.scale(k * look.flip, k);
  if (look.pose === 'belly') bellyUp(ctx, look, c, frame.tail, frame.t);
  else pawsForward(ctx, look, c, frame.tail, frame.t);
  ctx.restore();
}
