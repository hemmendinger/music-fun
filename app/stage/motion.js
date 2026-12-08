// @ts-check
// How one group of dancers moves over time: hops between places, the step
// poses, the bob on the beat, reactions and routines. Everything is worked
// out from the moves and beats it was given and the time asked about, so the
// same moves, beats and time always give the same answer.

import { makePose, mixPose, addPose } from './pose.js';

/** @typedef {import('./pose.js').Pose} Pose */
/** @typedef {import('./figures/index.js').Figure} Figure */
/** @typedef {{ x: number, y: number }} Point */

export const HOP_MS = 90;          // one hop
export const WRAP_MS = 150;        // off one end of the lane and on at the other
export const HOP_HIGH = 14;        // hop height in stage units at scale 1
export const HOP_LOW = 7;          // when moves come in quick succession
export const IDLE_MS = 1500;       // settle into the idle pose after this long without a move
const IDLE_BLEND_MS = 400;
const POSE_BLEND_MS = 60;
const LAND_MS = 120;
const LAND_SQUASH = 0.08;
const CUT_MS = 120;                // an interrupted reaction or routine fades out over this
const WAVE_GAP = 110;              // wave: from one dancer to the next
export const BOB_MS = 380;         // a bob on the beat: over to one side and back
export const BOB_GAP_MS = 300;     // a beat only bobs a group that has stood still for this long
const BOB_OUT = 0.3;               // the share of a bob spent going over
const BEATS_KEPT = 8;

/** Length of each reaction and routine; for the wave, the part one dancer does. */
export const ACTION_MS = { stumble: 350, fall: 900, shake: 300, cheer: 700, spin: 600, wave: 450 };

/** How long an action lasts for the whole group. */
export function actionLength(name, size) {
  const own = ACTION_MS[name] || 0;
  return name === 'wave' ? own + (size - 1) * WAVE_GAP : own;
}

const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
const easeOut = (u) => 1 - Math.pow(1 - u, 3);
const easeInOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/**
 * One dancer's current hop.
 * @typedef {object} Hop
 * @property {Point} from
 * @property {Point} to
 * @property {number} start
 * @property {number} dur
 * @property {number} high       Height of the arc.
 * @property {number} startLift  Height it was at when this hop took over from another.
 * @property {Point | null} exit  Where a wrapping dancer leaves the lane.
 * @property {Point | null} enter Where it comes back on.
 * @property {boolean} posed     False for a hop that does not change the pose, as in the finale's walk-on.
 */

/**
 * @typedef {object} Action
 * @property {string} name
 * @property {number} start
 * @property {number} cutAt   When something newer took over.
 */

/**
 * What one dancer looks like at one moment.
 * @typedef {object} DancerFrame
 * @property {number} x
 * @property {number} y       Feet, on the step or path.
 * @property {number} lift    Height above it, in stage units at scale 1.
 * @property {number} alpha
 * @property {number} facing  1 right, -1 left.
 * @property {Pose} pose
 */

/**
 * The options of one move.
 * @typedef {object} MoveOptions
 * @property {boolean} [quick]
 * @property {number} [facing]
 * @property {(Point | null)[]} [exits]   Per dancer, for wrapping dancers.
 * @property {(Point | null)[]} [enters]
 * @property {number} [dur]
 * @property {number} [high]
 * @property {boolean} [posed]            Default true: the move advances the step pose.
 * @property {number} [stagger]           Each dancer sets off this many milliseconds after the one in front.
 */

/**
 * @param {Figure} figure
 * @param {number} size
 */
export function createGroupMotion(figure, size) {
  const idle = makePose(figure.idle);
  const steps = figure.steps.length ? figure.steps.map((part) => makePose(figure.idle, part)) : [idle];
  const air = figure.air || { l1: 25, k1: -30, l2: 20, k2: 25 };
  const hopScale = figure.hop || 1;
  const landSquash = figure.land === undefined ? LAND_SQUASH : figure.land;
  const blendMs = figure.blendMs || POSE_BLEND_MS;

  /** @type {Hop[]} */
  const hops = [];
  for (let k = 0; k < size; k++) {
    hops.push({ from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, start: -Infinity, dur: HOP_MS, high: 0, startLift: 0, exit: null, enter: null, posed: true });
  }
  let facing = 1;
  let poseIndex = -1;
  let prevPose = idle;
  let poseAt = -Infinity;
  let lastMoveAt = -Infinity;
  let moveBefore = -Infinity;      // the move before the last one
  /** @type {number[]} The latest beats, oldest first. */
  let beats = [];
  /** @type {Action[]} */
  let actions = [];

  /** Where a dancer is on its hop, without reactions or routines. */
  function placeAt(k, t) {
    const hop = hops[k];
    const u = clamp01((t - hop.start) / hop.dur);
    const lift = hop.startLift * (1 - u) + hop.high * 4 * u * (1 - u);
    if (u >= 1) return { x: hop.to.x, y: hop.to.y, lift: 0, alpha: 1, u };
    if (hop.exit && hop.enter) {
      // Up and off the end, then down onto the other end, fading out and back in.
      if (u < 0.5) {
        const v = easeOut(u * 2);
        return { x: hop.from.x + (hop.exit.x - hop.from.x) * v, y: hop.from.y + (hop.exit.y - hop.from.y) * v, lift, alpha: 1 - clamp01((u - 0.25) / 0.25), u };
      }
      const v = easeOut((u - 0.5) * 2);
      return { x: hop.enter.x + (hop.to.x - hop.enter.x) * v, y: hop.enter.y + (hop.to.y - hop.enter.y) * v, lift, alpha: clamp01((u - 0.5) / 0.25), u };
    }
    const v = easeOut(u);
    return { x: hop.from.x + (hop.to.x - hop.from.x) * v, y: hop.from.y + (hop.to.y - hop.from.y) * v, lift, alpha: 1, u };
  }

  /** The step or idle pose, before hops, reactions and routines. */
  function basePose(t) {
    const pose = makePose(prevPose);
    const target = poseIndex < 0 ? idle : steps[poseIndex % steps.length];
    mixPose(pose, target, (t - poseAt) / blendMs);
    mixPose(pose, idle, (t - lastMoveAt - IDLE_MS) / IDLE_BLEND_MS);
    return pose;
  }

  /**
   * How far over the group is in a bob on the beat, 0 to 1. Only a beat that
   * falls between moves counts: one that comes while the group is still moving
   * is let go, and a move that comes in the middle of a bob cuts it short.
   */
  function bobAt(t) {
    if (!figure.bob) return 0;
    let i = beats.length - 1;
    while (i >= 0 && beats[i] > t) i--;
    if (i < 0) return 0;
    const at = beats[i];
    const interrupted = at < lastMoveAt;
    const stoodSince = interrupted ? moveBefore : lastMoveAt;
    if (at - stoodSince < BOB_GAP_MS) return 0;
    // A fast beat gets a shorter bob, so that one is over before the next begins.
    const dur = i > 0 ? Math.min(BOB_MS, (at - beats[i - 1]) * 0.9) : BOB_MS;
    const u = (t - at) / dur;
    if (u >= 1) return 0;
    const over = u < BOB_OUT ? easeOut(u / BOB_OUT) : 1 - easeInOut((u - BOB_OUT) / (1 - BOB_OUT));
    return interrupted ? over * (1 - clamp01((t - lastMoveAt) / CUT_MS)) : over;
  }

  function cutActions(t) {
    actions = actions.filter((a) => t < a.start + actionLength(a.name, size) && t < a.cutAt + CUT_MS);
    for (const a of actions) a.cutAt = Math.min(a.cutAt, t);
  }

  return {
    size,
    figure,

    /**
     * Stands every dancer at its place at once, in the idle pose.
     * @param {Point[]} spots
     * @param {number} [face]
     */
    place(spots, face) {
      spots.forEach((spot, k) => {
        const hop = hops[k];
        hop.from = { ...spot };
        hop.to = { ...spot };
        hop.start = -Infinity;
        hop.exit = null;
        hop.enter = null;
        hop.startLift = 0;
      });
      if (face) facing = face;
      poseIndex = -1;
      prevPose = idle;
      poseAt = -Infinity;
      lastMoveAt = -Infinity;
      moveBefore = -Infinity;
      actions = [];
    },

    /**
     * Every dancer hops from where it is now to its new place.
     * @param {Point[]} targets
     * @param {number} t
     * @param {MoveOptions} [options]
     */
    move(targets, t, options = {}) {
      const posed = options.posed !== false;
      targets.forEach((to, k) => {
        const start = t + k * (options.stagger || 0);
        const now = placeAt(k, start);
        const hop = hops[k];
        const wrapping = options.exits && options.exits[k] && options.enters && options.enters[k];
        hop.from = { x: now.x, y: now.y };
        hop.to = { ...to };
        hop.startLift = now.alpha < 1 ? 0 : now.lift;
        hop.start = start;
        hop.dur = options.dur || (wrapping ? WRAP_MS : HOP_MS);
        hop.high = (options.high || (options.quick ? HOP_LOW : HOP_HIGH)) * hopScale;
        hop.exit = wrapping ? /** @type {Point} */ (options.exits[k]) : null;
        hop.enter = wrapping ? /** @type {Point} */ (options.enters[k]) : null;
        hop.posed = posed;
      });
      if (options.facing) facing = options.facing;
      if (posed) {
        prevPose = basePose(t);
        poseIndex += 1;
        poseAt = t;
        moveBefore = lastMoveAt;
        lastMoveAt = t;
        cutActions(t);
      }
    },

    /**
     * A beat of the music. Figures with a bob make it on the beats that fall between their moves.
     * @param {number} t
     */
    beat(t) {
      if (!Number.isFinite(t) || (beats.length && t <= beats[beats.length - 1])) return;
      beats.push(t);
      if (beats.length > BEATS_KEPT) beats.shift();
    },

    /**
     * Starts a reaction or a routine.
     * @param {string} name
     * @param {number} t
     */
    act(name, t) {
      if (!ACTION_MS[name]) return;
      cutActions(t);
      actions.push({ name, start: t, cutAt: Infinity });
    },

    /** Where the group's dancers are headed, ignoring the hop in progress. */
    targets() {
      return hops.map((hop) => ({ ...hop.to }));
    },

    /**
     * Where the dancers are at a moment, without lift.
     * @param {number} t
     */
    places(t) {
      return hops.map((hop, k) => placeAt(k, t));
    },

    /**
     * One dancer at one moment.
     * @param {number} k
     * @param {number} t
     * @returns {DancerFrame}
     */
    sample(k, t) {
      const place = placeAt(k, t);
      const hop = hops[k];
      const pose = basePose(t);
      // A slow sway while standing, a little different for each dancer
      const rest = clamp01((t - lastMoveAt - IDLE_MS) / IDLE_BLEND_MS);
      pose.lean += Math.sin(t / 650 + k * 0.9) * 1.5 * rest;
      pose.a1 += Math.sin(t / 520 + k) * 3 * rest;
      pose.a2 += Math.sin(t / 560 + k + 1) * 3 * rest;

      let lift = place.lift;
      if (place.u > 0 && place.u < 1 && hop.posed) mixPose(pose, air, Math.sin(Math.PI * place.u) * 0.9);
      const landed = (t - hop.start - hop.dur) / LAND_MS;
      if (landed >= 0 && landed < 1 && hop.posed) pose.squash *= 1 - landSquash * Math.sin(Math.PI * landed);
      if (figure.style) figure.style(pose, t - lastMoveAt, t, k);
      addPose(pose, figure.bob, bobAt(t));

      let dx = 0;
      for (const action of actions) {
        const cut = 1 - clamp01((t - action.cutAt) / CUT_MS);
        if (cut <= 0) continue;
        const start = action.start + (action.name === 'wave' ? k * WAVE_GAP : 0);
        const u = (t - start) / ACTION_MS[action.name];
        if (u < 0 || u >= 1) continue;
        const effect = ACTIONS[action.name](u);
        for (const [part, weight] of effect.mix) mixPose(pose, part, weight * cut);
        if (effect.add) addPose(pose, effect.add, cut);
        lift = Math.max(lift, (effect.lift || 0) * cut);
        dx += (effect.dx || 0) * cut;
      }
      return { x: place.x + dx * facing, y: place.y, lift, alpha: place.alpha, facing, pose };
    }
  };
}

/**
 * @typedef {object} Effect
 * @property {[Partial<Pose>, number][]} mix   Poses to move towards, and how far.
 * @property {Partial<Pose>} [add]             Amounts to add.
 * @property {number} [lift]
 * @property {number} [dx]                     Forwards, in the facing direction.
 */

/** @type {Record<string, (u: number) => Effect>} */
const ACTIONS = {
  // A lurch forwards, arms flung out, and a recovery.
  stumble(u) {
    const e = u < 0.3 ? easeOut(u / 0.3) : 1 - easeInOut((u - 0.3) / 0.7);
    return {
      mix: [[{ a1: 135, e1: 25, a2: 55, e2: -20, l1: 32, k1: -30, l2: -8, k2: 10 }, e]],
      add: { lean: 24 * e, head: 18 * e },
      dx: 9 * e
    };
  },

  // Down on the seat with knees up, so the feet stay on the dancer's own step, a bump, and back up.
  fall(u) {
    const e = u < 0.22 ? easeInOut(u / 0.22) : u < 0.6 ? 1 : 1 - easeInOut((u - 0.6) / 0.4);
    const bump = u > 0.2 && u < 0.36 ? Math.sin(Math.PI * (u - 0.2) / 0.16) : 0;
    return {
      mix: [[{ l1: 112, k1: -95, l2: -104, k2: 86, a1: 55, e1: 35, a2: 70, e2: 30, lean: -16, head: -14, spin: 0 }, e]],
      add: { squash: -0.08 * bump, head: 10 * bump }
    };
  },

  // A shake of the head.
  shake(u) {
    const wobble = Math.sin(u * Math.PI * 5) * Math.sin(Math.PI * u);
    return { mix: [], add: { head: 16 * wobble, lean: 2.5 * wobble } };
  },

  // Crouch, jump with arms up, land.
  cheer(u) {
    const arms = u < 0.25 ? easeOut(u / 0.25) : u < 0.85 ? 1 : 1 - (u - 0.85) / 0.15;
    const crouch = u < 0.18 ? easeOut(u / 0.18) : u < 0.28 ? 1 - (u - 0.18) / 0.1
      : u > 0.78 && u < 0.95 ? 0.7 * Math.sin(Math.PI * (u - 0.78) / 0.17) : 0;
    const air = u > 0.24 && u < 0.78 ? Math.sin(Math.PI * (u - 0.24) / 0.54) : 0;
    return {
      mix: [
        [{ a1: 168, e1: 0, a2: 168, e2: 0 }, arms],
        [{ l1: 34, k1: -68, l2: 34, k2: -68, lean: 6 }, crouch],
        [{ l1: 14, k1: -30, l2: 14, k2: -30 }, air * 0.7]
      ],
      lift: 15 * air
    };
  },

  // One full turn on the spot, arms out.
  spin(u) {
    const arms = Math.sin(Math.PI * u);
    return {
      mix: [[{ spin: easeInOut(u) }, 1], [{ a1: 95, e1: 0, a2: 95, e2: 0 }, arms]],
      lift: 5 * arms
    };
  },

  // One dancer's part of the wave: arms up and down again with a little rise.
  wave(u) {
    const e = Math.sin(Math.PI * u);
    return {
      mix: [[{ a1: 170, e1: -10, a2: 150, e2: 10 }, e]],
      add: { lean: -4 * e },
      lift: 6 * e
    };
  }
};
