// @ts-check
// Follows the player through a part, moment by moment, at whatever speed they
// play. Pure: a state goes in, a new state and what happened come out.

import { momentsOf } from './song.js';
import { pitchClass } from './notes.js';

/** @typedef {import('../types.js').PartNote} PartNote */
/** @typedef {import('./song.js').Moment} Moment */

/**
 * @typedef {object} FollowState
 * @property {Moment[]} moments
 * @property {number} index          The moment wanted now.
 * @property {number[]} got          Keys of that moment already pressed.
 * @property {number} rounds         Times the whole part has been played through.
 * @property {number} lastHitMs      Time of the last right key, or -Infinity.
 * @property {null | { note: number, timeMs: number, wanted: number[] }} pending
 *   A key that was not wanted, waiting a moment before it is called wrong.
 */

/**
 * @typedef {{ type: 'hit', note: number, index: number, momentDone: boolean }
 *   | { type: 'wrong', note: number, wanted: number[] }
 *   | { type: 'ignored', note: number }
 *   | { type: 'finished', rounds: number }} FollowEvent
 */

/**
 * @typedef {object} FollowOptions
 * @property {number} [mergeMs]       A stray key this soon after a right one is the same finger. Default 30.
 * @property {number} [wrongGraceMs]  How long a stray key waits for the right one before it counts as wrong. Default 30.
 * @property {boolean} [anyOctave]    Accept the wanted key in any octave. Default false.
 */

/**
 * @param {{ notes: PartNote[] }} part
 * @returns {FollowState}
 */
export function newFollow(part) {
  return { moments: momentsOf(part), index: 0, got: [], rounds: 0, lastHitMs: -Infinity, pending: null };
}

function settings(options = {}) {
  return {
    mergeMs: Number.isFinite(options.mergeMs) ? options.mergeMs : 30,
    wrongGraceMs: Number.isFinite(options.wrongGraceMs) ? options.wrongGraceMs : 30,
    anyOctave: !!options.anyOctave
  };
}

/**
 * The keys still wanted now, low to high, for hints.
 * @param {FollowState} state
 */
export function nextKeys(state) {
  const moment = state.moments[state.index];
  return moment ? moment.notes.filter((note) => !state.got.includes(note)) : [];
}

/** @param {FollowState} state */
export function progress(state) {
  return { index: state.index, total: state.moments.length, rounds: state.rounds };
}

/**
 * Lets a held-back stray key count as wrong once its grace time is over.
 * @param {FollowState} state
 * @param {number} timeMs
 * @param {FollowOptions} [options]
 * @returns {{ state: FollowState, events: FollowEvent[] }}
 */
export function followTick(state, timeMs, options) {
  const { wrongGraceMs } = settings(options);
  if (state.pending && timeMs - state.pending.timeMs > wrongGraceMs) {
    const { note, wanted } = state.pending;
    return { state: Object.assign({}, state, { pending: null }), events: [{ type: 'wrong', note, wanted }] };
  }
  return { state, events: [] };
}

/**
 * A key pressed by the player.
 * @param {FollowState} state
 * @param {number} note
 * @param {number} timeMs
 * @param {FollowOptions} [options]
 * @returns {{ state: FollowState, events: FollowEvent[] }}
 */
export function followNote(state, note, timeMs, options) {
  const { mergeMs, anyOctave } = settings(options);
  const ticked = followTick(state, timeMs, options);
  /** @type {FollowEvent[]} */
  const events = ticked.events.slice();
  let s = ticked.state;

  if (!s.moments.length) {
    events.push({ type: 'ignored', note });
    return { state: s, events };
  }

  const remaining = nextKeys(s);
  const matches = (wanted) => (anyOctave ? pitchClass(wanted) === pitchClass(note) : wanted === note);
  const filled = remaining.find(matches);
  // Within mergeMs of a right key, a key is a neighbour caught by the same
  // finger, even when it happens to be the next one wanted.
  const merged = timeMs - s.lastHitMs < mergeMs && (s.got.length === 0 || filled === undefined);

  if (filled !== undefined && !merged) {
    if (s.pending) events.push({ type: 'ignored', note: s.pending.note });
    const got = s.got.concat(filled);
    const momentDone = got.length >= s.moments[s.index].notes.length;
    events.push({ type: 'hit', note, index: s.index, momentDone });
    s = Object.assign({}, s, { got, lastHitMs: timeMs, pending: null });
    if (momentDone) {
      const index = s.index + 1;
      if (index >= s.moments.length) {
        const rounds = s.rounds + 1;
        events.push({ type: 'finished', rounds });
        s = Object.assign({}, s, { index: 0, got: [], rounds });
      } else {
        s = Object.assign({}, s, { index, got: [] });
      }
    }
    return { state: s, events };
  }

  if (merged) {
    events.push({ type: 'ignored', note });
    return { state: s, events };
  }

  // Not wanted. A second stray right after the first is the same finger too.
  if (s.pending && timeMs - s.pending.timeMs < mergeMs) {
    events.push({ type: 'ignored', note });
    return { state: s, events };
  }
  if (s.pending) events.push({ type: 'wrong', note: s.pending.note, wanted: s.pending.wanted });
  s = Object.assign({}, s, { pending: { note, timeMs, wanted: remaining } });
  return { state: s, events };
}
