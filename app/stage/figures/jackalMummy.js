// @ts-check
// The jackal mummy: wrapped in bandages whose loose ends trail behind, with
// tall pointed ears, a long snout and glowing eyes. It walks with its arms held
// out in front and lands every hop with a heavy stomp.

import { limb, dot, oval, shape, box, chain, inFrame, between } from './paint.js';

const WRAP = '#e3d9bf';
const LINE = '#a99c7b';
const GAP = '#2b2420';
const GLOW = '#ffcf4a';

/**
 * A loose bandage end that flutters behind.
 * @param {import('./paint.js').Ctx} ctx
 * @param {{ x: number, y: number }} from
 * @param {number} length
 * @param {number} t
 * @param {number} phase
 */
function looseEnd(ctx, from, length, t, phase) {
  const points = [];
  for (let i = 0; i <= 5; i++) {
    const u = i / 5;
    points.push({
      x: from.x - u * length,
      y: from.y + u * length * 0.35 + Math.sin(t / 130 + phase + u * 3) * 2.2 * u
    });
  }
  chain(ctx, points, 2.6, WRAP);
}

/**
 * A wrapped limb: a thick pale line with darker bands across it.
 * @param {import('./paint.js').Ctx} ctx
 */
function wrapped(ctx, a, b, width) {
  limb(ctx, a, b, width, WRAP);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len * width * 0.5;
  const ny = (b.x - a.x) / len * width * 0.5;
  for (let u = 0.25; u < 1; u += 0.3) {
    const p = between(a, b, u);
    const q = between(a, b, u + 0.1);
    limb(ctx, { x: p.x + nx, y: p.y + ny }, { x: q.x - nx, y: q.y - ny }, 0.9, LINE);
  }
}

/** @type {import('./index.js').Figure} */
export default {
  id: 'jackalMummy',
  label: 'Jackal mummy',
  dims: { thigh: 13, shin: 13, hipW: 4.5, torso: 25, shoulderW: 7.5, shoulderDrop: 4, upper: 12, fore: 11, neck: 3 },
  idle: { a1: 78, e1: 4, a2: -74, e2: -4, lean: 4, l1: 4, l2: 4 },
  steps: [
    { a1: 92, e1: 0, a2: -84, e2: 0, lean: 7, head: 6 },
    { a1: 84, e1: 0, a2: -96, e2: 0, lean: 7, head: -4 }
  ],
  air: { l1: 62, k1: -72, l2: 2, k2: 0 },
  hop: 0.75,
  land: 0.2,
  blendMs: 140,

  draw(ctx, pose, body, info) {
    const { hip, shoulder } = body;
    const [front, back] = body.arms;
    const t = info.t;

    wrapped(ctx, back.root, back.elbow, 6);
    wrapped(ctx, back.elbow, back.hand, 5.5);
    for (const l of [body.legs[1], body.legs[0]]) {
      wrapped(ctx, l.hip, l.knee, 7);
      // The round end of the thick shin stops short of the step, then the wrapped foot
      wrapped(ctx, l.knee, { x: l.foot.x, y: l.foot.y - 3 }, 6.5);
      oval(ctx, l.foot.x + 1.5, l.foot.y - 2.4, 4.5, 2.3, 0, WRAP);
    }

    // Wrapped body with bands across it and a loose end at the waist
    inFrame(ctx, hip, body.lean, () => {
      const h = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
      box(ctx, -8.5, -h - 1, 17, h + 4, 5, WRAP);
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = -h + 4; y < 2; y += 4.5) {
        ctx.moveTo(-8, y + 1.5);
        ctx.lineTo(8, y - 1.5);
      }
      ctx.stroke();
      looseEnd(ctx, { x: -6, y: -3 }, 13, t, 0);
    });

    wrapped(ctx, front.root, front.elbow, 6);
    wrapped(ctx, front.elbow, front.hand, 5.5);
    looseEnd(ctx, front.hand, 8, t, 2);

    // Head: tall pointed ears, a long snout, a dark band with glowing eyes
    inFrame(ctx, body.neck, body.headAngle, () => {
      looseEnd(ctx, { x: -6, y: -7 }, 12, t, 4);
      shape(ctx, [[-6.5, -9], [-4, -27], [-0.5, -10]], WRAP);
      shape(ctx, [[-1.5, -10], [2.5, -28], [5, -9]], WRAP);
      shape(ctx, [[-0.2, -11], [2.4, -24], [3.6, -10]], GAP);
      dot(ctx, -0.5, -6.5, 7, WRAP);
      shape(ctx, [[2, -11], [16, -5.5], [16, -2.5], [3, -1]], WRAP);
      dot(ctx, 16, -4, 1.5, GAP);
      limb(ctx, { x: -6, y: -8 }, { x: 8, y: -8 }, 3.2, GAP);
      oval(ctx, 4, -8, 2, 1.2, 0, GLOW);
      limb(ctx, { x: -6.5, y: -3.5 }, { x: 6, y: -4.5 }, 0.9, LINE);
      limb(ctx, { x: 7, y: -3 }, { x: 14, y: -4.2 }, 0.9, LINE);
    });
  }
};
