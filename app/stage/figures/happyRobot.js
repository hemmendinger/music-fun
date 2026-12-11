// @ts-check
// The happy robot: a boxy purple body and head, an antenna, a bolt on each
// side of the head, and a dark screen for a face that looks out at you. Its
// two eyes are closed in happy arcs, and a small mouth opens when it sings.
// It dances like the parrot robot, in stiff right angles with arms like levers.

import { limb, dot, oval, box, inFrame } from './paint.js';

const BODY = '#8f63e0';
const PANEL = '#6238ad';
const METAL = '#a7b0bb';
const BOLT = '#6c7682';
const SCREEN = '#1d2530';
const FACE = '#f4f6fa';
const CHEEK = '#ff8fa6';
const MOUTH = '#ff7a8a';
const LIGHTS = ['#e5483b', '#f5d33f', '#3b7de5'];
const LIGHT = '#ff5a4f';

/** @type {import('./index.js').Figure} */
export default {
  id: 'happyRobot',
  label: 'Happy robot',
  dims: { thigh: 12, shin: 12, hipW: 6, torso: 26, shoulderW: 13, shoulderDrop: 5, upper: 11, fore: 11, neck: 3 },
  idle: { a1: 0, e1: 0, a2: 0, e2: 0, l1: 0, l2: 0 },
  steps: [
    { a1: 90, e1: 90, a2: 90, e2: -90, l1: 0, l2: 0 },
    { a1: 90, e1: -90, a2: 90, e2: 90, l1: 0, l2: 0 },
    { a1: 0, e1: 90, a2: 0, e2: -90, l1: 0, l2: 0 },
    { a1: 180, e1: 0, a2: 90, e2: 0, l1: 0, l2: 0 }
  ],
  air: { l1: 90, k1: -90, l2: 0, k2: 0 },
  blendMs: 25,
  land: 0.05,

  draw(ctx, pose, body) {
    const { hip, shoulder } = body;
    const [front, back] = body.arms;

    const leg = (l) => {
      limb(ctx, l.hip, l.knee, 3.5, METAL);
      limb(ctx, l.knee, l.foot, 3.5, METAL);
      dot(ctx, l.knee.x, l.knee.y, 2.6, BOLT);
      box(ctx, l.foot.x - 3.5, l.foot.y - 3, 10, 3, 1, BOLT);
    };
    const arm = (a) => {
      ctx.lineCap = 'butt';
      ctx.strokeStyle = BODY;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(a.root.x, a.root.y);
      ctx.lineTo(a.elbow.x, a.elbow.y);
      ctx.lineTo(a.hand.x, a.hand.y);
      ctx.stroke();
      dot(ctx, a.root.x, a.root.y, 2.8, BOLT);
      dot(ctx, a.elbow.x, a.elbow.y, 2.4, BOLT);
      dot(ctx, a.hand.x, a.hand.y, 2.4, METAL);
    };

    arm(back);
    leg(body.legs[1]);
    leg(body.legs[0]);

    // Boxy body with a chest panel and three little lights
    inFrame(ctx, hip, body.lean, () => {
      const h = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
      box(ctx, -12, -h - 1, 24, h + 4, 3, BODY);
      box(ctx, -7, -h + 5, 14, h - 11, 2, PANEL);
      LIGHTS.forEach((c, i) => dot(ctx, -4 + i * 4, -h + 9, 1.4, c));
      box(ctx, -5, -h + 14, 10, 2, 1, METAL);
      box(ctx, -5, -h + 18, 10, 2, 1, METAL);
    });

    arm(front);

    inFrame(ctx, body.neck, body.headAngle, () => {
      // Antenna and the two side bolts, then the head over them
      limb(ctx, { x: 0, y: -17 }, { x: 0, y: -24 }, 1.6, METAL);
      dot(ctx, 0, -25, 2.2, LIGHT);
      dot(ctx, -11, -9.5, 2.8, BOLT);
      dot(ctx, 11, -9.5, 2.8, BOLT);
      box(ctx, -11, -18.5, 22, 18.5, 4, BODY);
      box(ctx, -9, -16.5, 18, 14.5, 3, SCREEN);
      // Two eyes closed in happy arcs
      ctx.strokeStyle = FACE;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const x of [-4.3, 4.3]) {
        ctx.beginPath();
        ctx.moveTo(x - 2.8, -8.8);
        ctx.quadraticCurveTo(x, -14.2, x + 2.8, -8.8);
        ctx.stroke();
      }
      oval(ctx, -6.6, -5.6, 1.5, 0.9, 0, CHEEK);
      oval(ctx, 6.6, -5.6, 1.5, 0.9, 0, CHEEK);
      // A smile when shut, a small mouth that opens with the jaw
      if (pose.jaw > 0.15) {
        oval(ctx, 0, -5, 1.6, 0.4 + pose.jaw * 1.4, 0, MOUTH);
      } else {
        ctx.strokeStyle = FACE;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-1.6, -5.7);
        ctx.quadraticCurveTo(0, -4.1, 1.6, -5.7);
        ctx.stroke();
      }
    });
  }
};
