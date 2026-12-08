// @ts-check
// Teach mode as plain state. A part is taught a phrase at a time: the page
// plays the phrase ('listen'), then the player plays it ('play') until they get
// through it once; then the next phrase. After the last phrase, if there was
// more than one, the player plays the whole part ('whole'). Then 'done'.
//
// The app drives it:
//   let lesson = newLesson(part);
//   const piece = lessonPiece(lesson);           // what to preview, hint and follow now
//   lesson = lessonStep(lesson, { type: 'listened' });   // the page finished playing it
//   lesson = lessonStep(lesson, followerEvent);   // a 'finished' moves on; others change nothing
//
// Nothing ever moves a lesson backwards except 'again', which asks to hear
// the current phrase once more without losing the place.

import { phrasesOf } from './song.js';

/** @typedef {import('../types.js').Part} Part */
/** @typedef {import('./song.js').Phrase} Phrase */

/**
 * @typedef {object} Lesson
 * @property {Part} part
 * @property {Phrase[]} phrases
 * @property {number} index    The phrase being taught.
 * @property {'listen' | 'play' | 'whole' | 'done'} stage
 */

/**
 * @typedef {object} LessonPiece
 * @property {'phrase' | 'whole'} kind
 * @property {number} index      Phrase number, from 0. For the whole part, the number of phrases.
 * @property {number} count      Number of phrases.
 * @property {number} from       Step where the piece starts in the part (below 0 for lead-in notes).
 * @property {number} to         The step after its last note.
 * @property {Part} part         Just this piece, to preview, hint and follow (pass it to newFollow).
 */

/**
 * @param {Part} part
 * @param {{ gapSteps?: number, barSteps?: number }} [options]  barSteps: stepsPerBar of the song.
 * @returns {Lesson}
 */
export function newLesson(part, options = {}) {
  const phrases = phrasesOf(part, options.gapSteps, options.barSteps);
  return { part, phrases, index: 0, stage: phrases.length ? 'listen' : 'done' };
}

/**
 * The lesson after something happened.
 * @param {Lesson} lesson
 * @param {{ type: string }} event
 *   'listened': the page finished playing the phrase.
 *   'finished': the follower says the player got through the piece.
 *   'again': hear the current phrase again.
 *   'skip': go on as if the player had got through.
 *   Anything else (a hit, a wrong note) changes nothing.
 * @returns {Lesson}
 */
export function lessonStep(lesson, event) {
  const type = event && event.type;
  const { stage } = lesson;
  if (stage === 'done') return lesson;
  if (type === 'listened' && stage === 'listen') return Object.assign({}, lesson, { stage: 'play' });
  if (type === 'again' && stage === 'play') return Object.assign({}, lesson, { stage: 'listen' });
  if ((type === 'finished' && stage !== 'listen') || type === 'skip') return moveOn(lesson);
  return lesson;
}

function moveOn(lesson) {
  if (lesson.stage === 'whole') return Object.assign({}, lesson, { stage: 'done' });
  const index = lesson.index + 1;
  if (index < lesson.phrases.length) return Object.assign({}, lesson, { index, stage: 'listen' });
  if (lesson.phrases.length > 1) return Object.assign({}, lesson, { index: lesson.phrases.length, stage: 'whole' });
  return Object.assign({}, lesson, { stage: 'done' });
}

/**
 * The piece of the part being taught right now, or null when the lesson is done.
 * @param {Lesson} lesson
 * @returns {LessonPiece | null}
 */
export function lessonPiece(lesson) {
  const count = lesson.phrases.length;
  if (lesson.stage === 'done') return null;
  if (lesson.stage === 'whole') {
    const lastAt = Math.max(...lesson.part.notes.map((note) => note.at + (note.len || 1)));
    return { kind: 'whole', index: count, count, from: 0, to: lastAt, part: lesson.part };
  }
  const phrase = lesson.phrases[lesson.index];
  return {
    kind: 'phrase',
    index: lesson.index,
    count,
    from: phrase.from,
    to: phrase.to,
    part: { bars: lesson.part.bars, notes: phrase.notes }
  };
}
