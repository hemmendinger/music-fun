// @ts-check
import { test, assert } from '../harness.js';
import { newFollow, followNote, followTick, nextKeys, progress } from '../../app/core/follower.js';

const part = {
  bars: 1,
  notes: [
    { at: 0, note: 60 }, { at: 2, note: 62, ghost: true }, { at: 4, note: 64 },
    { at: 8, note: 60 }, { at: 8, note: 67 }, { at: 12, note: 62 }
  ]
};

/** Plays notes one after another, collecting every event. */
function play(state, presses, options) {
  const events = [];
  for (const [note, time] of presses) {
    const result = followNote(state, note, time, options);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

const types = (events) => events.map((event) => event.type + ':' + event.note);

test('playing the right keys in order, at any speed, finishes the part', () => {
  let state = newFollow(part);
  assert.deepEqual(nextKeys(state), [60]);
  assert.deepEqual(progress(state), { index: 0, total: 4, rounds: 0 });
  const result = play(state, [[60, 0], [64, 5000], [67, 5200], [60, 5210], [62, 9000]]);
  assert.deepEqual(result.events, [
    { type: 'hit', note: 60, index: 0, momentDone: true },
    { type: 'hit', note: 64, index: 1, momentDone: true },
    { type: 'hit', note: 67, index: 2, momentDone: false },
    { type: 'hit', note: 60, index: 2, momentDone: true },
    { type: 'hit', note: 62, index: 3, momentDone: true },
    { type: 'finished', rounds: 1 }
  ]);
  assert.deepEqual(progress(result.state), { index: 0, total: 4, rounds: 1 });
  assert.deepEqual(nextKeys(result.state), [60], 'ready at the first moment again');
});

test('a chord waits for all its keys, in any order', () => {
  let state = play(newFollow(part), [[60, 0], [64, 200]]).state;
  assert.deepEqual(nextKeys(state), [60, 67]);
  state = followNote(state, 60, 400).state;
  assert.deepEqual(nextKeys(state), [67]);
  assert.equal(progress(state).index, 2);
});

test('a wrong note is held back, then called wrong, and the place is kept', () => {
  let state = play(newFollow(part), [[60, 0]]).state;
  const first = followNote(state, 65, 200);
  assert.deepEqual(first.events, [], 'not yet: the right key may still come');
  const early = followTick(first.state, 220);
  assert.deepEqual(early.events, []);
  const tick = followTick(early.state, 231);
  assert.deepEqual(tick.events, [{ type: 'wrong', note: 65, wanted: [64] }]);
  assert.equal(progress(tick.state).index, 1, 'nothing moves back');
  const again = followNote(tick.state, 64, 400);
  assert.deepEqual(types(again.events), ['hit:64']);
});

test('a wrong note is also released by the next key, before it', () => {
  const state = play(newFollow(part), [[60, 0]]).state;
  const result = play(state, [[65, 200], [64, 400]]);
  assert.deepEqual(types(result.events), ['wrong:65', 'hit:64']);
});

test('fat finger: a stray key just before the right one is ignored', () => {
  const state = play(newFollow(part), [[60, 0]]).state;
  const result = play(state, [[65, 200], [64, 215]]);
  assert.deepEqual(types(result.events), ['ignored:65', 'hit:64']);
});

test('fat finger: a stray key at the same instant as the right one is ignored', () => {
  const state = play(newFollow(part), [[60, 0]]).state;
  const result = play(state, [[64, 200], [65, 200]]);
  assert.deepEqual(types(result.events), ['hit:64', 'ignored:65']);
  assert.deepEqual(types(followTick(result.state, 500).events), []);
});

test('fat finger: the next wanted key caught with the last one does not count twice', () => {
  const twoNotes = { bars: 1, notes: [{ at: 0, note: 52 }, { at: 4, note: 53 }, { at: 8, note: 55 }] };
  const result = play(newFollow(twoNotes), [[52, 1000], [53, 1000]]);
  assert.deepEqual(types(result.events), ['hit:52', 'ignored:53']);
  assert.equal(progress(result.state).index, 1);
});

test('fat finger: two stray keys at once give one wrong note', () => {
  const state = play(newFollow(part), [[60, 0]]).state;
  const result = play(state, [[65, 200], [66, 200]]);
  const tick = followTick(result.state, 300);
  assert.deepEqual(types(result.events.concat(tick.events)), ['ignored:66', 'wrong:65']);
});

test('the next key after the merge time counts again', () => {
  const state = play(newFollow(part), [[60, 0]]).state;
  const result = play(state, [[64, 31]]);
  assert.deepEqual(types(result.events), ['hit:64']);
});

test('any octave accepts the wanted key higher or lower', () => {
  const state = newFollow(part);
  assert.deepEqual(types(followNote(state, 72, 0, { anyOctave: true }).events), ['hit:72']);
  const strict = followNote(state, 72, 0);
  assert.deepEqual(followTick(strict.state, 100).events, [{ type: 'wrong', note: 72, wanted: [60] }]);
});

test('options change the merge and grace times', () => {
  const state = play(newFollow(part), [[60, 0]]).state;
  const options = { wrongGraceMs: 100, mergeMs: 5 };
  const result = play(state, [[65, 200], [64, 290]], options);
  assert.deepEqual(types(result.events), ['ignored:65', 'hit:64']);
});

test('a part with nothing to play ignores every key', () => {
  const state = newFollow({ notes: [{ at: 0, note: 60, ghost: true }] });
  assert.deepEqual(followNote(state, 60, 0).events, [{ type: 'ignored', note: 60 }]);
  assert.deepEqual(nextKeys(state), []);
});

test('the state passed in is never changed', () => {
  const state = newFollow(part);
  const copy = JSON.parse(JSON.stringify(state));
  play(state, [[60, 0], [61, 100], [64, 200]]);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), copy);
});
