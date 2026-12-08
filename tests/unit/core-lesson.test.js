// @ts-check
import { test, assert } from '../harness.js';
import { newLesson, lessonStep, lessonPiece } from '../../app/core/lesson.js';
import { newFollow, followNote, nextKeys } from '../../app/core/follower.js';
import { momentsOf } from '../../app/core/song.js';

const twoPhrases = {
  bars: 2,
  notes: [
    { at: 0, note: 64, len: 2 }, { at: 2, note: 62, len: 2 }, { at: 4, note: 60, len: 2 },
    { at: 14, note: 60 }, { at: 15, note: 62 }, { at: 16, note: 64 }, { at: 18, note: 66, ghost: true }, { at: 20, note: 67 }
  ]
};

/** Plays a piece right through with the follower and returns its events. */
function playThrough(piece) {
  let state = newFollow(piece.part);
  const events = [];
  let time = 0;
  for (const moment of momentsOf(piece.part)) {
    for (const note of moment.notes) {
      const result = followNote(state, note, time);
      state = result.state;
      events.push(...result.events);
    }
    time += 200;
  }
  return events;
}

test('a lesson goes listen, play for each phrase, then the whole part, then done', () => {
  let lesson = newLesson(twoPhrases);
  const seen = [];
  for (let guard = 0; guard < 20 && lesson.stage !== 'done'; guard++) {
    const piece = /** @type {any} */ (lessonPiece(lesson));
    seen.push(lesson.stage + ' ' + piece.kind + ' ' + piece.index);
    if (lesson.stage === 'listen') {
      lesson = lessonStep(lesson, { type: 'listened' });
    } else {
      for (const event of playThrough(piece)) lesson = lessonStep(lesson, event);
    }
  }
  assert.deepEqual(seen, [
    'listen phrase 0', 'play phrase 0', 'listen phrase 1', 'play phrase 1', 'whole whole 2'
  ]);
  assert.equal(lesson.stage, 'done');
  assert.equal(lessonPiece(lesson), null);
});

test('the piece is just the phrase, ready to preview, hint and follow', () => {
  const lesson = newLesson(twoPhrases);
  const first = /** @type {any} */ (lessonPiece(lesson));
  assert.equal(first.count, 2);
  assert.equal(first.from, 0);
  assert.equal(first.to, 6);
  assert.deepEqual(nextKeys(newFollow(first.part)), [64]);
  const second = /** @type {any} */ (lessonPiece(lessonStep(lessonStep(lessonStep(lesson, { type: 'listened' }), { type: 'skip' }), { type: 'listened' })));
  assert.equal(second.from, 14, 'the lead-in notes start the second phrase');
  assert.ok(second.part.notes.some((note) => note.ghost), 'ghost notes come along for the preview');
});

test('wrong notes and hits never move a lesson, and nothing moves backwards', () => {
  let lesson = lessonStep(newLesson(twoPhrases), { type: 'listened' });
  const before = lesson;
  lesson = lessonStep(lesson, { type: 'wrong' });
  lesson = lessonStep(lesson, { type: 'hit' });
  assert.equal(lesson, before);
  lesson = lessonStep(lesson, { type: 'finished' });
  assert.equal(lesson.index, 1);
  assert.equal(lesson.stage, 'listen');
  assert.equal(lessonStep(lesson, { type: 'finished' }), lesson, 'finishing while listening counts for nothing');
  lesson = lessonStep(lessonStep(lesson, { type: 'listened' }), { type: 'again' });
  assert.equal(lesson.stage, 'listen', 'again: hear it once more');
  assert.equal(lesson.index, 1, 'and the place is kept');
});

test('a part of one phrase has no whole-part round', () => {
  let lesson = newLesson({ bars: 1, notes: [{ at: 0, note: 60 }, { at: 2, note: 62 }] });
  lesson = lessonStep(lesson, { type: 'listened' });
  lesson = lessonStep(lesson, { type: 'finished' });
  assert.equal(lesson.stage, 'done');
});

test('a part with nothing to play is done at once', () => {
  assert.equal(newLesson({ bars: 1, notes: [] }).stage, 'done');
});
