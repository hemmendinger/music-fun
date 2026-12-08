// @ts-check
import { test, assert } from '../harness.js';
import { MOVEMENT_RULES, RULE_LABELS, createMover, pitchStep } from '../../app/core/movement.js';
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

test('every note has its own step: the keys of the part are spread over the lane and centred on it', () => {
  const wide = { count: 12, min: 3, max: 11, home: 6 };
  // Seven keys on nine steps: one step each, with a spare step at either end.
  const keys = [52, 55, 57, 59, 60, 62, 64];
  assert.deepEqual(keys.map((key) => pitchStep(key, keys, wide)), [4, 5, 6, 7, 8, 9, 10]);
  // A single key stands in the middle.
  assert.equal(pitchStep(60, [60], wide), 7);
  // More keys than steps are squeezed evenly, the lowest and highest at the ends.
  const many = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56];
  assert.equal(pitchStep(40, many, wide), 3);
  assert.equal(pitchStep(48, many, wide), 7);
  assert.equal(pitchStep(56, many, wide), 11);
  // A key that is not in the part stands where it would fall among those that are.
  assert.equal(pitchStep(58, keys, wide), 7, 'between 57 and 59 it takes the step of the next key up');
  assert.equal(pitchStep(20, keys, wide), 4);
  assert.equal(pitchStep(100, keys, wide), 10);
});

test('the pitch rule goes straight to the step of the key, and a tune that repeats never drifts', () => {
  const wide = { count: 12, min: 3, max: 11, home: 6 };
  const { pitch } = MOVEMENT_RULES;
  const keys = [52, 55, 57, 59, 60, 62, 64];
  assert.deepEqual(pitch({ step: 6, lastNote: null }, 62, wide, { pitches: keys }), { step: 9, lastNote: 62, kind: 'up' });
  assert.deepEqual(pitch({ step: 9, lastNote: 62 }, 52, wide, { pitches: keys }), { step: 4, lastNote: 52, kind: 'down' });
  assert.deepEqual(pitch({ step: 4, lastNote: 52 }, 52, wide, { pitches: keys }), { step: 4, lastNote: 52, kind: 'same' });
  // With no part to go by, it moves one step at a time like the climbing rule.
  assert.deepEqual(pitch({ step: 6, lastNote: 60 }, 62, wide, { pitches: [] }), { step: 7, lastNote: 62, kind: 'up' });
  assert.deepEqual(pitch({ step: 6, lastNote: 60 }, 62, wide), { step: 7, lastNote: 62, kind: 'up' });

  // A tune with more steps down than up: the climbing rule ends up stuck at the low end, this one does not.
  const tune = [52, 57, 64, 62, 59, 57, 55, 57, 55, 57, 52];
  const byPitch = createMover({ rule: 'pitch', limits: wide, pitches: tune });
  const byClimb = createMover({ rule: 'climb', limits: wide });
  const rounds = [];
  let time = 0;
  for (let round = 0; round < 6; round++) {
    const steps = [];
    for (const key of tune) {
      time += 200;
      byClimb.note(key, time);
      steps.push(/** @type {any} */ (byPitch.note(key, time)).toStep);
    }
    rounds.push(steps.join(','));
  }
  assert.equal(new Set(rounds).size, 1, 'every round traces the same steps');
  // Six different keys (52, 55, 57, 59, 62, 64) take steps 4 to 9.
  assert.equal(rounds[0], '4,6,9,8,7,6,5,6,5,6,4');
  assert.equal(byClimb.step, wide.min, 'the climbing rule has drifted to the low end');
});

test('the mover takes the keys of a new part, in any order and with repeats', () => {
  const wide = { count: 12, min: 3, max: 11, home: 6 };
  const mover = createMover({ rule: 'pitch', limits: wide });
  assert.equal(/** @type {any} */ (mover.note(60, 0)).kind, 'same', 'no keys yet: one step at a time, and the first note stays put');
  mover.setPitches([64, 60, 62, 60, 64]);
  assert.deepEqual(mover.note(64, 1000), { fromStep: 6, toStep: 8, kind: 'up', quick: false });
  assert.deepEqual(mover.note(60, 2000), { fromStep: 8, toStep: 6, kind: 'down', quick: false });
  mover.setPitches(/** @type {any} */ (null));
  assert.deepEqual(mover.note(72, 3000), { fromStep: 6, toStep: 7, kind: 'up', quick: false });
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
