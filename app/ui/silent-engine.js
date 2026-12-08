// @ts-check
// A stand-in for the sound engine before Start: it has the engine's shape and
// knows the sounds' names, but makes no sound and needs no audio context.

import { PATCHES } from '../sound/patches.js';

/** @typedef {import('../types.js').Engine} Engine */
/** @typedef {import('../types.js').InstrumentInfo} InstrumentInfo */

/** The sounds as the real engine describes them, read from the same numbers. @returns {InstrumentInfo[]} */
export function instrumentsFromPatches() {
  return Object.keys(PATCHES).map((id) => {
    const patch = /** @type {any} */ (PATCHES)[id];
    const kind = patch.kind === 'voice' || patch.kind === 'drums' ? patch.kind : 'synth';
    return {
      id,
      label: String(patch.label || id),
      kind,
      mono: kind !== 'drums' && Boolean(patch.mono),
      hint: String(patch.hint || ''),
      testNote: Number.isFinite(patch.testNote) ? patch.testNote : 60
    };
  });
}

/** @returns {Engine} */
export function createSilentEngine() {
  const nothing = () => {};
  return {
    context: /** @type {any} */ (null),
    master: /** @type {any} */ (null),
    analyser: /** @type {any} */ (null),
    noteOn: () => ({ silent: true }),
    noteOff: nothing,
    play: () => ({ silent: true }),
    cut: nothing,
    allOff: nothing,
    setSweep: nothing,
    setTempo: nothing,
    instruments: instrumentsFromPatches
  };
}
