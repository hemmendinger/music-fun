// @ts-check
// The shared clock, and the repeating parts locked to it. Every time is in
// seconds on the audio clock and is passed in; nothing here reads a clock.

/** @typedef {import('../types.js').PartNote} PartNote */
/** @typedef {{ notes: PartNote[], steps: number }} Loop */

// Floating point leaves times a hair off the grid; this much is still on it.
const EPSILON = 1e-6;

const mod = (a, n) => ((a % n) + n) % n;

/**
 * @param {{ tempo: number, stepsPerBeat?: number, beatsPerBar?: number }} options
 */
export function createTransport({ tempo, stepsPerBeat = 4, beatsPerBar = 4 }) {
  const stepSeconds = 60 / tempo / stepsPerBeat;
  const barSteps = stepsPerBeat * beatsPerBar;
  let origin = 0;
  let running = false;

  /** @param {number} time */
  function stepAt(time) {
    return (time - origin) / stepSeconds;
  }

  return {
    stepSeconds,
    stepsPerBeat,
    beatsPerBar,
    barSteps,
    get running() {
      return running;
    },
    /** The time of global step 0. */
    get origin() {
      return origin;
    },
    /** @param {number} originTime  The time of global step 0. */
    start(originTime) {
      origin = originTime;
      running = true;
    },
    stop() {
      running = false;
    },
    stepAt,
    /** @param {number} step */
    timeOfStep(step) {
      return origin + step * stepSeconds;
    },
    /**
     * Bar and beat counted from 1; `step` is the whole global step.
     * @param {number} time
     */
    position(time) {
      const step = Math.floor(stepAt(time) + EPSILON);
      const bar = Math.floor(step / barSteps) + 1;
      const beat = Math.floor(mod(step, barSteps) / stepsPerBeat) + 1;
      return { bar, beat, step };
    },
    /** The first bar line at or after this time, as a global step. @param {number} time */
    nextBarStep(time) {
      return Math.ceil(stepAt(time) / barSteps - EPSILON / barSteps) * barSteps;
    },
    /** The first grid step at or after this time. @param {number} time */
    nextStep(time) {
      return Math.ceil(stepAt(time) - EPSILON);
    }
  };
}

/** @typedef {ReturnType<typeof createTransport>} Transport */

/**
 * The origin that puts a note played at `lastNoteTime` on step `lastNoteAt`,
 * so that a loop takes over smoothly from the player's last note.
 * @param {number} lastNoteTime
 * @param {number} lastNoteAt
 * @param {number} stepSeconds
 */
export function alignOrigin(lastNoteTime, lastNoteAt, stepSeconds) {
  return lastNoteTime - lastNoteAt * stepSeconds;
}

/**
 * Plays repeating parts in time with the transport. Call `advance(now)` often
 * (every 25 ms or so); it reports the notes and beats that fall a little ahead.
 * @param {{
 *   transport: Transport,
 *   lookahead?: number,
 *   onNote?: (id: string, note: PartNote, when: number, globalStep: number) => void,
 *   onBeat?: (when: number, beatInBar: number, globalStep: number) => void
 * }} options
 */
export function createLoopScheduler({ transport, lookahead = 0.12, onNote, onBeat }) {
  /** @type {Map<string, { fromStep: number, loop: Loop | null, anchor: number }[]>} */
  const changes = new Map();
  /** @type {WeakMap<Loop, Map<number, PartNote[]>>} */
  const byPlace = new WeakMap();
  /** @type {number | null} The first step not yet reported. */
  let nextStep = null;
  let seenOrigin = NaN;

  function notesAt(loop, place) {
    let index = byPlace.get(loop);
    if (!index) {
      index = new Map();
      for (const note of loop.notes) {
        if (!index.has(note.at)) index.set(note.at, []);
        /** @type {PartNote[]} */ (index.get(note.at)).push(note);
      }
      byPlace.set(loop, index);
    }
    return index.get(place) || [];
  }

  /** The change that holds for `id` at this step, or null. */
  function changeAt(id, step) {
    const list = changes.get(id);
    if (!list) return null;
    let found = null;
    for (const change of list) {
      if (change.fromStep <= step) found = change;
      else break;
    }
    return found;
  }

  // Drops changes that a later change has already replaced by this step.
  function prune(step) {
    for (const [id, list] of changes) {
      let keepFrom = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i].fromStep <= step) keepFrom = i;
      }
      if (keepFrom > 0) list.splice(0, keepFrom);
      if (list.length === 1 && list[0].loop === null && list[0].fromStep <= step) changes.delete(id);
    }
  }

  function report(step) {
    const when = transport.timeOfStep(step);
    if (onBeat && step % transport.stepsPerBeat === 0) {
      onBeat(when, Math.floor(mod(step, transport.barSteps) / transport.stepsPerBeat) + 1, step);
    }
    if (!onNote) return;
    for (const id of changes.keys()) {
      const change = changeAt(id, step);
      const loop = change && change.loop;
      if (!loop || !(loop.steps > 0)) continue;
      for (const note of notesAt(loop, mod(step - change.anchor, loop.steps))) onNote(id, note, when, step);
    }
  }

  return {
    /**
     * From global step `fromStep` on, `id` plays `loop` (null stops it). A
     * change replaces any change already queued for the same step or later.
     * @param {string} id
     * @param {Loop | null} loop
     * @param {number} fromStep
     * @param {number} [anchor]  The global step on which the loop's own step 0 falls. Default 0.
     */
    queue(id, loop, fromStep, anchor = 0) {
      const list = (changes.get(id) || []).filter((change) => change.fromStep < fromStep);
      list.push({ fromStep, loop, anchor });
      changes.set(id, list);
    },
    /**
     * Reports everything from where the last call stopped up to now + lookahead.
     * @param {number} now
     */
    advance(now) {
      if (!transport.running) {
        nextStep = null;
        return;
      }
      if (transport.origin !== seenOrigin) {
        seenOrigin = transport.origin;
        nextStep = null;
      }
      const nowStep = Math.ceil(transport.stepAt(now) - EPSILON);
      // After a long sleep, what was missed is skipped rather than played all at once.
      if (nextStep === null || transport.timeOfStep(nextStep) < now - lookahead) nextStep = nowStep;
      nextStep = Math.max(nextStep, 0);
      const endStep = transport.stepAt(now + lookahead);
      while (nextStep < endStep - EPSILON) {
        report(nextStep);
        nextStep++;
      }
      prune(nextStep);
    },
    /**
     * @param {string} id
     * @param {number} step  A global step.
     */
    isPlaying(id, step) {
      const change = changeAt(id, step);
      return !!change && change.loop !== null;
    },
    clear() {
      changes.clear();
    }
  };
}
