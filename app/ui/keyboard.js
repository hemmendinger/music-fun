// @ts-check
// A picture of the keyboard: white and black keys from the lowest to the
// highest of options.keyboard, with a dot on C4. Every key can carry its name;
// with names switched off only the C keys do. It lights the keys to press
// next, shows the keys held down and flashes a wrong key. A key the page is
// playing by itself (a repeat, a preview) gets an outline, so the lit keys
// keep their one meaning. It only shows: clicking it plays nothing.

import { svg, setClass, setAttr } from './dom.js';
import { noteName, isBlackKey, pitchClass } from '../core/notes.js';

// Keys are drawn wide and flat, so a name fits on each one without the picture growing tall.
const WHITE_W = 28;
const WHITE_H = 52;
const BLACK_W = 17;
const BLACK_H = 32;
const FLASH_MS = 350;

/**
 * @typedef {object} KeyboardView
 * @property {SVGElement} element
 * @property {(state: { wanted: number[], held: number[], wrong: { note: number, timeMs: number } | null, names?: boolean, sounding?: number[], strike?: string }) => void} update
 *   wanted: keys to light (empty when hints are off). wrong: the latest wrong key, flashed once per timeMs.
 *   names: true writes every key's name on it; false names only the C keys. Left out, nothing changes.
 *   sounding: keys the page is playing by itself right now, outlined. Left out, none is.
 *   strike: a name for the playing of those keys, different for each new one. When it changes, the
 *   outline pulses, so a key played twice in a row shows two presses. Left out, nothing pulses.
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
      // A black key is too narrow for its octave number; the white keys beside it carry theirs.
      const label = svg('text', { class: 'other-name on-black', x: left, y: BLACK_H - 4, 'text-anchor': 'middle' });
      label.textContent = noteName(n).replace(/-?\d+$/, '');
      labelLayer.append(label);
    } else {
      const x = /** @type {number} */ (whiteX.get(n));
      const rect = svg('rect', { class: 'key white', x: x + 0.5, y: 1, width: WHITE_W - 1, height: WHITE_H, rx: 3 });
      rect.dataset.note = String(n);
      keys.set(n, rect);
      whiteLayer.append(rect);
      const label = svg('text', {
        class: pitchClass(n) === 0 ? 'c-name' : 'other-name', x: x + WHITE_W / 2, y: WHITE_H - 6, 'text-anchor': 'middle'
      });
      label.textContent = noteName(n);
      labelLayer.append(label);
      if (n === 60) labelLayer.append(svg('circle', { class: 'middle-c', cx: x + WHITE_W / 2, cy: WHITE_H - 20, r: 2.6 }));
    }
  }

  /** @type {Set<number>} */
  let lit = new Set();
  /** @type {Set<number>} */
  let down = new Set();
  /** @type {Set<number>} */
  let ringed = new Set();
  /** @type {string | undefined} */
  let lastStrike;
  // The pulse has two names that look the same: swapping one for the other starts it again.
  let pulse = '';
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

  function update({ wanted, held, wrong, names, sounding, strike }) {
    if (names !== undefined) setClass(root, 'named', !!names);
    lit = mark(lit, wanted || [], 'lit');
    down = mark(down, held || [], 'held');
    const before = ringed;
    ringed = mark(ringed, sounding || [], 'sounding');
    // Drawn last among its own colour of key, so no neighbour covers half its outline.
    for (const n of ringed) {
      const key = keys.get(n);
      if (key && !before.has(n) && key.parentNode) key.parentNode.append(key);
    }
    if (strike === undefined) pulse = '';
    else if (strike !== lastStrike) pulse = pulse === 'strike-a' ? 'strike-b' : 'strike-a';
    lastStrike = strike;
    for (const n of new Set([...before, ...ringed])) {
      const key = keys.get(n);
      if (!key) continue;
      setClass(key, 'strike-a', ringed.has(n) && pulse === 'strike-a');
      setClass(key, 'strike-b', ringed.has(n) && pulse === 'strike-b');
    }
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
    setAttr(root, 'data-sounding', [...ringed].join(' ') || null);
  }

  return { element: root, update, keyOf: (n) => keys.get(n), range: low + '-' + high };
}
