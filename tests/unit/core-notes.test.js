// @ts-check
import { test, assert } from '../harness.js';
import { noteName, noteNumber, pitchClass, isBlackKey } from '../../app/core/notes.js';

test('note names match the keyboard labels', () => {
  assert.equal(noteName(60), 'C4');
  assert.equal(noteName(41), 'F2');
  assert.equal(noteName(72), 'C5');
  assert.equal(noteName(42), 'F#2');
  assert.equal(noteName(0), 'C-1');
  assert.equal(noteName(127), 'G9');
});

test('names turn back into numbers, flats and sharps alike', () => {
  for (let n = 0; n <= 127; n++) assert.equal(noteNumber(noteName(n)), n, noteName(n));
  assert.equal(noteNumber('Bb3'), 58);
  assert.equal(noteNumber('a#3'), 58);
  assert.equal(noteNumber('C-1'), 0);
  assert.equal(noteNumber('H2'), null);
  assert.equal(noteNumber(''), null);
});

test('pitch class and black keys', () => {
  assert.equal(pitchClass(60), 0);
  assert.equal(pitchClass(63), 3);
  assert.equal(pitchClass(-1), 11);
  assert.deepEqual([60, 61, 62, 63, 64, 65, 66].map(isBlackKey), [false, true, false, true, false, false, true]);
});
