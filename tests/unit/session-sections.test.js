// @ts-check
// Changing section, with the clock stopped and with it running.

import { test, assert } from '../harness.js';
import { makeRig, bassRows, near } from './session-fakes.test.js';

const rounded = (plays) => plays.map((p) => [p.note, Math.round(p.when * 1000) / 1000]);

test('with the clock stopped, a section changes at once', () => {
  const rig = makeRig();
  rig.session.selectGroup('lead');
  rig.session.selectSection('b');
  const snap = rig.snap();
  assert.deepEqual(snap.sections.map((s) => [s.id, s.current, s.waiting]), [['a', false, false], ['b', true, false], ['c', false, false]]);
  assert.deepEqual(snap.selected.moments, [{ at: 0, notes: [67] }, { at: 4, notes: [69] }], 'the lead has its part B');
  assert.equal(rig.group('drums').resting, true);
  assert.equal(rig.group('pad').resting, true);
  assert.ok(rig.stageCalls('setGroupState', 'drums').some((call) => call.args[1].resting === true));
  rig.session.selectSection('c');
  assert.equal(rig.group('pad').resting, false);
  assert.ok(rig.stageCalls('setGroupState', 'pad').some((call) => call.args[1].resting === false));
});

test('with the clock running, the change waits for the bar line; the same part carries on, a resting group stops', () => {
  const rig = makeRig({ options: { loopEntry: 'nextStep' } });
  rig.playRows(bassRows(10));
  rig.playRows([[11.6, 60], [11.7, 63], [11.8, 60], [11.9, 63]], 'drums');
  assert.equal(rig.group('drums').repeating, true);
  rig.runTo(12.2);
  rig.session.selectSection('b');

  let snap = rig.snap();
  assert.deepEqual(snap.sections.map((s) => [s.id, s.current, s.waiting]), [['a', true, false], ['b', false, true], ['c', false, false]]);
  rig.runTo(13.95);
  assert.equal(rig.snap().sections[0].current, true, 'everything follows the old section until the bar line');
  assert.equal(rig.group('drums').repeating, true);

  rig.runTo(14.05);
  snap = rig.snap();
  assert.equal(snap.sections[1].current, true);
  assert.equal(snap.sections[1].waiting, false);
  assert.equal(rig.group('drums').repeating, false);
  assert.equal(rig.group('drums').resting, true);
  assert.equal(rig.group('bass').repeating, true, 'the bass has the very same part in B');
  assert.ok(rig.stageCalls('setGroupState', 'drums').some((call) => call.args[1].looping === false));

  rig.runTo(16.5);
  const drums = rig.plays('drums');
  assert.ok(drums.length > 0);
  assert.ok(drums.every((p) => p.when < 14 - 1e-9), 'no drums from the bar line on');
  assert.ok(rig.plays('bass').some((p) => near(p.when, 16) && p.note === 45), 'the bass goes on in time');
  assert.equal(rig.snap().clock.running, true);
  assert.deepEqual(rig.session.faults(), []);
});

/** Lead played through in section a, and its repeat started from the button. */
function leadRepeating(earnB, sectionCarry = 'always') {
  const rig = makeRig({ options: { loopRule: 'manual', sectionCarry } });
  rig.session.selectGroup('lead');
  if (earnB) {
    rig.session.selectSection('b');
    rig.playRows([[10, 67], [10.5, 69]]);
    assert.equal(rig.group('lead').earned, true);
    rig.session.selectSection('a');
    assert.equal(rig.group('lead').earned, false, 'part A is not earned yet');
  }
  rig.runTo(11);
  rig.session.loopButton();
  rig.runTo(12);
  rig.session.selectSection('b');
  return rig;
}

test('a repeating part carries on at the bar line with its part for the new section, played before or not', () => {
  for (const earnB of [true, false]) {
    const rig = leadRepeating(earnB);
    // The clock started at 11.1 s, so the next bar line is at 13.1 s.
    rig.runTo(15.2);
    assert.equal(rig.snap().sections[1].current, true);
    assert.equal(rig.group('lead').repeating, true);
    const after = rounded(rig.plays('lead').filter((p) => p.when > 13.05));
    assert.deepEqual(after, [[67, 13.1], [69, 13.6], [67, 15.1]]);
    assert.deepEqual(rig.session.faults(), []);
  }
});

test('with sectionCarry "earned", a part the player has earned in the new section carries on at the bar line', () => {
  const rig = leadRepeating(true, 'earned');
  rig.runTo(15.2);
  assert.equal(rig.snap().sections[1].current, true);
  assert.equal(rig.group('lead').repeating, true);
  const after = rounded(rig.plays('lead').filter((p) => p.when > 13.05));
  assert.deepEqual(after, [[67, 13.1], [69, 13.6], [67, 15.1]]);
});

test('with sectionCarry "earned", a part the player has not earned stops at the bar line, and the clock with it', () => {
  const rig = leadRepeating(false, 'earned');
  rig.runTo(13.05);
  assert.equal(rig.group('lead').repeating, true);
  rig.runTo(13.2);
  assert.equal(rig.snap().sections[1].current, true);
  assert.equal(rig.group('lead').repeating, false);
  assert.equal(rig.snap().clock.running, false);
  rig.runTo(16);
  assert.ok(rig.plays('lead').every((p) => p.when < 13.1 - 1e-9));
});

test('a second choice before the bar line replaces the first; choosing the current one again cancels', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  rig.runTo(12.2);
  rig.session.selectSection('b');
  rig.session.selectSection('c');
  assert.deepEqual(rig.snap().sections.map((s) => s.waiting), [false, false, true]);
  rig.runTo(14.1);
  assert.equal(rig.snap().sections[2].current, true);
  assert.equal(rig.group('bass').repeating, true);
  assert.ok(rig.plays('bass').some((p) => near(p.when, 14) && p.note === 41), 'the bass carries on with its part C');
  assert.ok(!rig.plays('bass').some((p) => p.when > 14 - 1e-9 && p.note === 45), 'and no longer plays part A');
  assert.equal(rig.snap().clock.running, true);

  const again = makeRig();
  again.playRows(bassRows(10));
  again.runTo(12.2);
  again.session.selectSection('c');
  again.session.selectSection('a');
  assert.ok(again.snap().sections.every((s) => !s.waiting));
  again.runTo(16.1);
  assert.equal(again.snap().sections[0].current, true);
  assert.equal(again.group('bass').repeating, true);
  assert.ok(again.plays('bass').some((p) => near(p.when, 16) && p.note === 45), 'the bass part A plays on');
});

test('stopping the last repeat while a change waits makes the change at once', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  rig.runTo(12.2);
  rig.session.selectSection('b');
  rig.session.stopLoops();
  assert.equal(rig.snap().sections[1].current, true);
  assert.equal(rig.snap().clock.running, false);
});

test('unknown sections are ignored', () => {
  const rig = makeRig();
  rig.session.selectSection('nope');
  rig.session.selectSection(undefined);
  rig.session.selectSection({});
  assert.equal(rig.snap().sections[0].current, true);
  assert.deepEqual(rig.session.faults(), []);
});
