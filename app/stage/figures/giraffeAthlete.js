// @ts-check
// The giraffe athlete: very tall, long spotted neck, a small head with two
// little horns, a sports vest with a number, long legs in running shoes.
// He dances with big springy strides and pumping runner's arms.

import { limb, dot, oval, shape, inFrame, between } from './paint.js';

const HIDE = '#e9b44c';
const SPOT = '#9a5b26';
const VEST = '#2b6cd4';
const TRIM = '#f4f6fa';
const SHORTS = '#1c2a4a';
const SHOE = '#f4f6fa';
const SOLE = '#d8443c';
const HORN = '#6b3f1d';
const EYE = '#1b1d24';
const NUMBERS = ['7', '23', '11', '4', '32', '9'];

/** @type {import('./index.js').Figure} */
export default {
  id: 'giraffeAthlete',
  label: 'Giraffe athlete',
  dims: { thigh: 19, shin: 19, hipW: 3.5, torso: 19, shoulderW: 6.5, shoulderDrop: 2.5, upper: 12, fore: 11, neck: 17, neckTilt: 14 },
  idle: { a1: 10, e1: 12, a2: 10, e2: 12, l1: 3, l2: 3, head: -6 },
  steps: [
    { a1: 60, e1: 75, a2: 45, e2: 40, lean: 7, head: -6 },
    { a1: -30, e1: 55, a2: -55, e2: 75, lean: 7, head: -6 }
  ],
  air: { l1: 42, k1: -22, l2: 36, k2: 34 },
  land: 0.12,

  // A spring in the legs: a small bounce that dies away after each landing.
  style(pose, since) {
    if (since < 90 || since > 600) return;
    const v = since - 90;
    pose.squash *= 1 + 0.06 * Math.exp(-v / 120) * Math.sin(v / 30);
  },

  draw(ctx, pose, body, info) {
    const { hip, shoulder, neck } = body;
    const [front, back] = body.arms;

    const leg = (l) => {
      limb(ctx, l.hip, l.knee, 5, HIDE);
      limb(ctx, l.knee, l.foot, 4.5, HIDE);
      dot(ctx, between(l.knee, l.foot, 0.45).x, between(l.knee, l.foot, 0.45).y, 1.3, SPOT);
      limb(ctx, l.hip, between(l.hip, l.knee, 0.55), 8, SHORTS);
      // Running shoe, toe forwards
      shape(ctx, [[l.foot.x - 3, l.foot.y - 2.5], [l.foot.x + 5, l.foot.y - 2], [l.foot.x + 6, l.foot.y + 1], [l.foot.x - 3, l.foot.y + 1]], SHOE);
      limb(ctx, { x: l.foot.x - 3, y: l.foot.y + 1 }, { x: l.foot.x + 6, y: l.foot.y + 1 }, 1.4, SOLE);
    };
    const arm = (a) => {
      limb(ctx, a.root, a.elbow, 4, HIDE);
      limb(ctx, a.elbow, a.hand, 3.6, HIDE);
      dot(ctx, between(a.root, a.elbow, 0.5).x, between(a.root, a.elbow, 0.5).y, 1.1, SPOT);
    };

    arm(back);
    leg(body.legs[1]);
    leg(body.legs[0]);

    // Long neck leaning a little forwards, with spots and a short mane down the back
    const top = neck;
    limb(ctx, shoulder, top, 6.5, HIDE);
    for (const u of [0.3, 0.6, 0.85]) {
      const p = between(shoulder, top, u);
      oval(ctx, p.x + 0.6, p.y, 1.6, 1.2, 0, SPOT);
    }
    const back1 = { x: shoulder.x - 3.6, y: shoulder.y - 2 };
    const back2 = { x: top.x - 3.4, y: top.y + 1 };
    limb(ctx, back1, back2, 1.8, SPOT);

    // Vest with a number
    inFrame(ctx, hip, body.lean, () => {
      const h = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
      shape(ctx, [[-6.5, 1], [6.5, 1], [8, -h + 2], [3, -h], [-3, -h], [-8, -h + 2]], VEST);
      limb(ctx, { x: -6.5, y: 1 }, { x: 6.5, y: 1 }, 1.4, TRIM);
      ctx.save();
      ctx.scale(info.mirror, 1);
      ctx.fillStyle = TRIM;
      ctx.font = 'bold 8px system-ui, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(NUMBERS[info.index % NUMBERS.length], 0, -h * 0.5);
      ctx.restore();
    });

    arm(front);

    // Small head with a long muzzle, an ear and two little horns
    inFrame(ctx, top, body.headAngle + 8, () => {
      limb(ctx, { x: -1, y: -5 }, { x: -2, y: -12 }, 2, HIDE);
      dot(ctx, -2, -12.5, 1.6, HORN);
      limb(ctx, { x: 2, y: -5 }, { x: 2.5, y: -12 }, 2, HIDE);
      dot(ctx, 2.5, -12.5, 1.6, HORN);
      shape(ctx, [[-4, -6], [-9, -9], [-5, -3]], HIDE);
      oval(ctx, 2, -3, 6, 4.4, 8, HIDE);
      oval(ctx, 8, -0.6, 3.4, 2.8, 8, '#d79a3a');
      dot(ctx, 10, -1.2, 0.7, SPOT);
      dot(ctx, 3, -4.5, 1.2, EYE);
      oval(ctx, -1, -2, 1.6, 1.2, 0, SPOT);
    });
  }
};
