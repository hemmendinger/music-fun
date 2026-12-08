// @ts-check
// The wall of round lamps behind everything. A beat sends a soft ring of light
// out over the whole wall; a step lights a patch in the group's colour around
// where that group stands, which then fades.

import { STAGE_W, STAGE_H } from './layout.js';

const SPACING = 40;
const RADIUS = 7;
const COLS = Math.ceil(STAGE_W / SPACING);
const ROWS = Math.ceil(STAGE_H / SPACING);
const OFF = '#1c222d';
const BEAT_COLOR = '255, 236, 200';
const BEAT_MS = 420;            // a beat's light dies away over about this long
const RING_SPEED = 1.6;         // stage units per millisecond
const FLASH_MS = 650;
const FLASH_ATTACK_MS = 25;

/**
 * @typedef {object} Flash
 * @property {number} t
 * @property {number} x
 * @property {number} y
 * @property {number} rx
 * @property {number} ry
 * @property {string} color   As "r, g, b".
 */

export function createLamps() {
  /** @type {{ t: number, amount: number }[]} */
  let beats = [];
  /** @type {Flash[]} */
  let flashes = [];
  /** @type {Path2D | null} */
  let all = null;

  function wall() {
    if (!all) {
      all = new Path2D();
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const x = SPACING / 2 + c * SPACING;
          const y = SPACING / 2 + r * SPACING;
          all.moveTo(x + RADIUS, y);
          all.arc(x, y, RADIUS, 0, Math.PI * 2);
        }
      }
    }
    return all;
  }

  /** How strong the beat light is at a moment, 0 to about 1. */
  function beatLevel(t) {
    let level = 0;
    for (const beat of beats) {
      const age = t - beat.t;
      if (age < 0 || age > BEAT_MS * 3) continue;
      const rise = Math.min(1, age / 20);
      level = Math.max(level, beat.amount * rise * Math.exp(-age / BEAT_MS));
    }
    return level;
  }

  return {
    beatLevel,

    /** @param {number} t @param {boolean} downbeat */
    beat(t, downbeat) {
      beats.push({ t, amount: downbeat ? 1 : 0.55 });
      beats = beats.filter((b) => b.t > t - BEAT_MS * 4).slice(-6);
    },

    /** @param {number} t @param {number} x @param {number} y @param {number} rx @param {number} ry @param {string} rgb */
    flash(t, x, y, rx, ry, rgb) {
      flashes.push({ t, x, y, rx, ry, color: rgb });
      flashes = flashes.filter((f) => f.t > t - FLASH_MS).slice(-40);
    },

    clear() {
      beats = [];
      flashes = [];
    },

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} t
     */
    draw(ctx, t) {
      const path = wall();
      ctx.fillStyle = OFF;
      ctx.fill(path);

      // The beat: a soft ring of light running out from the middle over a faint glow
      for (const beat of beats) {
        const age = t - beat.t;
        if (age < 0 || age > BEAT_MS * 3) continue;
        const level = beat.amount * Math.min(1, age / 20) * Math.exp(-age / BEAT_MS);
        if (level < 0.01) continue;
        const ring = age * RING_SPEED;
        const glow = ctx.createRadialGradient(STAGE_W / 2, STAGE_H / 2, Math.max(0, ring - 260), STAGE_W / 2, STAGE_H / 2, ring + 60);
        glow.addColorStop(0, 'rgba(' + BEAT_COLOR + ', ' + (0.07 * level).toFixed(3) + ')');
        glow.addColorStop(0.75, 'rgba(' + BEAT_COLOR + ', ' + (0.26 * level).toFixed(3) + ')');
        glow.addColorStop(1, 'rgba(' + BEAT_COLOR + ', 0)');
        ctx.fillStyle = glow;
        ctx.fill(path);
      }

      // Patches lit by steps, each lamp brighter nearer the middle of the patch
      for (const f of flashes) {
        const age = t - f.t;
        if (age < 0 || age > FLASH_MS) continue;
        const level = Math.min(1, age / FLASH_ATTACK_MS) * Math.pow(1 - age / FLASH_MS, 1.6);
        if (level < 0.01) continue;
        const c0 = Math.max(0, Math.floor((f.x - f.rx) / SPACING));
        const c1 = Math.min(COLS - 1, Math.ceil((f.x + f.rx) / SPACING));
        const r0 = Math.max(0, Math.floor((f.y - f.ry) / SPACING));
        const r1 = Math.min(ROWS - 1, Math.ceil((f.y + f.ry) / SPACING));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const x = SPACING / 2 + c * SPACING;
            const y = SPACING / 2 + r * SPACING;
            const d = Math.hypot((x - f.x) / f.rx, (y - f.y) / f.ry);
            if (d >= 1) continue;
            const a = level * (1 - d * d);
            ctx.fillStyle = 'rgba(' + f.color + ', ' + (a * 0.28).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(x, y, RADIUS + 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(' + f.color + ', ' + Math.min(1, a * 1.1).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(x, y, RADIUS, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  };
}
