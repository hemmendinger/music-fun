// @ts-check
// The dinosaur skeleton: a small upright museum skeleton in bone white. Skull
// with a jaw that opens, neck and spine of beads, rib arcs, a long bony tail,
// short arms. It dances loose and rattly: after every move its bones keep
// wobbling for a moment.

import { limb, dot, oval, shape, inFrame, between } from './paint.js';
import { towards } from '../pose.js';

const BONE = '#ece4cf';
const JOINT = '#c9bea2';
const HOLE = '#1a1c22';

/** @type {import('./index.js').Figure} */
export default {
  id: 'dinoSkeleton',
  label: 'Dinosaur skeleton',
  dims: { thigh: 15, shin: 15, hipW: 2.5, torso: 23, shoulderW: 3, shoulderDrop: 4, upper: 7, fore: 6, neck: 14, neckTilt: -6 },
  idle: { lean: 22, head: -14, a1: 35, e1: 45, a2: 35, e2: 45, l1: 4, k1: 0, l2: 4, k2: 0 },
  steps: [
    { lean: 30, head: -10, a1: 70, e1: 50, a2: 20, e2: 30, tail: 10 },
    { lean: 14, head: -26, a1: 20, e1: 70, a2: 75, e2: 25, tail: -10, jaw: 0.6 },
    { lean: 26, head: -4, a1: 90, e1: -10, a2: 90, e2: -10, tail: 6 }
  ],
  air: { l1: 32, k1: -50, l2: 26, k2: 40 },
  blendMs: 110,

  // Rattle: bones that keep jiggling a little after each move.
  style(pose, since, t, index) {
    if (since > 900) return;
    const w = Math.exp(-since / 300) * Math.sin(since / 26 + index);
    pose.head += 9 * w;
    pose.a1 += 18 * w;
    pose.a2 -= 14 * w;
    pose.tail += 12 * w;
    pose.lean += 3 * w;
    pose.jaw = Math.max(pose.jaw, 0.45 * Math.abs(w));
  },

  draw(ctx, pose, body) {
    const { hip, shoulder, neck } = body;
    const [front, back] = body.arms;

    // Long tail of beads, growing smaller, swinging about the hips
    inFrame(ctx, hip, -pose.tail, () => {
      const n = 10;
      for (let i = n; i >= 1; i--) {
        const u = i / n;
        const x = -3 - u * 40;
        const y = -6 * Math.sin(u * Math.PI * 0.9) + u * u * 10;
        dot(ctx, x, y, 3.3 - u * 2, BONE);
      }
    });

    const leg = (l) => {
      limb(ctx, l.hip, l.knee, 3.4, BONE);
      limb(ctx, l.knee, l.foot, 2.8, BONE);
      dot(ctx, l.knee.x, l.knee.y, 2.3, JOINT);
      // Three toes forwards
      limb(ctx, l.foot, { x: l.foot.x + 6, y: l.foot.y }, 1.6, BONE);
      limb(ctx, l.foot, { x: l.foot.x + 5, y: l.foot.y - 1.6 }, 1.4, BONE);
      limb(ctx, l.foot, { x: l.foot.x - 2.5, y: l.foot.y }, 1.4, BONE);
    };
    const arm = (a) => {
      limb(ctx, a.root, a.elbow, 2.2, BONE);
      limb(ctx, a.elbow, a.hand, 1.8, BONE);
      const claw = towards(a.hand, body.lean + 120, 2.5);
      limb(ctx, a.hand, claw, 1.2, BONE);
    };

    arm(back);
    leg(body.legs[1]);

    // Ribs hang forward from the spine, then the spine and neck as beads
    inFrame(ctx, hip, body.lean, () => {
      const h = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
      ctx.strokeStyle = BONE;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const y = -h * (0.38 + i * 0.16);
        const size = 6 + i * 1.6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.quadraticCurveTo(size + 2, y - 1, size, y + size * 0.9);
        ctx.stroke();
      }
    });
    oval(ctx, hip.x, hip.y, 5.5, 3.6, body.lean * 0.3, BONE);
    dot(ctx, hip.x + 1, hip.y, 1.4, HOLE);
    for (let i = 0; i <= 5; i++) {
      const p = between(hip, shoulder, i / 5);
      dot(ctx, p.x, p.y, 2.7 - i * 0.1, BONE);
    }
    for (let i = 1; i <= 4; i++) {
      const p = between(shoulder, neck, i / 4);
      dot(ctx, p.x, p.y, 2.2, BONE);
    }

    leg(body.legs[0]);
    arm(front);

    // Skull in profile: eye socket, the window in front of it, nostril, teeth and a jaw on a hinge
    inFrame(ctx, neck, body.headAngle, () => {
      inFrame(ctx, { x: -3, y: -1.5 }, pose.jaw * 28, () => {
        shape(ctx, [[0, 0], [15, 0.5], [14, 3], [1, 3.5]], BONE);
        limb(ctx, { x: 4, y: 0.3 }, { x: 13, y: 0.6 }, 0.9, JOINT);
      });
      shape(ctx, [[-6, -2], [-5, -7], [0, -9.5], [8, -8], [15, -4.5], [16, -1], [-3, -1]], BONE);
      dot(ctx, 1.5, -5.2, 2.3, HOLE);
      oval(ctx, 7.5, -4, 2.4, 1.3, 10, HOLE);
      dot(ctx, 13.4, -4, 0.8, HOLE);
      ctx.strokeStyle = HOLE;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let x = 3; x <= 15; x += 2) {
        ctx.moveTo(x, -1.2);
        ctx.lineTo(x + 0.8, 0.4);
      }
      ctx.stroke();
    });
  }
};
