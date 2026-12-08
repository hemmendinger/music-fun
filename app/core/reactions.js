// @ts-check
// Which reaction the dancers show on a wrong note.

import { REACTIONS } from '../names.js';

/**
 * @param {string} setting  A name in REACTIONS, 'random' or 'none'.
 * @param {() => number} [random]
 * @param {string | null} [last]  The reaction shown last time, so 'random' can avoid repeating it.
 * @returns {string | null}  A name in REACTIONS, or null for no reaction.
 */
export function pickReaction(setting, random = Math.random, last = null) {
  if (REACTIONS.includes(setting)) return setting;
  if (setting !== 'random') return null;
  const others = REACTIONS.filter((name) => name !== last);
  const choices = others.length ? others : REACTIONS;
  const index = Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)));
  return choices[index];
}
