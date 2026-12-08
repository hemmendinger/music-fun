// @ts-check
// Where things stand on the stage: the lanes, their steps, and the shared path
// of the finale. Pure arithmetic, so tests can check it without drawing.

/** @typedef {import('../types.js').StepLimits} StepLimits */

export const STAGE_W = 1280;
export const STAGE_H = 720;
export const STEP_COUNT = 12;
export const STEP_W = 96;
export const STEP_X0 = (STAGE_W - STEP_COUNT * STEP_W) / 2;   // left edge of step 0

// Sizes at figure scale 1, which is the scale for five lanes. Every dancer,
// even mid-hop with raised arms, stays below LANE_GAP - LANE_THICK - 2.
export const LANE_GAP = 118;     // from one lane up to the next
export const STEP_RISE = 10;     // from one step up to the next; less than LANE_GAP / 11, so lanes never cross
export const LANE_THICK = 10;    // depth of the stepped ribbon
export const CLEARANCE = LANE_GAP - LANE_THICK - 2;
const MAX_SCALE = 1.35;

export const MIN_SIZE = 1;
export const MAX_SIZE = 6;
export const DEFAULT_SIZE = 4;

/** @param {number} n @param {number} count */
export function wrapIndex(n, count) {
  return ((n % count) + count) % count;
}

/** @param {number | undefined} size */
export function groupSize(size) {
  if (typeof size !== 'number' || !Number.isFinite(size)) return DEFAULT_SIZE;
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size)));
}

/**
 * Limits on a lane for a group of this size. Home is a little below the middle
 * of what the leader can reach, so a tune has room to travel both ways.
 * @param {number} size
 * @returns {StepLimits}
 */
export function laneLimits(size) {
  const min = size - 1;
  const max = STEP_COUNT - 1;
  return { count: STEP_COUNT, min, max, home: min + Math.floor((max - min) * 0.4) };
}

/**
 * @typedef {object} Layout
 * @property {number} lanes        Number of lanes.
 * @property {number} scale        Figure scale; 1 for five lanes.
 * @property {number} gap          Lane spacing in stage units.
 * @property {number} rise
 * @property {number} thick
 * @property {number} baseY        Tread height of step 0 on the front lane.
 * @property {{ x: number, y: number }[]} path   Feet positions on the finale path, evenly spaced.
 * @property {number[]} pathHomes  Leader's home on the path, per lane.
 * @property {{ cx: number, cy: number, rx: number, ry: number }} oval   The finale path's shape.
 */

/**
 * @param {number[]} sizes  Group sizes, front lane first.
 * @returns {Layout}
 */
export function makeLayout(sizes) {
  const lanes = Math.max(1, sizes.length);
  const scale = Math.min(MAX_SCALE, (STAGE_H - 20) / (lanes * LANE_GAP + (STEP_COUNT - 1) * STEP_RISE));
  const gap = LANE_GAP * scale;
  const rise = STEP_RISE * scale;
  const thick = LANE_THICK * scale;
  // The block of lanes, with one lane gap of headroom above the top lane, sits in the middle.
  const height = lanes * gap + (STEP_COUNT - 1) * rise + thick;
  const baseY = (STAGE_H - height) / 2 + lanes * gap + (STEP_COUNT - 1) * rise;
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const count = Math.max(36, total + 2 * lanes);
  const oval = { cx: STAGE_W / 2, cy: 405, rx: 530, ry: 225 };
  const path = ovalPoints(oval, count);
  const pathHomes = sizes.map((size, i) => wrapIndex(Math.round(i * count / lanes) + size - 1, count));
  return { lanes, scale, gap, rise, thick, baseY, path, pathHomes, oval };
}

/**
 * Feet position of a dancer on a lane's step.
 * @param {Layout} layout
 * @param {number} lane
 * @param {number} step
 */
export function laneSpot(layout, lane, step) {
  return {
    x: STEP_X0 + (step + 0.5) * STEP_W,
    y: layout.baseY - lane * layout.gap - step * layout.rise
  };
}

/** Tread height of a step on a lane, at the step's left edge. */
export function treadY(layout, lane, step) {
  return layout.baseY - lane * layout.gap - step * layout.rise;
}

/**
 * Limits on the finale path for the group on this lane.
 * @param {Layout} layout
 * @param {number} lane
 * @returns {StepLimits}
 */
export function pathLimits(layout, lane) {
  const count = layout.path.length;
  return { count, min: 0, max: count - 1, home: layout.pathHomes[lane] || 0 };
}

/** Which way a dancer faces when walking forwards at this place on the path. */
export function pathFacing(layout, position) {
  const count = layout.path.length;
  const a = layout.path[wrapIndex(position - 1, count)];
  const b = layout.path[wrapIndex(position + 1, count)];
  return b.x >= a.x ? 1 : -1;
}

// Points evenly spaced by distance along an oval, starting at the bottom middle
// and going right, which is clockwise on screen.
function ovalPoints(oval, count) {
  const fine = 2000;
  const points = [];
  const lengths = [0];
  for (let i = 0; i <= fine; i++) {
    const phi = Math.PI / 2 - (2 * Math.PI * i) / fine;
    points.push({ x: oval.cx + oval.rx * Math.cos(phi), y: oval.cy + oval.ry * Math.sin(phi) });
    if (i > 0) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const total = lengths[fine];
  const result = [];
  let j = 0;
  for (let p = 0; p < count; p++) {
    const want = (total * p) / count;
    while (lengths[j + 1] < want) j++;
    const u = (want - lengths[j]) / (lengths[j + 1] - lengths[j] || 1);
    result.push({
      x: points[j].x + (points[j + 1].x - points[j].x) * u,
      y: points[j].y + (points[j + 1].y - points[j].y) * u
    });
  }
  return result;
}
