// @ts-check
// Small drawing helpers that the figures share.

/** @typedef {import('../pose.js').Point} Point */
/** @typedef {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D} Ctx */

/**
 * A thick line with round ends, as for an arm or a leg.
 * @param {Ctx} ctx @param {Point} a @param {Point} b @param {number} width @param {string} color
 */
export function limb(ctx, a, b, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/**
 * A line through several points.
 * @param {Ctx} ctx @param {Point[]} points @param {number} width @param {string} color
 */
export function chain(ctx, points, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
}

/** @param {Ctx} ctx @param {number} x @param {number} y @param {number} r @param {string} color */
export function dot(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** @param {Ctx} ctx @param {number} x @param {number} y @param {number} rx @param {number} ry @param {number} turnDeg @param {string} color */
export function oval(ctx, x, y, rx, ry, turnDeg, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turnDeg * Math.PI / 180, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * A filled shape through the points given as [x, y] pairs.
 * @param {Ctx} ctx @param {number[][]} points @param {string} color
 */
export function shape(ctx, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

/** @param {Ctx} ctx @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r @param {string} color */
export function box(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/**
 * Draws in a frame moved to `at` and turned by `degrees`, then puts the frame back.
 * @param {Ctx} ctx @param {Point} at @param {number} degrees @param {() => void} fn
 */
export function inFrame(ctx, at, degrees, fn) {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(degrees * Math.PI / 180);
  fn();
  ctx.restore();
}

/** A point part of the way from a to b. */
export function between(a, b, u) {
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}
