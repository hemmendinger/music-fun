// @ts-check
// When a group's part starts or stops repeating by itself. Each rule answers
// one question: given what just happened and whether the part is repeating
// now, should it start, stop, or stay as it is?

/** @typedef {'finished' | 'button'} LoopEvent */
/** @typedef {(event: LoopEvent, looping: boolean) => 'start' | 'stop' | null} LoopRule */

/** @type {LoopRule} */
function finishToggles(event, looping) {
  return looping ? 'stop' : 'start';
}

/** @type {LoopRule} */
function finishStarts(event, looping) {
  if (event === 'finished') return looping ? null : 'start';
  return looping ? 'stop' : 'start';
}

/** @type {LoopRule} */
function manual(event, looping) {
  if (event !== 'button') return null;
  return looping ? 'stop' : 'start';
}

export const LOOP_RULES = { finishToggles, finishStarts, manual };

/** Shown to the player. */
export const LOOP_RULE_LABELS = {
  finishToggles: 'Play the part through to start it repeating, and again to stop it',
  finishStarts: 'Play the part through to start it repeating; the loop button stops it',
  manual: 'Only the loop button starts and stops the repeat'
};
