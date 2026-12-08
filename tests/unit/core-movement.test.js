// @ts-check
import { test, assert } from '../harness.js';
import { MOVEMENT_RULES, RULE_LABELS, createMover } from '../../app/core/movement.js';
import { LOOP_RULES, LOOP_RULE_LABELS } from '../../app/core/loop-rules.js';
import { pickReaction } from '../../app/core/reactions.js';
import { REACTIONS } from '../../app/names.js';

const limits = { count: 12, min: 2, max: 5, home: 3 };

test('climb goes up and down with the tune and stops at the ends', () => {
  const { climb } = MOVEMENT_RULES;
  assert.deepEqual(climb({ step: 3, lastNote: null }, 60, limits), { step: 3, lastNote: 60, kind: 'same' });
  assert.deepEqual(climb({ step: 3, lastNote: 60 }, 60, limits), { step: 3, lastNote: 60, kind: 'same' });
  assert.deepEqual(climb({ step: 3, lastNote: 60 }, 62, limits), { step: 4, lastNote: 62, kind: 'up' });
  assert.deepEqual(climb({ step: 3, lastNote: 60 }, 58, limits), { step: 2, lastNote: 58, kind: 'down' });
  assert.deepEqual(climb({ step: 5, lastNote: 60 }, 62, limits), { step: 5, lastNote: 62, kind: 'blocked' });
  assert.deepEqual(climb({ step: 2, lastNote: 60 }, 58, limits), { step: 2, lastNote: 58, kind: 'blocked' });
});

test('walking the loop goes one step a note and wraps from max to min', () => {
  const { walkLoop } = MOVEMENT_RULES;
  assert.deepEqual(walkLoop({ step: 4, lastNote: null }, 60, limits), { step: 5, lastNote: 60, kind: 'right' });
  assert.deepEqual(walkLoop({ step: 5, lastNote: 60 }, 50, limits), { step: 2, lastNote: 50, kind: 'wrap' });
});

test('every rule has a plain label', () => {
  assert.deepEqual(Object.keys(RULE_LABELS), Object.keys(MOVEMENT_RULES));
  assert.deepEqual(Object.keys(LOOP_RULE_LABELS), Object.keys(LOOP_RULES));
});

test('the mover makes moves, quick ones closer together, and merges one-finger pairs', () => {
  const mover = createMover({ rule: 'climb', limits });
  assert.equal(mover.step, 3);
  assert.deepEqual(mover.note(60, 1000), { fromStep: 3, toStep: 3, kind: 'same', quick: false });
  assert.deepEqual(mover.note(62, 1100), { fromStep: 3, toStep: 4, kind: 'up', quick: true });
  assert.equal(mover.note(61, 1110), null, 'a neighbour caught by the same finger');
  // 62 is still remembered (the higher of the pair), so 61 now is lower.
  assert.deepEqual(mover.note(61, 1500), { fromStep: 4, toStep: 3, kind: 'down', quick: false });
  assert.equal(mover.note(64, 1500), null);
  assert.deepEqual(mover.note(63, 2000), { fromStep: 3, toStep: 2, kind: 'down', quick: false }, '64 was kept, so 63 is lower');
});

test('the mover changes rule and limits, and resets to home', () => {
  const mover = createMover({ rule: 'walkLoop', limits, mergeMs: 10, quickMs: 50 });
  assert.equal(mover.note(60, 0).kind, 'right');
  assert.equal(mover.note(60, 20).quick, true);
  assert.equal(mover.step, 5);
  assert.equal(mover.note(60, 100).kind, 'wrap');
  mover.setRule('nonsense');
  assert.equal(mover.rule, 'walkLoop');
  mover.setRule('climb');
  assert.equal(mover.rule, 'climb');
  mover.setLimits({ count: 12, min: 6, max: 10, home: 8 });
  assert.equal(mover.step, 6, 'kept inside the new limits');
  mover.reset();
  assert.equal(mover.step, 8);
  assert.equal(mover.note(70, 0).kind, 'same', 'after a reset there is no last note');
});

test('loop rules', () => {
  const { finishToggles, finishStarts, manual } = LOOP_RULES;
  assert.equal(finishToggles('finished', false), 'start');
  assert.equal(finishToggles('finished', true), 'stop');
  assert.equal(finishToggles('button', false), 'start');
  assert.equal(finishToggles('button', true), 'stop');
  assert.equal(finishStarts('finished', false), 'start');
  assert.equal(finishStarts('finished', true), null);
  assert.equal(finishStarts('button', true), 'stop');
  assert.equal(finishStarts('button', false), 'start');
  assert.equal(manual('finished', false), null);
  assert.equal(manual('finished', true), null);
  assert.equal(manual('button', false), 'start');
  assert.equal(manual('button', true), 'stop');
});

test('reactions: a named one, none, or a random one that avoids repeating', () => {
  assert.equal(pickReaction('fall'), 'fall');
  assert.equal(pickReaction('none'), null);
  assert.equal(pickReaction('nonsense'), null);
  assert.equal(pickReaction('random', () => 0), REACTIONS[0]);
  assert.equal(pickReaction('random', () => 0.9999), REACTIONS[REACTIONS.length - 1]);
  for (const last of REACTIONS) {
    for (const r of [0, 0.3, 0.6, 0.99]) {
      const picked = pickReaction('random', () => r, last);
      assert.ok(REACTIONS.includes(/** @type {string} */ (picked)) && picked !== last);
    }
  }
  assert.equal(pickReaction('random', () => 1), REACTIONS[REACTIONS.length - 1], 'a random of exactly 1 stays in range');
});
