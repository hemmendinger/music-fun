// @ts-check
// The cat swimmer from tools/dancer-check.html: pink swimsuit, yellow swim cap
// with two cat ears, and a tail. She dances like a synchronized swimmer: neat,
// symmetrical arm shapes, legs kept together.

import { limb, dot, shape, inFrame } from './paint.js';
import { IDLE_MS } from '../motion.js';

export const BOB_MS = 1000;     // one tip of the head to the side and back
export const HEAD_TILT = 14;    // degrees at the far end of the bob
export const TAIL_SWING = 22;   // how far the tail swings along with it

const SKIN = '#f1c9a5';
const SUIT = '#e0457b';
const CAP = '#f2c14e';
const EAR_INNER = '#e0457b';
const EYE = '#1b1d24';
const HEAD_R = 9.5;

/** @param {number} deg @param {number} r */
function rim(deg, r) {
  const a = deg * Math.PI / 180;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/** @type {import('./index.js').Figure} */
export default {
  id: 'catSwimmer',
  label: 'Cat swimmer',
  dims: { thigh: 15, shin: 14, hipW: 3, torso: 24, shoulderW: 6, shoulderDrop: 3, upper: 11, fore: 10, neck: 2 },
  idle: { a1: 8, a2: 8, l1: 2, l2: 2 },
  steps: [
    { a1: 90, e1: 0, a2: 90, e2: 0, l1: 2, l2: 2 },
    { a1: 145, e1: 0, a2: 145, e2: 0, l1: 2, l2: 2 },
    { a1: 45, e1: 0, a2: 45, e2: 0, l1: 2, l2: 2 },
    { a1: 160, e1: 55, a2: 160, e2: 55, l1: 2, l2: 2 }
  ],
  air: { l1: 0, k1: 0, l2: 0, k2: 0 },

  // Standing still after the dance, she tips her head to one side and back,
  // over and over, and her tail swings along with it. The whole line does it
  // together, starting from upright as they come to rest.
  style(pose, since, t) {
    const rest = since - IDLE_MS;
    if (!(rest > 0)) return;
    // Before the first move there is no last move to count from, so the clock does.
    const clock = Number.isFinite(rest) ? rest : t;
    const bob = 0.5 - 0.5 * Math.cos(clock * 2 * Math.PI / BOB_MS);
    pose.head += HEAD_TILT * bob;
    pose.tail += TAIL_SWING * bob;
  },

  draw(ctx, pose, body) {
    const { hip, shoulder } = body;
    const [front, back] = body.arms;

    // Tail, curving up behind her, swinging with the head bob
    inFrame(ctx, { x: hip.x - 3, y: hip.y - 2 }, -pose.tail, () => {
      ctx.strokeStyle = CAP;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-18, 6, -21, -15, -12, -25);
      ctx.stroke();
    });

    limb(ctx, back.root, back.elbow, 5, SKIN);
    limb(ctx, back.elbow, back.hand, 5, SKIN);
    for (const leg of body.legs) {
      limb(ctx, leg.hip, leg.knee, 5.5, SKIN);
      limb(ctx, leg.knee, leg.foot, 5.5, SKIN);
    }

    // Swimsuit: the torso, with a cut-away leg line at the hips
    limb(ctx, { x: hip.x, y: hip.y - 1 }, { x: shoulder.x, y: shoulder.y + 3 }, 15, SUIT);
    shape(ctx, [[hip.x - 7, hip.y - 4], [hip.x + 7, hip.y - 4], [hip.x + 3, hip.y + 3], [hip.x - 3, hip.y + 3]], SUIT);

    limb(ctx, front.root, front.elbow, 5, SKIN);
    limb(ctx, front.elbow, front.hand, 5, SKIN);

    // Head: face, two pointed cat ears on the cap, the cap, and eyes looking ahead
    inFrame(ctx, body.neck, body.headAngle, () => {
      const cy = -HEAD_R + 1;
      ctx.translate(0, cy);
      dot(ctx, 0, 0, HEAD_R, SKIN);
      const ear = (from, to, tip, color, r) => {
        const a = rim(from, r);
        const b = rim(to, r);
        shape(ctx, [a, tip, b], color);
      };
      ear(212, 258, [-6, -17.5], CAP, HEAD_R);
      ear(282, 328, [6, -17.5], CAP, HEAD_R);
      ear(226, 250, [-5.3, -13.8], EAR_INNER, HEAD_R);
      ear(290, 314, [5.3, -13.8], EAR_INNER, HEAD_R);
      ctx.fillStyle = CAP;
      ctx.beginPath();
      ctx.arc(0, 0, HEAD_R + 0.6, Math.PI + 0.35, Math.PI * 2 - 0.35);
      ctx.closePath();
      ctx.fill();
      dot(ctx, -1.8, 1.8, 1.2, EYE);
      dot(ctx, 4.2, 1.8, 1.2, EYE);
      limb(ctx, { x: 0.2, y: 5 }, { x: 2.6, y: 5 }, 1, '#c0806a');
    });
  }
};
