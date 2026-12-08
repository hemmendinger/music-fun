// @ts-check
// The pose model that every figure shares, so that every move, reaction and
// routine works for every figure.
//
// Figures are drawn facing right, with their feet at (0, 0) and y going down
// the screen as usual, so "up" is negative y. The stage mirrors a figure that
// faces left. Side 1 is the side the figure faces, side 2 the other one.

/**
 * All angles are in degrees. Arm and leg angles start from straight down and
 * turn outwards on their own side; a negative angle crosses in front of the body.
 * A bend turns the lower half of the limb further the same way.
 * @typedef {object} Pose
 * @property {number} lean    Body tilt from upright; positive leans towards the facing side.
 * @property {number} head    Head tilt; positive tips the nose down.
 * @property {number} a1      Arm on side 1.
 * @property {number} e1      Elbow bend on side 1.
 * @property {number} a2
 * @property {number} e2
 * @property {number} l1      Leg on side 1.
 * @property {number} k1      Knee bend on side 1.
 * @property {number} l2
 * @property {number} k2
 * @property {number} squash  1 as built; less is squashed down, more is stretched up.
 * @property {number} spin    Turns about the upright axis: 0.5 is facing the other way.
 * @property {number} jaw     0 shut, 1 wide open.
 * @property {number} tail    Swing of a tail or trailing parts, in degrees.
 */

/**
 * Body proportions, in stage units at scale 1.
 * @typedef {object} Dims
 * @property {number} thigh
 * @property {number} shin
 * @property {number} hipW          Half the distance between the hips.
 * @property {number} torso         Hip to shoulders.
 * @property {number} shoulderW     Half the distance between the shoulders.
 * @property {number} shoulderDrop  How far below the top of the torso the arms hang from.
 * @property {number} upper         Upper arm.
 * @property {number} fore          Forearm.
 * @property {number} neck
 * @property {number} [seat]        Lowest the hips can go, for sitting down.
 * @property {number} [neckTilt]    Forward tilt of the neck, in degrees.
 */

/** @typedef {{ x: number, y: number }} Point */

/**
 * Where the joints are for a pose.
 * @typedef {object} Body
 * @property {Point} hip
 * @property {Point} shoulder   Top middle of the torso.
 * @property {Point} neck       Top of the neck, where the head sits.
 * @property {number} lean
 * @property {number} headAngle
 * @property {{ hip: Point, knee: Point, foot: Point }[]} legs   Side 1 first.
 * @property {{ root: Point, elbow: Point, hand: Point }[]} arms
 */

/** @type {Readonly<Pose>} */
export const NEUTRAL = Object.freeze({
  lean: 0, head: 0,
  a1: 8, e1: 0, a2: 8, e2: 0,
  l1: 3, k1: 0, l2: 3, k2: 0,
  squash: 1, spin: 0, jaw: 0, tail: 0
});

export const POSE_KEYS = /** @type {(keyof Pose)[]} */ (Object.keys(NEUTRAL));

/**
 * A full pose: the neutral one with these parts laid over it in turn.
 * @param {...(Partial<Pose> | undefined)} parts
 * @returns {Pose}
 */
export function makePose(...parts) {
  const pose = { ...NEUTRAL };
  for (const part of parts) if (part) Object.assign(pose, part);
  return pose;
}

/**
 * Moves a pose part of the way towards the values in `part`. Changes `pose`.
 * @param {Pose} pose
 * @param {Partial<Pose> | undefined} part
 * @param {number} weight  0 leaves it, 1 takes the part's values.
 */
export function mixPose(pose, part, weight) {
  if (!part || !(weight > 0)) return pose;
  const w = Math.min(1, weight);
  for (const key of /** @type {(keyof Pose)[]} */ (Object.keys(part))) {
    const value = part[key];
    if (typeof value === 'number') pose[key] += (value - pose[key]) * w;
  }
  return pose;
}

/**
 * Adds `part` times `weight` to a pose. Changes `pose`.
 * @param {Pose} pose
 * @param {Partial<Pose> | undefined} part
 * @param {number} weight
 */
export function addPose(pose, part, weight) {
  if (!part || !weight) return pose;
  for (const key of /** @type {(keyof Pose)[]} */ (Object.keys(part))) {
    const value = part[key];
    if (typeof value === 'number') pose[key] += value * weight;
  }
  return pose;
}

const RAD = Math.PI / 180;

/** Turns a vector by some degrees, clockwise on screen. */
export function turn(x, y, degrees) {
  const c = Math.cos(degrees * RAD);
  const s = Math.sin(degrees * RAD);
  return { x: x * c - y * s, y: x * s + y * c };
}

/** A point some way from another, in a direction given as degrees clockwise from straight up. */
export function towards(from, degrees, distance) {
  const v = turn(0, -distance, degrees);
  return { x: from.x + v.x, y: from.y + v.y };
}

/**
 * Works out the joints for a pose. The figure stands on its lowest foot, so
 * nobody floats: bent knees lower the hips, legs stuck out in front sit it down.
 * @param {Pose} pose
 * @param {Dims} d
 * @returns {Body}
 */
export function rig(pose, d) {
  const legs = [[1, pose.l1, pose.k1], [-1, pose.l2, pose.k2]].map(([side, angle, bend]) => {
    const hip = { x: side * d.hipW, y: 0 };
    const knee = { x: hip.x + side * Math.sin(angle * RAD) * d.thigh, y: Math.cos(angle * RAD) * d.thigh };
    const foot = {
      x: knee.x + side * Math.sin((angle + bend) * RAD) * d.shin,
      y: knee.y + Math.cos((angle + bend) * RAD) * d.shin
    };
    return { hip, knee, foot };
  });
  const hipHeight = Math.max(legs[0].foot.y, legs[1].foot.y, d.seat || 3);
  for (const leg of legs) {
    leg.hip.y -= hipHeight;
    leg.knee.y -= hipHeight;
    leg.foot.y -= hipHeight;
  }
  const hip = { x: 0, y: -hipHeight };
  const shoulder = towards(hip, pose.lean, d.torso);
  const root = towards(shoulder, pose.lean + 180, d.shoulderDrop);
  const arms = [[1, pose.a1, pose.e1], [-1, pose.a2, pose.e2]].map(([side, angle, bend]) => {
    const across = turn(side * d.shoulderW, 0, pose.lean);
    const start = { x: root.x + across.x, y: root.y + across.y };
    const upper = turn(side * Math.sin(angle * RAD) * d.upper, Math.cos(angle * RAD) * d.upper, pose.lean);
    const elbow = { x: start.x + upper.x, y: start.y + upper.y };
    const fore = turn(side * Math.sin((angle + bend) * RAD) * d.fore, Math.cos((angle + bend) * RAD) * d.fore, pose.lean);
    return { root: start, elbow, hand: { x: elbow.x + fore.x, y: elbow.y + fore.y } };
  });
  const neck = towards(shoulder, pose.lean + (d.neckTilt || 0) + pose.head * 0.4, d.neck);
  return { hip, shoulder, neck, lean: pose.lean, headAngle: pose.lean + pose.head, legs, arms };
}
