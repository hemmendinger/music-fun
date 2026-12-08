// @ts-check
// Draws one dancer from its frame: a shadow on the step, then the figure,
// mirrored to face its way, squashed, turned and lifted as the pose says.

import { rig } from './pose.js';

/** @typedef {import('./figures/index.js').Figure} Figure */
/** @typedef {import('./motion.js').DancerFrame} DancerFrame */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Figure} figure
 * @param {DancerFrame} frame
 * @param {{ scale: number, index: number, t: number, color: string, dim?: boolean }} look
 */
export function drawDancer(ctx, figure, frame, look) {
  const alpha = frame.alpha;
  if (alpha <= 0.01) return;
  const { pose } = frame;
  const s = look.scale;
  ctx.save();
  ctx.globalAlpha *= alpha;

  // A shadow that shrinks as the dancer rises
  const away = Math.min(1, frame.lift / 40);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(frame.x, frame.y + 1.5 * s, 15 * s * (1 - away * 0.5), 3 * s * (1 - away * 0.5), 0, 0, Math.PI * 2);
  ctx.fill();

  // Dimmed rather than see-through, so overlapping parts do not show through each other
  if (look.dim) ctx.filter = 'brightness(42%) saturate(55%)';
  ctx.translate(frame.x, frame.y - frame.lift * s);
  let across = Math.cos(pose.spin * Math.PI * 2);
  if (Math.abs(across) < 0.06) across = across < 0 ? -0.06 : 0.06;
  const mirror = frame.facing * Math.sign(across);
  const widen = 1 + (1 - pose.squash) * 0.5;
  ctx.scale(s * frame.facing * across * widen, s * pose.squash);
  figure.draw(ctx, pose, rig(pose, figure.dims), { mirror, index: look.index, t: look.t, color: look.color });
  ctx.restore();
}
