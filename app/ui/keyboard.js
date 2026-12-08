// @ts-check
// A picture of the keyboard: white and black keys from the lowest to the
// highest of options.keyboard, the C keys named, a dot on C4. It lights the
// keys to press next, shows the keys held down and flashes a wrong key. It
// only shows: clicking it plays nothing.

import { svg, setClass, setAttr } from './dom.js';
import { noteName, isBlackKey, pitchClass } from '../core/notes.js';

const WHITE_W = 20;
const WHITE_H = 52;
const BLACK_W = 12;
const BLACK_H = 32;
const FLASH_MS = 350;

/**
 * @typedef {object} KeyboardView
 * @property {SVGElement} element
 * @property {(state: { wanted: number[], held: number[], wrong: { note: number, timeMs: number } | null }) => void} update
 *   wanted: keys to light (empty when hints are off). wrong: the latest wrong key, flashed once per timeMs.
 * @property {(note: number) => SVGElement | undefined} keyOf  For tests.
 * @property {string} range  "41-72".
 */

/**
 * @param {{ low: number, high: number }} range
 * @returns {KeyboardView}
 */
export function createKeyboard(range) {
  const low = Math.max(0, Math.min(127, Math.round(range && Number.isFinite(range.low) ? range.low : 41)));
  const high = Math.max(low, Math.min(127, Math.round(range && Number.isFinite(range.high) ? range.high : 72)));
  /** @type {Map<number, SVGElement>} */
  const keys = new Map();
  const whites = [];
  for (let n = low; n <= high; n++) if (!isBlackKey(n)) whites.push(n);
  const width = Math.max(1, whites.length) * WHITE_W;
  const root = svg('svg', {
    class: 'keyboard', viewBox: '0 0 ' + width + ' ' + (WHITE_H + 2), preserveAspectRatio: 'xMidYMid meet',
    role: 'img', 'aria-label': 'The keyboard, from ' + noteName(low) + ' to ' + noteName(high) + ', with the keys to press lit'
  });
  const whiteLayer = svg('g');
  const blackLayer = svg('g');
  const labelLayer = svg('g', { class: 'labels' });
  root.append(whiteLayer, blackLayer, labelLayer);

  /** @type {Map<number, number>} white note -> its x */
  const whiteX = new Map();
  whites.forEach((n, i) => whiteX.set(n, i * WHITE_W));

  for (let n = low; n <= high; n++) {
    if (isBlackKey(n)) {
      // A black key sits over the line between its two white neighbours.
      const left = whiteX.has(n - 1) ? /** @type {number} */ (whiteX.get(n - 1)) + WHITE_W : 0;
      const rect = svg('rect', { class: 'key black', x: left - BLACK_W / 2, y: 1, width: BLACK_W, height: BLACK_H, rx: 2 });
      rect.dataset.note = String(n);
      keys.set(n, rect);
      blackLayer.append(rect);
    } else {
      const x = /** @type {number} */ (whiteX.get(n));
      const rect = svg('rect', { class: 'key white', x: x + 0.5, y: 1, width: WHITE_W - 1, height: WHITE_H, rx: 3 });
      rect.dataset.note = String(n);
      keys.set(n, rect);
      whiteLayer.append(rect);
      if (pitchClass(n) === 0) {
        const label = svg('text', { x: x + WHITE_W / 2, y: WHITE_H - 6, 'text-anchor': 'middle' });
        label.textContent = noteName(n);
        labelLayer.append(label);
      }
      if (n === 60) labelLayer.append(svg('circle', { class: 'middle-c', cx: x + WHITE_W / 2, cy: WHITE_H - 20, r: 2.6 }));
    }
  }

  /** @type {Set<number>} */
  let lit = new Set();
  /** @type {Set<number>} */
  let down = new Set();
  let lastWrongAt = -Infinity;
  /** @type {any} */
  let flashTimer = 0;
  /** @type {SVGElement | null} */
  let flashed = null;

  /** @param {Set<number>} before @param {number[]} now @param {string} name */
  function mark(before, now, name) {
    const next = new Set(now);
    for (const n of before) if (!next.has(n) && keys.has(n)) setClass(/** @type {SVGElement} */ (keys.get(n)), name, false);
    for (const n of next) if (keys.has(n)) setClass(/** @type {SVGElement} */ (keys.get(n)), name, true);
    return next;
  }

  function update({ wanted, held, wrong }) {
    lit = mark(lit, wanted || [], 'lit');
    down = mark(down, held || [], 'held');
    if (wrong && wrong.timeMs !== lastWrongAt) {
      lastWrongAt = wrong.timeMs;
      if (flashed) setClass(flashed, 'wrong', false);
      flashed = keys.get(wrong.note) || null;
      if (flashed) {
        setClass(flashed, 'wrong', true);
        clearTimeout(flashTimer);
        const key = flashed;
        flashTimer = setTimeout(() => setClass(key, 'wrong', false), FLASH_MS);
      }
    }
    setAttr(root, 'data-lit', [...lit].join(' ') || null);
  }

  return { element: root, update, keyOf: (n) => keys.get(n), range: low + '-' + high };
}
