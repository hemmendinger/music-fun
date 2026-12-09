// @ts-check
// The state that the parts of the session share, and small questions about
// it. app/session.js makes one context; app/session/play.js, clock.js and
// teach.js each add their functions to it, and call each other's through it.

import { partSteps, momentsOf } from '../core/song.js';
import { newFollow } from '../core/follower.js';
import { createMover } from '../core/movement.js';
import { lessonPiece } from '../core/lesson.js';
import { LOOP_RULES } from '../core/loop-rules.js';

/** @typedef {import('../types.js').Song} Song */
/** @typedef {import('../types.js').Part} Part */
/** @typedef {import('../types.js').Group} Group */
/** @typedef {import('../types.js').StepLimits} StepLimits */
/** @typedef {import('../core/follower.js').FollowState} FollowState */
/** @typedef {import('../core/lesson.js').Lesson} Lesson */
/** @typedef {import('../core/song.js').Moment} Moment */

export const LOOKAHEAD = 0.12;     // how far ahead the scheduler hands notes to the engine, in seconds
export const BUTTON_LEAD = 0.1;    // a repeat started by the button with the clock stopped starts this far ahead
export const PREVIEW_LEAD = 0.15;  // a preview starts this far ahead
export const EPSILON = 1e-6;
/** @type {Part} */
export const NO_PART = Object.freeze({ bars: 1, notes: /** @type {any} */ (Object.freeze([])) });

/**
 * @typedef {object} GroupState
 * @property {string} id
 * @property {Group} group
 * @property {StepLimits} limits
 * @property {ReturnType<typeof createMover>} mover
 * @property {Part | null} part          What it plays in the current section; null when it rests.
 * @property {FollowState} follow        Over the part, or over the lesson's piece.
 * @property {boolean} repeating         Its repeat is playing, or queued to start.
 * @property {Set<Part>} earned          Parts the player has got through at least once.
 * @property {string | null} lastReaction
 * @property {null | { type: 'hit' | 'wrong', note: number, timeMs: number }} verdict
 * @property {number | null} lastLoopStep  The global step of the repeat's last move, so a chord moves once.
 */

/**
 * @typedef {object} Preview
 * @property {string} groupId
 * @property {any[]} voices
 * @property {number} start      Audio time of step `from`.
 * @property {number} from
 * @property {number} end        Audio time when the last note is over.
 * @property {number} stepSeconds
 * @property {Moment[]} moments
 * @property {boolean} forLesson True when it is the lesson's 'listen' stage playing.
 */

/**
 * The session's state. The functions that the parts add are on it too, so it
 * is typed loosely where it is passed around.
 * @typedef {object} Context
 * @property {Record<string, (...args: any[]) => any>} engine   Caught: never throws.
 * @property {Record<string, (...args: any[]) => any>} stage    Caught: never throws.
 * @property {() => number} random
 * @property {Record<string, any>} options
 * @property {string | null} preset
 * @property {boolean} finale
 * @property {ReturnType<typeof import('../core/held-notes.js').createHeldNotes>} held
 * @property {Map<string, number>} heldNotes   key -> note, for the snapshot
 * @property {Map<number, boolean>} buttonsDown selector buttons that are down
 * @property {Song[]} songs
 * @property {string[]} problems
 * @property {Song | null} song
 * @property {string | null} sectionId
 * @property {null | { sectionId: string, step: number }} pending  A section change waiting for the section playing now to end.
 * @property {number} sectionStart  The step where the section playing now began; repeats count their place from it.
 * @property {GroupState[]} groups
 * @property {string | null} selectedId
 * @property {import('../core/transport.js').Transport} transport
 * @property {ReturnType<typeof import('../core/transport.js').createLoopScheduler>} scheduler
 * @property {null | { groupId: string, lesson: Lesson }} lesson
 * @property {Preview | null} preview
 * @property {{ id: string, voice: any, when: number, end: number }[]} loopVoices  Repeat notes handed to the engine.
 * @property {import('./safe.js').ClockPair} now  Both clocks, read once at the start of the call.
 */

/** @param {any} ctx @param {any} id @returns {GroupState | null} */
export const find = (ctx, id) => ctx.groups.find((g) => g.id === id) || null;

/** The group named, or the selected one when none is named. @param {any} ctx @param {any} id */
export const target = (ctx, id) => (id === undefined || id === null ? find(ctx, ctx.selectedId) : find(ctx, id));

/** @param {any} ctx @param {GroupState} g */
export const lessonOn = (ctx, g) => !!ctx.lesson && ctx.lesson.groupId === g.id;

/** The part a group's follower runs over: the lesson's piece, or its whole part. @param {any} ctx @param {GroupState} g */
export function followPart(ctx, g) {
  if (lessonOn(ctx, g)) {
    const piece = lessonPiece(ctx.lesson.lesson);
    if (piece) return piece.part;
  }
  return g.part || NO_PART;
}

/** @param {any} ctx */
export const followOptions = (ctx) => ({
  mergeMs: ctx.options.mergeMs, wrongGraceMs: ctx.options.wrongGraceMs, anyOctave: ctx.options.anyOctave
});

/** @param {any} ctx */
export const loopRule = (ctx) => LOOP_RULES[ctx.options.loopRule] || LOOP_RULES.finishToggles;

/** @param {any} ctx @param {Part} part */
export const steps = (ctx, part) => partSteps(ctx.song, part);

/** The keys the player plays in a part, for the rule that gives every key its own step. @param {Part | null} part */
export const pitchesOf = (part) => (part ? momentsOf(part).flatMap((moment) => moment.notes) : []);

/**
 * A mover standing on `step`, whose home is still the lane's home.
 * @param {any} ctx
 * @param {StepLimits} limits
 * @param {number} step
 * @param {Part | null} part  The part the group plays now.
 */
export function newMover(ctx, limits, step, part) {
  const mover = createMover({
    rule: ctx.finale ? 'walkLoop' : ctx.options.movementRule,
    limits: Object.assign({}, limits, { home: step }),
    mergeMs: ctx.options.mergeMs,
    quickMs: ctx.options.quickMs,
    pitches: pitchesOf(part)
  });
  mover.setLimits(limits);
  return mover;
}

/**
 * Starts a group's follower afresh on what it follows now. The last wrong key
 * is forgotten with it, so an old "not that key" never hangs over a new start.
 * @param {any} ctx
 * @param {GroupState} g
 */
export function freshFollow(ctx, g) {
  g.follow = newFollow(followPart(ctx, g));
  g.verdict = null;
}
