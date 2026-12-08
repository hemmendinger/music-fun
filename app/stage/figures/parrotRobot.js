// @ts-check
// The parrot robot: a boxy green body and head, a curved beak, a crest of
// three feathers and an antenna. It dances in stiff right angles, arms like
// levers, snapping from one shape to the next.

import { limb, dot, box, shape, inFrame } from './paint.js';

const BODY = '#46b85a';
const PANEL = '#2f8a42';
const METAL = '#a7b0bb';
const BOLT = '#6c7682';
const BEAK = '#f6b23a';
const BEAK_LOW = '#3a3f47';
const EYE_WHITE = '#f4f6fa';
const PUPIL = '#15171c';
const FEATHERS = ['#e5483b', '#f5d33f', '#3b7de5'];
const LIGHT = '#ff5a4f';

/** @type {import('./index.js').Figure} */
export default {
  id: 'parrotRobot',
  label: 'Parrot robot',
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
      FEATHERS.forEach((c, i) => dot(ctx, -4 + i * 4, -h + 9, 1.4, c));
      box(ctx, -5, -h + 14, 10, 2, 1, METAL);
      box(ctx, -5, -h + 18, 10, 2, 1, METAL);
    });

    arm(front);

    inFrame(ctx, body.neck, body.headAngle, () => {
      // Antenna, then the crest of three feathers swept back
      limb(ctx, { x: 3, y: -15 }, { x: 3, y: -23 }, 1.6, METAL);
      dot(ctx, 3, -24, 2.2, LIGHT);
      FEATHERS.forEach((c, i) => {
        inFrame(ctx, { x: -6 + i * 1.5, y: -15 }, -50 + i * 20, () => {
          shape(ctx, [[-2.2, 0], [0, -12 + i * 1.5], [2.2, 0]], c);
        });
      });
      box(ctx, -10, -17, 20, 17, 3, BODY);
      limb(ctx, { x: -10, y: -6 }, { x: 10, y: -6 }, 1, PANEL);
      // Curved beak: the hooked top half and a dark lower half that opens with the jaw
      inFrame(ctx, { x: 9, y: -6 }, pose.jaw * 25, () => {
        shape(ctx, [[0, 0], [6, 0], [3, 3], [0, 3]], BEAK_LOW);
      });
      ctx.fillStyle = BEAK;
      ctx.beginPath();
      ctx.moveTo(9, -14);
      ctx.quadraticCurveTo(19, -14, 18, -2);
      ctx.quadraticCurveTo(15, -6, 9, -5);
      ctx.closePath();
      ctx.fill();
      dot(ctx, 3, -10.5, 3.6, EYE_WHITE);
      dot(ctx, 4.2, -10.5, 1.7, PUPIL);
    });
  }
};
