// @ts-check
// Keeps the show going when something the session calls goes wrong: a sound
// engine or a stage that throws, a clock that gives nonsense, a lane with no
// limits. Each problem is noted and the rest carries on.

/** @typedef {import('../types.js').StepLimits} StepLimits */

export const ENGINE_METHODS = ['noteOn', 'noteOff', 'play', 'cut', 'allOff', 'setSweep', 'setTempo', 'instruments'];
export const STAGE_METHODS = ['setGroups', 'limits', 'step', 'place', 'react', 'routine', 'setGroupState', 'beat', 'setCamera', 'setFinale', 'autoNote', 'autoCut'];

/**
 * The same methods, each one caught: a method that throws or is missing gives undefined.
 * @param {any} target
 * @param {string[]} methods
 * @param {string} name
 * @param {(where: string, err: any) => void} onFault
 * @returns {Record<string, (...args: any[]) => any>}
 */
export function guard(target, methods, name, onFault) {
  /** @type {Record<string, (...args: any[]) => any>} */
  const safe = {};
  for (const method of methods) {
    safe[method] = (...args) => {
      const fn = target ? target[method] : undefined;
      if (typeof fn !== 'function') return undefined;
      try {
        return fn.apply(target, args);
      } catch (err) {
        onFault(name + '.' + method, err);
        return undefined;
      }
    };
  }
  return safe;
}

const FALLBACK_LIMITS = Object.freeze({ count: 12, min: 0, max: 11, home: 5 });

/**
 * @param {any} raw
 * @returns {StepLimits}
 */
export function cleanLimits(raw) {
  const ok = raw && typeof raw === 'object' &&
    [raw.count, raw.min, raw.max, raw.home].every(Number.isFinite) && raw.min <= raw.max;
  return ok ? { count: raw.count, min: raw.min, max: raw.max, home: raw.home } : Object.assign({}, FALLBACK_LIMITS);
}

/**
 * @typedef {object} ClockPair
 * @property {number} audio   Seconds on the audio clock.
 * @property {number} perf    Milliseconds on the performance clock, read at the same moment.
 * @property {(ms: number) => number} toAudio
 * @property {(seconds: number) => number} toPerf
 */

/**
 * Reads both clocks together, so a time on one can be turned into the other.
 * @param {any} audioTime
 * @param {any} perfTime
 * @param {(where: string, err: any) => void} onFault
 * @returns {() => ClockPair}
 */
export function makeClock(audioTime, perfTime, onFault) {
  const read = (fn, name) => {
    try {
      const value = typeof fn === 'function' ? Number(fn()) : NaN;
      return Number.isFinite(value) ? value : 0;
    } catch (err) {
      onFault(name, err);
      return 0;
    }
  };
  return () => {
    const audio = read(audioTime, 'audioTime');
    const perf = read(perfTime, 'perfTime');
    return {
      audio,
      perf,
      toAudio: (ms) => audio + (ms - perf) / 1000,
      toPerf: (seconds) => perf + (seconds - audio) * 1000
    };
  };
}
