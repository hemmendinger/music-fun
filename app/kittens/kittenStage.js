// @ts-check
// The kitten stage: one kitten for each key of the keyboard, floating slowly
// in directions that wander, bouncing off the edges and off each other. While
// a key is held its kitten glows, and its tail jolts out the moment the key
// goes down. The kittens carry no names: you find yours by pressing your key.
//
// A note the page plays by itself (a repeat, a preview) lights its kitten for
// as long as it sounds, just as a held key does.
//
// draw(nowMs) is the only function that draws. The drifting is worked out in
// small fixed steps from a fixed starting number, so the same calls at the
// same times always give the same picture.

import { STAGE_W, STAGE_H } from '../stage/layout.js';
import { drawKitten, drawGlow } from './kitten.js';
import { makeLooks, seededRandom, shuffle } from './looks.js';

/** @typedef {import('./looks.js').KittenLook} KittenLook */

const BG = '#0f1115';
const STEP_MS = 1000 / 120;      // the drifting moves on in steps this long
const MAX_CATCH_UP_MS = 60000;   // after a longer gap (a hidden tab) the kittens carry on from where they were
const MAX_LEAD_MS = 2000;        // key presses dated further ahead than this are brought forward
const MAX_PLAY_LEAD_MS = 600000; // a preview is handed over whole, so its notes may lie minutes ahead
const SLOWEST = 9;               // stage units a second
const FASTEST = 24;
const BOUNCE = 0.9;              // how much speed a bump keeps
const BODY = 0.9;                // the part of a kitten's circle that bumps; ear tips and tails may overlap
const GLOW_IN_MS = 45;
const GLOW_OUT_MS = 220;
const TAIL_BACK_MS = 260;

/**
 * @typedef {object} Kitten
 * @property {number} note        The key this kitten belongs to.
 * @property {KittenLook} look
 * @property {number} size        Radius of the circle it is drawn in.
 * @property {number} x
 * @property {number} y
 * @property {number} vx          Stage units a second.
 * @property {number} vy
 * @property {number} cruise      The speed it settles back to after a bump.
 * @property {number} turn        How fast its direction is wandering, radians a second.
 * @property {number} spin        Degrees a second, for a kitten on its back.
 * @property {number} lean        Degrees, where its tilt starts.
 * @property {Set<number | string>} holds  What lights it now: held keys (their notes) and notes the page is playing.
 * @property {{ on: boolean, from: number, at: number }} glow
 * @property {{ on: boolean, from: number, at: number }} tail
 */

/**
 * @typedef {object} KittenView
 * @property {number} note
 * @property {number} x
 * @property {number} y
 * @property {number} size
 * @property {number} speed   Stage units a second.
 * @property {boolean} held
 * @property {number} glow
 * @property {number} tail
 */

/**
 * @param {HTMLCanvasElement | OffscreenCanvas} canvas
 * @param {{ pixelRatio?: number, seed?: number }} [options]
 */
export function createKittenStage(canvas, options = {}) {
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const seed = Number.isFinite(options.seed) ? /** @type {number} */ (options.seed) : 322;

  /** @type {Kitten[]} */
  let kittens = [];
  /** @type {Map<number, Kitten>} */
  let byNote = new Map();
  let low = 41;
  let high = 72;
  let random = seededRandom(seed);
  /** @type {number | null} The time the drifting has been worked out up to. */
  let simMs = null;
  let startMs = 0;
  /**
   * @typedef {object} KittenEvent
   * @property {number} time
   * @property {number} seq
   * @property {boolean} down
   * @property {number} note
   * @property {number | string} hold   What holds the kitten: the key's note, or a name for one played note.
   * @property {string} [kind]          For a note the page plays: 'repeat' or 'preview'.
   * @property {string} [groupId]
   * @property {number} [start]         When that note begins, on its press and its release alike.
   */
  /** @type {KittenEvent[]} */
  let queue = [];
  let sorted = true;
  let seq = 0;
  let latestMs = -Infinity;
  let raf = 0;

  // ---------- Setting up ----------

  /**
   * One kitten for every key from low to high, each on its own starting spot.
   * @param {{ low: number, high: number }} range
   */
  function setKeys(range) {
    low = Math.max(0, Math.min(127, Math.round(range.low)));
    high = Math.max(low, Math.min(127, Math.round(range.high)));
    const count = high - low + 1;
    random = seededRandom(seed);
    const looks = makeLooks(count, seed);

    // A grid of starting spots, wide like the stage, handed out in a mixed-up order.
    const cols = Math.ceil(Math.sqrt(count * STAGE_W / STAGE_H));
    const rows = Math.ceil(count / cols);
    const cellW = STAGE_W / cols;
    const cellH = STAGE_H / rows;
    const usual = Math.min(cellW, cellH) * 0.33;
    const spots = shuffle([...Array(cols * rows).keys()], random).slice(0, count);

    kittens = looks.map((look, i) => {
      const size = usual * look.size;
      const col = spots[i] % cols;
      const row = Math.floor(spots[i] / cols);
      const roomX = Math.max(0, cellW / 2 - size);
      const roomY = Math.max(0, cellH / 2 - size);
      const heading = random() * Math.PI * 2;
      const cruise = SLOWEST + random() * (FASTEST - SLOWEST);
      return {
        note: low + i,
        look,
        size,
        x: (col + 0.5) * cellW + (random() * 2 - 1) * roomX,
        y: (row + 0.5) * cellH + (random() * 2 - 1) * roomY,
        vx: Math.cos(heading) * cruise,
        vy: Math.sin(heading) * cruise,
        cruise,
        turn: 0,
        spin: (3 + random() * 5) * (random() < 0.5 ? -1 : 1),
        lean: random() * 360,
        holds: new Set(),
        glow: { on: false, from: 0, at: -Infinity },
        tail: { on: false, from: 0, at: -Infinity }
      };
    });
    byNote = new Map(kittens.map((k) => [k.note, k]));
    queue = [];
    simMs = null;
  }

  /** The kitten for a key. A key from outside the keyboard lights the kitten with the same note name. */
  function kittenFor(note) {
    let n = Math.round(note);
    if (!Number.isFinite(n) || !kittens.length) return undefined;
    while (n < low) n += 12;
    while (n > high) n -= 12;
    return n >= low ? byNote.get(n) : undefined;
  }

  // ---------- Glow and tail ----------

  /** @param {Kitten} k @param {number} t */
  function glowAt(k, t) {
    const dt = Math.max(0, t - k.glow.at);
    if (k.glow.on) return 1 - (1 - k.glow.from) * Math.exp(-dt / GLOW_IN_MS);
    return k.glow.from * Math.exp(-dt / GLOW_OUT_MS);
  }

  /** The tail shoots out past straight, springs back and settles; let go, it curls up again slowly. */
  function tailAt(k, t) {
    const dt = Math.max(0, t - k.tail.at);
    if (k.tail.on) return 1 - (1 - k.tail.from) * Math.exp(-dt / 70) * Math.cos(dt / 30);
    return k.tail.from * Math.exp(-dt / TAIL_BACK_MS);
  }

  /** @param {KittenEvent} event */
  function apply(event) {
    const k = kittenFor(event.note);
    if (!k) return;
    const t = event.time;
    if (event.down) {
      k.holds.add(event.hold);
      k.glow = { on: true, from: glowAt(k, t), at: t };
      // Every press jolts the tail, also when the kitten is already lit.
      k.tail = { on: true, from: Math.min(tailAt(k, t), 0.6), at: t };
    } else {
      if (!k.holds.delete(event.hold) || k.holds.size) return;
      k.glow = { on: false, from: glowAt(k, t), at: t };
      k.tail = { on: false, from: tailAt(k, t), at: t };
    }
  }

  function schedule(down, note, timeMs) {
    if (!Number.isFinite(note)) return;
    let time = Number.isFinite(timeMs) ? timeMs : latestMs;
    if (latestMs > -Infinity && time > latestMs + MAX_LEAD_MS) time = latestMs + MAX_LEAD_MS;
    queue.push({ time, seq: seq++, down, note: Math.round(note), hold: Math.round(note) });
    sorted = false;
  }

  /** A note the page plays by itself: its kitten is lit from timeMs for lengthMs. */
  function play(kind, groupId, note, timeMs, lengthMs) {
    if (!Number.isFinite(note) || !Number.isFinite(timeMs)) return;
    let start = timeMs;
    if (latestMs > -Infinity && start > latestMs + MAX_PLAY_LEAD_MS) start = latestMs + MAX_PLAY_LEAD_MS;
    const length = Number.isFinite(lengthMs) && lengthMs > 0 ? lengthMs : 30;
    const hold = 'played ' + seq;
    const shared = { note: Math.round(note), hold, kind, groupId, start };
    queue.push({ time: start, seq: seq++, down: true, ...shared });
    queue.push({ time: start + length, seq: seq++, down: false, ...shared });
    sorted = false;
  }

  /**
   * The page cut notes it was playing by itself. Those that begin at fromMs
   * or later never light; with `sounding`, those lit now go out at fromMs too.
   * @param {string | null} kind      'repeat', 'preview', or null for both.
   * @param {string | null} groupId   null for every group.
   */
  function cut(kind, groupId, fromMs, sounding) {
    const from = Number.isFinite(fromMs) ? fromMs : latestMs;
    const ours = (e) => e.kind !== undefined && (kind === null || e.kind === kind) && (groupId === null || e.groupId === groupId);
    queue = queue.filter((e) => !(ours(e) && /** @type {number} */ (e.start) >= from));
    if (!sounding) return;
    for (const e of queue) {
      if (ours(e) && !e.down && e.time > from) {
        e.time = from;
        sorted = false;
      }
    }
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

  // ---------- Drifting ----------

  function stepOnce() {
    const dt = STEP_MS / 1000;
    for (const k of kittens) {
      // The direction wanders: the turning speed itself drifts up and down.
      k.turn = k.turn * 0.985 + (random() - 0.5) * 0.09;
      const a = k.turn * dt;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      let vx = k.vx * cos - k.vy * sin;
      let vy = k.vx * sin + k.vy * cos;
      // After a bump the speed eases back to the kitten's own.
      const speed = Math.hypot(vx, vy) || 1e-6;
      const eased = speed + (k.cruise - speed) * 0.01;
      vx *= eased / speed;
      vy *= eased / speed;
      k.x += vx * dt;
      k.y += vy * dt;
      const r = k.size * BODY;
      if (k.x < r) { k.x = r; vx = Math.abs(vx); }
      if (k.x > STAGE_W - r) { k.x = STAGE_W - r; vx = -Math.abs(vx); }
      if (k.y < r) { k.y = r; vy = Math.abs(vy); }
      if (k.y > STAGE_H - r) { k.y = STAGE_H - r; vy = -Math.abs(vy); }
      k.vx = vx;
      k.vy = vy;
    }
    for (let i = 0; i < kittens.length; i++) {
      for (let j = i + 1; j < kittens.length; j++) bump(kittens[i], kittens[j]);
    }
  }

  /** Two kittens that touch push apart and bounce; the bigger one is the harder to move. */
  function bump(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const reach = (a.size + b.size) * BODY;
    const d2 = dx * dx + dy * dy;
    if (d2 >= reach * reach) return;
    const d = Math.sqrt(d2) || 0.001;
    const nx = dx / d;
    const ny = dy / d;
    const ma = a.size * a.size;
    const mb = b.size * b.size;
    const overlap = reach - d;
    a.x -= nx * overlap * mb / (ma + mb);
    a.y -= ny * overlap * mb / (ma + mb);
    b.x += nx * overlap * ma / (ma + mb);
    b.y += ny * overlap * ma / (ma + mb);
    const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (closing >= 0) return;
    const push = -(1 + BOUNCE) * closing / (1 / ma + 1 / mb);
    a.vx -= push / ma * nx;
    a.vy -= push / ma * ny;
    b.vx += push / mb * nx;
    b.vy += push / mb * ny;
  }

  /** Brings the drifting and the key calls up to a moment. */
  function advance(nowMs) {
    applyDue(nowMs);
    if (simMs === null) {
      simMs = nowMs;
      startMs = nowMs;
      return;
    }
    if (nowMs - simMs > MAX_CATCH_UP_MS) {
      startMs += nowMs - simMs - MAX_CATCH_UP_MS;
      simMs = nowMs - MAX_CATCH_UP_MS;
    }
    while (simMs + STEP_MS <= nowMs) {
      stepOnce();
      simMs += STEP_MS;
    }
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

  /** @param {Kitten} k @param {number} t */
  function frameOf(k, t) {
    const seconds = ((simMs === null ? t : simMs) - startMs) / 1000;
    // A kitten on its back turns slowly all the way round; one facing you only rocks.
    const tilt = k.look.pose === 'belly'
      ? k.lean + k.spin * seconds
      : Math.sin(seconds * 0.5 + k.look.phase) * 9;
    return { x: k.x, y: k.y, size: k.size, tilt, glow: glowAt(k, t), tail: tailAt(k, t), t };
  }

  /** @param {number} nowMs */
  function draw(nowMs) {
    advance(nowMs);
    if (!fit()) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(canvas.width / STAGE_W, 0, 0, canvas.height / STAGE_H, 0, 0);

    const frames = kittens.map((k) => frameOf(k, nowMs));
    // All the light first, so it falls behind every kitten; then the lit kittens on top of the others.
    kittens.forEach((k, i) => drawGlow(ctx, k.look, frames[i]));
    kittens.forEach((k, i) => { if (frames[i].glow <= 0.004) drawKitten(ctx, k.look, frames[i]); });
    kittens.forEach((k, i) => { if (frames[i].glow > 0.004) drawKitten(ctx, k.look, frames[i]); });
  }

  setKeys({ low, high });

  return {
    setKeys,

    /** A key going down: its kitten lights up and its tail jolts out. */
    press(note, timeMs) {
      schedule(true, note, timeMs);
    },

    /** The key coming up: the glow fades and the tail curls back. */
    release(note, timeMs) {
      schedule(false, note, timeMs);
    },

    /**
     * A note the page plays by itself lights its kitten while it sounds.
     * @param {string} kind       'repeat' or 'preview'
     * @param {string} groupId
     * @param {number} note
     * @param {number} timeMs     When it begins; this may be well ahead.
     * @param {number} lengthMs
     */
    autoNote: play,

    /** Notes the page was playing by itself were cut: see cut above. */
    autoCut(kind, groupId, fromMs, sounding) {
      cut(kind === undefined ? null : kind, groupId === undefined ? null : groupId, fromMs, !!sounding);
    },

    /** Brings the kittens up to a moment without drawing, for while they are not on show. */
    catchUp(nowMs) {
      advance(nowMs);
    },

    /** Lets go of everything at once: held keys and notes the page is playing. */
    releaseAll(timeMs) {
      const t = Number.isFinite(timeMs) ? timeMs : latestMs;
      queue = [];
      for (const k of kittens) {
        if (!k.holds.size) continue;
        k.holds.clear();
        k.glow = { on: false, from: glowAt(k, t), at: t };
        k.tail = { on: false, from: tailAt(k, t), at: t };
      }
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
     * Where every kitten is at a moment and how lit it is, for tests and tools.
     * Like draw, it first brings everything up to that moment.
     * @param {number} nowMs
     * @returns {KittenView[]}
     */
    peek(nowMs) {
      advance(nowMs);
      return kittens.map((k) => ({
        note: k.note,
        x: k.x,
        y: k.y,
        size: k.size,
        speed: Math.hypot(k.vx, k.vy),
        held: k.holds.size > 0,
        glow: glowAt(k, nowMs),
        tail: tailAt(k, nowMs)
      }));
    }
  };
}
