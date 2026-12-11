// @ts-check
// Every look a group of dancers can have. To add one, write a file like
// catSwimmer.js and add one line to FIGURES below.

import catSwimmer from './catSwimmer.js';
import giraffeAthlete from './giraffeAthlete.js';
import parrotRobot from './parrotRobot.js';
import happyRobot from './happyRobot.js';
import dinoSkeleton from './dinoSkeleton.js';
import jackalMummy from './jackalMummy.js';
import plain from './plain.js';

/** @typedef {import('../pose.js').Pose} Pose */
/** @typedef {import('../pose.js').Body} Body */
/** @typedef {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D} Ctx */

/**
 * What a figure gets besides its pose.
 * @typedef {object} DrawInfo
 * @property {number} mirror  -1 when the figure is being drawn flipped, so that writing can be flipped back.
 * @property {number} index   Place in the line, 0 for the leading dancer.
 * @property {number} t       The time being drawn, in milliseconds, for things that flutter.
 * @property {string} color   The group's colour.
 */

/**
 * A look for a group of dancers. A figure is drawn facing right with its feet
 * at (0, 0), at scale 1 for five lanes; it must stay within about 84 units tall
 * standing so that a hop with raised arms still clears the lane above.
 * @typedef {object} Figure
 * @property {string} id
 * @property {string} label                     Plain words, for people.
 * @property {import('../pose.js').Dims} dims
 * @property {Partial<Pose>} idle               After about 1.5 seconds without a move.
 * @property {Partial<Pose>[]} steps            One per move, taken in turn: the figure's dancing style.
 * @property {Partial<Pose>} [air]              Mixed in while in the air.
 * @property {Partial<Pose>} [bob]              Added on each beat that falls between moves, and taken away again before the next.
 * @property {number} [hop]                     Hop height, 1 as usual.
 * @property {number} [land]                    How much a landing squashes, 0.08 as usual.
 * @property {number} [blendMs]                 Time to change from one step pose to the next, 60 as usual.
 * @property {(pose: Pose, since: number, t: number, index: number) => void} [style]
 *   A personal touch, changing the pose in place. `since` is the time since the last move.
 * @property {(ctx: Ctx, pose: Pose, body: Body, info: DrawInfo) => void} draw
 */

/** @type {Record<string, Figure>} */
export const FIGURES = {
  catSwimmer,
  giraffeAthlete,
  parrotRobot,
  happyRobot,
  dinoSkeleton,
  jackalMummy
};

export const PLAIN = plain;

const warned = new Set();

/**
 * The figure with this name, or the plain one with a warning the first time.
 * @param {string} name
 * @returns {Figure}
 */
export function findFigure(name) {
  if (Object.prototype.hasOwnProperty.call(FIGURES, name)) return FIGURES[name];
  if (!warned.has(name)) {
    warned.add(name);
    console.warn('The stage has no figure called "' + name + '", so a plain figure stands in for it.');
  }
  return PLAIN;
}
