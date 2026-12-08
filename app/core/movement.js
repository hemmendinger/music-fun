// @ts-check
// How a group moves along its lane when its part is played. The two rules
// come from tools/dancer-check.html, now with the lane's limits passed in.

/** @typedef {import('../types.js').StepLimits} StepLimits */
/** @typedef {import('../types.js').Move} Move */

/**
 * @typedef {{ step: number, lastNote: number | null }} RuleState
 * @typedef {{ step: number, lastNote: number, kind: Move['kind'] }} RuleResult
 */

function clampStep(step, limits) {
  return Math.min(limits.max, Math.max(limits.min, step));
}

/**
 * Higher note: one step up. Lower note: one step down. Same note: a hop in place.
 * @param {RuleState} state
 * @param {number} note
 * @param {StepLimits} limits
 * @returns {RuleResult}
 */
function climb(state, note, limits) {
  const step = clampStep(state.step, limits);
  const last = state.lastNote;
  if (last === null || last === note) return { step, lastNote: note, kind: 'same' };
  if (note > last) {
    if (step >= limits.max) return { step, lastNote: note, kind: 'blocked' };
    return { step: step + 1, lastNote: note, kind: 'up' };
  }
  if (step <= limits.min) return { step, lastNote: note, kind: 'blocked' };
  return { step: step - 1, lastNote: note, kind: 'down' };
}

/**
 * Every note: one step on, and back to the lowest step after the highest.
 * @param {RuleState} state
 * @param {number} note
 * @param {StepLimits} limits
 * @returns {RuleResult}
 */
function walkLoop(state, note, limits) {
  const step = clampStep(state.step, limits);
  if (step >= limits.max) return { step: limits.min, lastNote: note, kind: 'wrap' };
  return { step: step + 1, lastNote: note, kind: 'right' };
}

export const MOVEMENT_RULES = { climb, walkLoop };

/** Shown to the player. */
export const RULE_LABELS = { climb: 'Climb up and down with the tune', walkLoop: 'Walk round, one step a note' };

/**
 * Keeps one group's place on its lane.
 * @param {{ rule?: string, limits: StepLimits, mergeMs?: number, quickMs?: number }} options
 */
export function createMover({ rule = 'climb', limits, mergeMs = 30, quickMs = 150 }) {
  let ruleName = MOVEMENT_RULES[rule] ? rule : 'climb';
  let lim = Object.assign({}, limits);
  let step = clampStep(lim.home, lim);
  /** @type {number | null} */
  let lastNote = null;
  let lastMoveAt = -Infinity;

  return {
    /**
     * One note played. Returns the move, or null when the note joins the move
     * just made (two neighbouring keys caught by one finger).
     * @param {number} note
     * @param {number} timeMs
     * @returns {Move | null}
     */
    note(note, timeMs) {
      if (timeMs - lastMoveAt < mergeMs) {
        lastNote = Math.max(lastNote === null ? note : lastNote, note);
        return null;
      }
      const result = MOVEMENT_RULES[ruleName]({ step, lastNote }, note, lim);
      const move = { fromStep: step, toStep: result.step, kind: result.kind, quick: timeMs - lastMoveAt < quickMs };
      step = result.step;
      lastNote = result.lastNote;
      lastMoveAt = timeMs;
      return move;
    },
    /** @param {string} name  Unknown names are ignored. */
    setRule(name) {
      if (MOVEMENT_RULES[name]) ruleName = name;
    },
    /** @param {StepLimits} limits */
    setLimits(limits) {
      lim = Object.assign({}, limits);
      step = clampStep(step, lim);
    },
    /** Back to the home step, as if nothing had been played. */
    reset() {
      step = clampStep(lim.home, lim);
      lastNote = null;
      lastMoveAt = -Infinity;
    },
    get step() {
      return step;
    },
    get rule() {
      return ruleName;
    }
  };
}
