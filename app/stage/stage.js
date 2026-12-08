// @ts-check
// The stage: lanes of steps, groups of dancers, the lamp wall, the camera and
// the finale, all drawn on one canvas.
//
// draw(nowMs) is the only function that draws, and the picture depends only on
// the calls made so far and on nowMs. Calls that carry a time are kept until
// that time comes, so they may be dated a little in the future.

import { REACTIONS, ROUTINES } from '../names.js';
import {
  STAGE_W, STAGE_H, STEP_COUNT, STEP_W, STEP_X0,
  groupSize, laneLimits, makeLayout, laneSpot, treadY, pathLimits, pathFacing, wrapIndex
} from './layout.js';
import { createGroupMotion } from './motion.js';
import { drawDancer } from './dancer.js';
import { createLamps } from './lamps.js';
import { findFigure } from './figures/index.js';

/** @typedef {import('../types.js').Stage} Stage */
/** @typedef {import('../types.js').Group} Group */
/** @typedef {import('../types.js').Move} Move */
/** @typedef {import('../types.js').StepLimits} StepLimits */
/** @typedef {import('./motion.js').DancerFrame} DancerFrame */
/** @typedef {{ x: number, y: number }} Point */

const BG = '#0f1115';
const CAMERA_MS = 400;
const ANCHOR_MS = 380;           // the camera's view of a group glides this long after each move
const FINALE_MS = 1000;          // everyone is on the path, or back on the lanes, after about this long
const FINALE_HOP_MS = 480;       // one group's walk-on
const FINALE_HOP_HIGH = 46;
const FINALE_STAGGER_MS = 45;    // within a group, one dancer after another
const FIGURE_MIDDLE = 42;        // half a figure's height, for centring the camera and the lamp patch
const MAX_LEAD_MS = 2000;        // calls dated further ahead than this are brought forward

/**
 * @typedef {object} GroupState
 * @property {Group} def
 * @property {string} id
 * @property {number} lane
 * @property {number} size
 * @property {string} color
 * @property {string} rgb        "r, g, b"
 * @property {import('./figures/index.js').Figure} figure
 * @property {ReturnType<typeof createGroupMotion>} motion
 * @property {number[]} positions   Step, or place on the finale path, per dancer.
 * @property {boolean} onPath
 * @property {{ selected: boolean, looping: boolean, resting: boolean }} state
 * @property {{ from: Point, to: Point, start: number }} anchor   A slow-moving centre, for the camera.
 * @property {number} lastAt     Time of the last event applied to this group.
 * @property {Path2D} ribbon
 * @property {Path2D} edge
 */

/**
 * @typedef {object} StageEvent
 * @property {number} time
 * @property {number} seq
 * @property {string} type
 * @property {string} [groupId]
 * @property {any} [data]
 * @property {boolean} [onPath]   Whether the finale was on when the call was made.
 */

/**
 * @param {HTMLCanvasElement | OffscreenCanvas} canvas
 * @param {{ pixelRatio?: number }} [options]
 * @returns {Stage & { peek: (groupId: string, nowMs: number) => DancerFrame[] }}
 */
export function createStage(canvas, options = {}) {
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const lamps = createLamps();

  /** @type {GroupState[]} */
  let groups = [];
  /** @type {Map<string, GroupState>} */
  let byId = new Map();
  let layout = makeLayout([]);
  /** @type {StageEvent[]} */
  let queue = [];
  let sorted = true;
  let seq = 0;
  let finaleCalled = false;
  let finale = { on: false, at: -Infinity };
  /** @type {{ mode: 'wide' | 'follow', id: string | null, from: { cx: number, cy: number, zoom: number } | null, start: number }} */
  let camera = { mode: 'wide', id: null, from: null, start: -Infinity };
  /** @type {number | null} */
  let lastDrawMs = null;
  let latestMs = -Infinity;
  let raf = 0;
  const warned = new Set();

  function warnOnce(key, text) {
    if (warned.has(key)) return;
    warned.add(key);
    console.warn(text);
  }

  // ---------- Groups ----------

  /** @param {string} id */
  function groupFor(id) {
    const g = byId.get(id);
    if (!g) warnOnce('group:' + id, 'The stage has no group called "' + id + '".');
    return g;
  }

  /** @param {GroupState} g @param {number} pos @param {boolean} onPath */
  function spotFor(g, pos, onPath) {
    return onPath ? { ...layout.path[pos] } : laneSpot(layout, g.lane, pos);
  }

  /** @param {GroupState} g @param {number} lead @param {boolean} onPath */
  function linePositions(g, lead, onPath) {
    const count = onPath ? layout.path.length : STEP_COUNT;
    const positions = [];
    for (let k = 0; k < g.size; k++) positions.push(wrapIndex(lead - k, count));
    return positions;
  }

  /** @param {Point[]} spots */
  function middleOf(spots) {
    const x = spots.reduce((sum, p) => sum + p.x, 0) / spots.length;
    const y = spots.reduce((sum, p) => sum + p.y, 0) / spots.length;
    return { x, y: y - FIGURE_MIDDLE * layout.scale };
  }

  /** @param {GroupState} g @param {number} t */
  function anchorAt(g, t) {
    const a = g.anchor;
    const u = ease(clamp01((t - a.start) / ANCHOR_MS));
    return { x: a.from.x + (a.to.x - a.from.x) * u, y: a.from.y + (a.to.y - a.from.y) * u };
  }

  /** @param {GroupState} g @param {number} t @param {Point} to */
  function moveAnchor(g, t, to) {
    g.anchor = { from: anchorAt(g, t), to, start: t };
  }

  /** Stands a group on its places at once. */
  function standAt(g, lead, onPath) {
    g.onPath = onPath;
    g.positions = linePositions(g, lead, onPath);
    const spots = g.positions.map((p) => spotFor(g, p, onPath));
    g.motion.place(spots, onPath ? pathFacing(layout, lead) : 1);
    const middle = middleOf(spots);
    g.anchor = { from: middle, to: middle, start: -Infinity };
  }

  /** @param {Group[]} list */
  function setGroups(list) {
    const defs = Array.isArray(list) ? list : [];
    const sizes = defs.map((def) => groupSize(def.size));
    layout = makeLayout(sizes);
    groups = defs.map((def, lane) => {
      const figure = findFigure(def.figure);
      const g = /** @type {GroupState} */ ({
        def,
        id: def.id,
        lane,
        size: sizes[lane],
        color: def.color,
        rgb: rgbOf(def.color),
        figure,
        motion: createGroupMotion(figure, sizes[lane]),
        positions: [],
        onPath: false,
        state: { selected: false, looping: false, resting: false },
        anchor: { from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, start: -Infinity },
        lastAt: -Infinity,
        ...lanePaths(lane)
      });
      standAt(g, laneLimits(g.size).home, false);
      return g;
    });
    byId = new Map(groups.map((g) => [g.id, g]));
    queue = [];
    lamps.clear();
    finaleCalled = false;
    finale = { on: false, at: -Infinity };
    if (camera.mode === 'follow' && (!camera.id || !byId.has(camera.id))) {
      camera = { mode: 'wide', id: null, from: null, start: -Infinity };
    }
  }

  /** @param {string} groupId @returns {StepLimits} */
  function limits(groupId) {
    const g = byId.get(groupId);
    if (!g) throw new Error('The stage has no group called "' + groupId + '".');
    return finaleCalled ? pathLimits(layout, g.lane) : laneLimits(g.size);
  }

  // ---------- Timed calls ----------

  /** @param {StageEvent} event */
  function schedule(event) {
    if (!Number.isFinite(event.time)) return;
    if (latestMs > -Infinity && event.time > latestMs + MAX_LEAD_MS) event.time = latestMs + MAX_LEAD_MS;
    queue.push(event);
    sorted = false;
  }

  /** Applies every call whose time has come, in time order. */
  function applyDue(now) {
    if (now > latestMs) latestMs = now;
    if (!queue.length) return;
    if (!sorted) {
      queue.sort((a, b) => a.time - b.time || a.seq - b.seq);
      sorted = true;
    }
    let i = 0;
    while (i < queue.length && queue[i].time <= now) apply(queue[i++]);
    if (i) queue.splice(0, i);
  }

  /** @param {StageEvent} event */
  function apply(event) {
    if (event.type === 'beat') {
      lamps.beat(event.time, !!event.data);
      for (const g of groups) g.motion.beat(event.time);
      return;
    }
    if (event.type === 'finale') return applyFinale(!!event.data, event.time);
    const g = byId.get(event.groupId || '');
    if (!g) return;
    // A call that comes in late still never goes back before what the group already did.
    const t = Math.max(event.time, g.lastAt);
    g.lastAt = t;
    if (event.type === 'step') applyStep(g, event.data, t, !!event.onPath);
    else g.motion.act(event.data, t);
  }

  /** @param {GroupState} g @param {Move} move @param {number} t @param {boolean} onPath */
  function applyStep(g, move, t, onPath) {
    const count = onPath ? layout.path.length : STEP_COUNT;
    const lead = wrapIndex(Math.round(move.toStep), count);
    const positions = linePositions(g, lead, onPath);
    const old = g.onPath === onPath ? g.positions : positions;
    const kind = move.kind;
    const targets = positions.map((p) => spotFor(g, p, onPath));
    /** @type {(Point | null)[]} */
    const exits = [];
    /** @type {(Point | null)[]} */
    const enters = [];
    const top = laneSpot(layout, g.lane, STEP_COUNT - 1);
    const bottom = laneSpot(layout, g.lane, 0);
    const pastTop = { x: top.x + STEP_W * 0.8, y: top.y - layout.rise };
    const pastBottom = { x: bottom.x - STEP_W * 0.8, y: bottom.y + layout.rise };
    positions.forEach((p, k) => {
      const forwards = kind === 'wrap' || kind === 'right' || kind === 'up';
      if (!onPath && forwards && p < old[k]) {
        exits.push(pastTop);
        enters.push(pastBottom);
      } else if (!onPath && kind === 'down' && p > old[k]) {
        exits.push(pastBottom);
        enters.push(pastTop);
      } else {
        exits.push(null);
        enters.push(null);
      }
    });
    let facing = 0;
    if (onPath) {
      if (kind !== 'same' && kind !== 'blocked') facing = pathFacing(layout, lead);
    } else if (kind === 'up' || kind === 'right' || kind === 'wrap') {
      facing = 1;
    } else if (kind === 'down') {
      facing = -1;
    }
    g.motion.move(targets, t, { quick: !!move.quick, facing, exits, enters });
    g.positions = positions;
    g.onPath = onPath;
    const middle = middleOf(targets);
    moveAnchor(g, t, middle);
    const rx = (g.size - 1) * STEP_W * 0.5 + 110;
    lamps.flash(t, middle.x, middle.y, rx, layout.gap * 0.55, g.rgb);
  }

  function applyFinale(on, t) {
    if (on === finale.on) return;
    finale = { on, at: t };
    const n = groups.length;
    const spread = n > 1 ? Math.min(150, (FINALE_MS - FINALE_HOP_MS - 3 * FINALE_STAGGER_MS) / (n - 1)) : 0;
    groups.forEach((g, i) => {
      const start = t + i * spread;
      const lead = on ? layout.pathHomes[i] : laneLimits(g.size).home;
      const positions = linePositions(g, lead, on);
      const targets = positions.map((p) => spotFor(g, p, on));
      const facing = on ? pathFacing(layout, lead) : 1;
      g.motion.move(targets, start, { dur: FINALE_HOP_MS, high: FINALE_HOP_HIGH, facing, posed: false, stagger: FINALE_STAGGER_MS });
      g.positions = positions;
      g.onPath = on;
      g.lastAt = Math.max(g.lastAt, start);
      moveAnchor(g, start, middleOf(targets));
    });
  }

  function finaleLevel(t) {
    const u = clamp01((t - finale.at) / FINALE_MS);
    return finale.on ? u : 1 - u;
  }

  // ---------- Camera ----------

  function cameraTarget(t) {
    const g = camera.mode === 'follow' && camera.id ? byId.get(camera.id) : undefined;
    if (!g) return { cx: STAGE_W / 2, cy: STAGE_H / 2, zoom: 1 };
    const centre = anchorAt(g, t);
    const zoom = Math.min(2.2, Math.max(1.5, STAGE_W / ((g.size - 1) * STEP_W + 380)));
    return keepInside({ cx: centre.x, cy: centre.y, zoom });
  }

  function keepInside(view) {
    const halfW = STAGE_W / 2 / view.zoom;
    const halfH = STAGE_H / 2 / view.zoom;
    return {
      cx: Math.min(STAGE_W - halfW, Math.max(halfW, view.cx)),
      cy: Math.min(STAGE_H - halfH, Math.max(halfH, view.cy)),
      zoom: view.zoom
    };
  }

  function cameraAt(t) {
    const target = cameraTarget(t);
    if (!camera.from) return target;
    const u = ease(clamp01((t - camera.start) / CAMERA_MS));
    const from = camera.from;
    return {
      cx: from.cx + (target.cx - from.cx) * u,
      cy: from.cy + (target.cy - from.cy) * u,
      zoom: from.zoom + (target.zoom - from.zoom) * u
    };
  }

  // ---------- Drawing ----------

  /** Matches the canvas to its displayed size and the screen's pixel density. */
  function fit() {
    const shown = 'clientWidth' in canvas && canvas.isConnected ? canvas.clientWidth : 0;
    if (shown > 0) {
      const ratio = options.pixelRatio || (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) || 1;
      const w = Math.round(shown * ratio);
      const h = Math.round(w * STAGE_H / STAGE_W);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }
    return canvas.width > 0 && canvas.height > 0;
  }

  /** Paths for a lane's stepped ribbon and its top edge, built once per lane. */
  function lanePaths(lane) {
    const ribbon = new Path2D();
    const edge = new Path2D();
    const top = [];
    for (let s = 0; s < STEP_COUNT; s++) {
      const y = treadY(layout, lane, s);
      top.push([STEP_X0 + s * STEP_W, y], [STEP_X0 + (s + 1) * STEP_W, y]);
    }
    top.forEach(([x, y], i) => (i ? edge.lineTo(x, y) : edge.moveTo(x, y)));
    top.forEach(([x, y], i) => (i ? ribbon.lineTo(x, y) : ribbon.moveTo(x, y)));
    for (let i = top.length - 1; i >= 0; i--) ribbon.lineTo(top[i][0], top[i][1] + layout.thick);
    ribbon.closePath();
    return { ribbon, edge };
  }

  /** @param {GroupState} g @param {number} alpha @param {number} beat */
  function drawLane(g, alpha, beat) {
    ctx.save();
    ctx.globalAlpha = alpha * (g.state.resting ? 0.4 : 1);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = 'rgb(' + mixRgb(g.rgb, '15, 17, 21', 0.62) + ')';
    ctx.fill(g.ribbon);
    if (g.state.looping) {
      ctx.strokeStyle = 'rgba(' + g.rgb + ', ' + (0.1 + 0.4 * beat).toFixed(3) + ')';
      ctx.lineWidth = 6 + 6 * beat;
      ctx.stroke(g.edge);
    }
    if (g.state.selected) {
      ctx.strokeStyle = 'rgba(' + g.rgb + ', 0.28)';
      ctx.lineWidth = 9;
      ctx.stroke(g.edge);
      ctx.strokeStyle = 'rgb(' + mixRgb(g.rgb, '255, 255, 255', 0.35) + ')';
      ctx.lineWidth = 3.5;
    } else {
      ctx.strokeStyle = g.color;
      ctx.lineWidth = 2.5;
    }
    ctx.stroke(g.edge);
    if (g.state.selected) {
      // A small arrow at the lane's left end pointing at the lane
      const y = treadY(layout, g.lane, 0) - 14 * layout.scale;
      const x = STEP_X0 - 8;
      const r = 9 * Math.min(1.2, layout.scale);
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - r * 1.6, y - r);
      ctx.lineTo(x - r * 1.6, y + r);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** The finale's shared path: an oval ribbon the dancers walk round on. */
  function drawPath(alpha) {
    const o = layout.oval;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#2a3140';
    ctx.lineWidth = layout.thick;
    ctx.beginPath();
    ctx.ellipse(o.cx, o.cy + layout.thick / 2, o.rx, o.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#e9e2cf';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(o.cx, o.cy, o.rx, o.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** @param {GroupState} g @param {number} t */
  function drawGroup(g, t) {
    for (let k = g.size - 1; k >= 0; k--) {
      const frame = g.motion.sample(k, t);
      drawDancer(ctx, g.figure, frame, {
        scale: layout.scale, index: k, t, color: g.color, dim: g.state.resting
      });
    }
  }

  /** @param {number} nowMs */
  function draw(nowMs) {
    applyDue(nowMs);
    lastDrawMs = nowMs;
    if (!fit()) return;
    const sx = canvas.width / STAGE_W;
    const sy = canvas.height / STAGE_H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const view = cameraAt(nowMs);
    const z = view.zoom;
    ctx.setTransform(sx * z, 0, 0, sy * z, sx * (STAGE_W / 2 - view.cx * z), sy * (STAGE_H / 2 - view.cy * z));
    lamps.draw(ctx, nowMs);

    const f = finaleLevel(nowMs);
    if (f > 0) drawPath(f);
    const beat = lamps.beatLevel(nowMs);
    for (let i = groups.length - 1; i >= 0; i--) {
      if (f < 1) drawLane(groups[i], 1 - f, beat);
      drawGroup(groups[i], nowMs);
    }
  }

  return {
    setGroups,
    limits,

    step(groupId, move, timeMs) {
      if (!groupFor(groupId) || !move || !Number.isFinite(move.toStep)) return;
      schedule({ time: timeMs, seq: seq++, type: 'step', groupId, data: { ...move }, onPath: finaleCalled });
    },

    place(groupId, step) {
      const g = groupFor(groupId);
      if (!g || !Number.isFinite(step)) return;
      queue = queue.filter((e) => e.groupId !== groupId);
      const count = finaleCalled ? layout.path.length : STEP_COUNT;
      standAt(g, wrapIndex(Math.round(step), count), finaleCalled);
    },

    react(groupId, reaction, timeMs) {
      if (!groupFor(groupId)) return;
      if (!REACTIONS.includes(reaction)) return warnOnce('reaction:' + reaction, 'The stage does not know the reaction "' + reaction + '".');
      schedule({ time: timeMs, seq: seq++, type: 'act', groupId, data: reaction });
    },

    routine(groupId, routine, timeMs) {
      if (!groupFor(groupId)) return;
      if (!ROUTINES.includes(routine)) return warnOnce('routine:' + routine, 'The stage does not know the routine "' + routine + '".');
      schedule({ time: timeMs, seq: seq++, type: 'act', groupId, data: routine });
    },

    setGroupState(groupId, state) {
      const g = groupFor(groupId);
      if (!g || !state) return;
      for (const key of /** @type {const} */ (['selected', 'looping', 'resting'])) {
        if (typeof state[key] === 'boolean') g.state[key] = state[key];
      }
    },

    beat(timeMs, downbeat) {
      schedule({ time: timeMs, seq: seq++, type: 'beat', data: !!downbeat });
    },

    setCamera(mode, groupId) {
      const from = lastDrawMs === null ? null : cameraAt(lastDrawMs);
      const follow = mode === 'follow' && !!groupId && byId.has(groupId);
      camera = { mode: follow ? 'follow' : 'wide', id: follow ? /** @type {string} */ (groupId) : null, from, start: lastDrawMs === null ? -Infinity : lastDrawMs };
    },

    setFinale(on, timeMs) {
      finaleCalled = !!on;
      schedule({ time: timeMs, seq: seq++, type: 'finale', data: !!on });
    },

    draw,

    start() {
      if (raf || typeof requestAnimationFrame !== 'function') return;
      const frame = () => {
        draw(performance.now());
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    },

    stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },

    /**
     * Where a group's dancers are at a moment, for tests and tools. Like draw,
     * it first applies every call whose time has come.
     */
    peek(groupId, nowMs) {
      applyDue(nowMs);
      const g = byId.get(groupId);
      if (!g) return [];
      const frames = [];
      for (let k = 0; k < g.size; k++) frames.push(g.motion.sample(k, nowMs));
      return frames;
    }
  };
}

// ---------- Small helpers ----------

function clamp01(u) {
  return u < 0 ? 0 : u > 1 ? 1 : u;
}

function ease(u) {
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

/** "#rrggbb" or "#rgb" as "r, g, b"; grey for anything else. */
function rgbOf(color) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color || '').trim());
  if (!m) return '160, 166, 178';
  let hex = m[1];
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(', ');
}

/** Mixes two "r, g, b" colours: 0 gives the first, 1 the second. */
function mixRgb(a, b, u) {
  const x = a.split(',').map(Number);
  const y = b.split(',').map(Number);
  return x.map((v, i) => Math.round(v + (y[i] - v) * u)).join(', ');
}
