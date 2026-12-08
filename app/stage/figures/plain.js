// @ts-check
// A plain figure in the group's own colour. It stands in when a group asks for
// a look that the stage does not have.

import { limb, dot } from './paint.js';

/** @type {import('./index.js').Figure} */
export default {
  id: 'plain',
  label: 'Plain figure',
  dims: { thigh: 15, shin: 15, hipW: 3.5, torso: 24, shoulderW: 7, shoulderDrop: 3, upper: 11, fore: 10, neck: 3 },
  idle: {},
  steps: [
    { a1: 90, a2: 90 },
    { a1: 150, a2: 150 },
    { a1: 45, e1: 60, a2: 45, e2: 60 }
  ],
  air: { l1: 25, k1: -30, l2: 20, k2: 25 },

  draw(ctx, pose, body, info) {
    const color = info.color;
    for (const arm of body.arms) {
      limb(ctx, arm.root, arm.elbow, 5, color);
      limb(ctx, arm.elbow, arm.hand, 5, color);
    }
    for (const leg of body.legs) {
      limb(ctx, leg.hip, leg.knee, 6, color);
      limb(ctx, leg.knee, leg.foot, 6, color);
    }
    limb(ctx, body.hip, body.shoulder, 14, color);
    const r = 8;
    const a = body.headAngle * Math.PI / 180;
    dot(ctx, body.neck.x + Math.sin(a) * r, body.neck.y - Math.cos(a) * r, r, color);
  }
};
