// @ts-check
// The session with keys played on it: sound, moves, celebrations, repeats,
// wrong keys, keys held across changes, and panic.

import { test, assert } from '../harness.js';
import { makeRig, bassRows, ms, STEP, near } from './session-fakes.test.js';

test('playing a part through: a sound for every key, one move a moment, a cheer, and the repeat lined up on the last key', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));

  const ons = rig.engineCalls('noteOn');
  assert.deepEqual(ons.map((call) => [call.args[0], call.args[1], call.args[2]]),
    [['bass', 45, 100], ['bass', 48, 100], ['bass', 50, 100], ['bass', 52, 100]]);
  assert.ok(rig.keysAllEnded(), 'every key that went down was ended');

  const steps = rig.stageCalls('step', 'bass').filter((call) => call.args[2] <= ms(11.5));
  assert.deepEqual(steps.map((call) => call.args[1].kind), ['same', 'up', 'up', 'up']);
  assert.deepEqual(steps.map((call) => call.args[2]), [ms(10), ms(10.5), ms(11), ms(11.5)]);

  assert.deepEqual(rig.stageCalls('routine').map((call) => call.args), [['bass', 'cheer', ms(11.5)]]);
  assert.ok(rig.stageCalls('setGroupState', 'bass').some((call) => call.args[1].looping === true));

  const bass = rig.group('bass');
  assert.equal(bass.repeating, true);
  assert.equal(bass.earned, true);
  assert.deepEqual(bass.progress, { index: 0, total: 4, rounds: 1 });
  assert.equal(rig.snap().clock.running, true);

  // The clock was started so that the last key (11.5 s) sits on step 12: step 0 was at 10.0.
  rig.runTo(12.2);
  const played = rig.plays('bass');
  assert.ok(played.length >= 2);
  assert.ok(near(played[0].when, 10 + 14 * STEP), 'the repeat goes on from the step after the last key: the ghost on step 14');
  assert.equal(played[0].note, 40);
  assert.ok(near(played[1].when, 12.0), 'then the top of the part, on the bar line');
  assert.equal(played[1].note, 45);
});

test('the repeat plays the right notes at the right times, round after round', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  const stepsBefore = rig.stageCalls('step', 'bass').length;
  rig.runTo(16.1);

  const played = rig.plays('bass').map((p) => [p.note, Math.round(p.when * 1000) / 1000, Math.round(p.seconds * 1000) / 1000, p.options]);
  assert.deepEqual(played, [
    [40, 11.75, 0.1, {}],
    [45, 12, 0.2, {}], [48, 12.5, 0.2, {}], [50, 13, 0.2, {}], [52, 13.5, 0.2, { slideFrom: 50 }], [40, 13.75, 0.1, {}],
    [45, 14, 0.2, {}], [48, 14.5, 0.2, {}], [50, 15, 0.2, {}], [52, 15.5, 0.2, { slideFrom: 50 }], [40, 15.75, 0.1, {}],
    [45, 16, 0.2, {}]
  ]);

  // Ghost notes sound but move nobody; the others move the dancers at their own time.
  const moves = rig.stageCalls('step', 'bass').slice(stepsBefore);
  assert.deepEqual(moves.map((call) => call.args[2]), [12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5, 16].map(ms));
  assert.deepEqual(moves.slice(0, 4).map((call) => call.args[1].kind), ['down', 'up', 'up', 'up']);

  // The beats light the lamps, the first of each bar a downbeat.
  const beats = rig.stageCalls('beat').map((call) => [call.args[0], call.args[1]]);
  assert.deepEqual(beats.filter(([time]) => time >= ms(12) && time <= ms(14)),
    [[ms(12), true], [ms(12.5), false], [ms(13), false], [ms(13.5), false], [ms(14), true]]);

  rig.setTime(13.1);
  rig.session.tick();
  assert.equal(rig.snap().selected.repeatMoment, 2, 'the repeat is on the third moment');
  assert.deepEqual(rig.snap().clock, { running: true, bar: 2, beat: 3 });

  // The same moment one time round later has the next round's number, so the two can be told apart.
  const round = rig.snap().selected.repeatRound;
  assert.equal(typeof round, 'number');
  rig.setTime(13.4);
  rig.session.tick();
  assert.equal(rig.snap().selected.repeatRound, round, 'the round stays the same within one time round');
  rig.setTime(15.1);
  rig.session.tick();
  assert.equal(rig.snap().selected.repeatMoment, 2);
  assert.equal(rig.snap().selected.repeatRound, round + 1);
});

test('free play: keys sound and move the dancers, but nothing is asked for and no key is wrong', () => {
  const rig = makeRig();
  // Half way through the part, then free play is switched on.
  rig.playRows([[10, 45], [10.5, 48]]);
  assert.equal(rig.group('bass').progress.index, 2);
  rig.session.setFreePlay(true);
  let snap = rig.snap();
  assert.equal(snap.freePlay, true);
  assert.equal(snap.selected.next, -1, 'no key is next');
  assert.deepEqual(snap.selected.wanted, [], 'no key is wanted');
  assert.equal(rig.group('bass').progress.index, 0, 'the half-played part is forgotten');

  // A key the part does not have: it sounds, the dancers move, and nobody reacts.
  const stepsBefore = rig.stageCalls('step', 'bass').length;
  rig.playRows([[11, 61], [11.5, 70], [12, 41]]);
  assert.deepEqual(rig.engineCalls('noteOn').slice(-3).map((call) => [call.args[0], call.args[1]]), [['bass', 61], ['bass', 70], ['bass', 41]]);
  assert.ok(rig.keysAllEnded());
  assert.equal(rig.stageCalls('step', 'bass').length, stepsBefore + 3, 'each key moved the dancers');
  assert.equal(rig.stageCalls('react').length, 0, 'no wrong-note reaction');
  assert.equal(rig.snap().selected.verdict, null, 'no key is called right or wrong');

  // The whole part, played exactly: no cheer, no repeat starting by itself, nothing earned.
  rig.playRows(bassRows(13));
  assert.equal(rig.stageCalls('routine').length, 0);
  assert.equal(rig.group('bass').repeating, false);
  assert.equal(rig.group('bass').earned, false);
  assert.equal(rig.snap().clock.running, false);
  assert.deepEqual(rig.group('bass').progress, { index: 0, total: 4, rounds: 0 });

  // No lessons in free play.
  rig.session.startLesson('bass');
  assert.equal(rig.snap().lesson, null);

  // The Repeat button still works, and a key over a repeat moves nobody: the repeat does.
  rig.session.loopButton();
  assert.equal(rig.group('bass').repeating, true);
  rig.runTo(16);
  assert.ok(rig.plays('bass').length > 0, 'the repeat plays');
  const during = rig.stageCalls('step', 'bass').filter((call) => call.args[2] === ms(16.01)).length;
  rig.setTime(16.01);
  rig.press(61);
  rig.release(61);
  assert.equal(rig.stageCalls('step', 'bass').filter((call) => call.args[2] === ms(16.01)).length, during, 'the key over the repeat moved nobody');
  assert.equal(rig.stageCalls('react').length, 0);

  // Preview still works too.
  rig.session.preview('lead');
  assert.equal(rig.snap().preview.playing, true);
  rig.session.stopPreview();

  // Switched off again, the part is followed from its top.
  rig.session.loopButton();
  rig.session.setFreePlay(false);
  snap = rig.snap();
  assert.equal(snap.freePlay, false);
  assert.equal(snap.selected.next, 0);
  assert.deepEqual(snap.selected.wanted, [45]);
  assert.equal(JSON.stringify(rig.session.faults()), '[]');
});

test('free play: switching it on ends a lesson, and repeats carry over a section change though nothing was played through', () => {
  const rig = makeRig({ options: { sectionCarry: 'earned' } });
  rig.session.startLesson('bass');
  assert.ok(rig.snap().lesson, 'a lesson is on');
  rig.session.setFreePlay(true);
  assert.equal(rig.snap().lesson, null, 'free play ended it');
  assert.equal(rig.snap().preview.playing, false, 'and its listening');

  // The lead has a different part in B, which nobody has played through.
  rig.session.loopButton('lead');
  rig.runTo(10.5);
  rig.session.selectSection('b');
  rig.runTo(13);
  assert.equal(rig.snap().sections.find((s) => s.current).id, 'b');
  assert.equal(rig.group('lead').repeating, true, 'the lead repeat carried on into B');

  // The same without free play: with "only parts you have played through", it stops at B.
  const strict = makeRig({ options: { sectionCarry: 'earned' } });
  strict.session.loopButton('lead');
  strict.runTo(10.5);
  strict.session.selectSection('b');
  strict.runTo(13);
  assert.equal(strict.group('lead').repeating, false);
});

test('the stage is told of every note a repeat plays, ghosts included, and of the cut when it stops', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  rig.runTo(14.1);
  const told = rig.stageCalls('autoNote').map((call) => [call.args[0], call.args[1], call.args[2], call.args[3], Math.round(call.args[4])]);
  const played = rig.plays('bass').map((p) => ['repeat', 'bass', p.note, ms(p.when), Math.round(p.seconds * 1000)]);
  assert.ok(played.length >= 6, 'the repeat has played a round');
  assert.deepEqual(told, played, 'one for each note handed to the engine: its key, its time, its length');
  assert.ok(told.some(([, , note]) => note === 40), 'the ghost note too: it sounds, so it is told');

  const before = rig.stageCalls('autoCut').length;
  rig.session.loopButton();
  const cuts = rig.stageCalls('autoCut').slice(before).map((call) => call.args);
  assert.ok(cuts.some(([kind, id, , sounding]) => kind === 'repeat' && id === 'bass' && sounding === false), 'the bass repeat is cut from the next step');
});

test('playing the part again stops the repeat from the next step, and the clock with it', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  const playerSteps = () => rig.stageCalls('step', 'bass').filter((call) => [14.06, 14.56, 15.06, 15.4].map(ms).includes(call.args[2]));
  rig.playRows([[14.06, 45], [14.56, 48], [15.06, 50]]);
  rig.runTo(15.4);
  const before = rig.plays('bass').length;
  assert.ok(rig.plays('bass').some((p) => near(p.when, 15.5)), 'the note on 15.5 s is already with the engine');
  rig.press(52);

  assert.equal(rig.group('bass').repeating, false);
  assert.equal(rig.snap().clock.running, false, 'the last repeat stopping stops the clock');
  const cut = rig.engineCalls('cut').map((call) => call.args[0]);
  const at155 = rig.plays('bass').find((p) => near(p.when, 15.5));
  assert.ok(at155 && cut.includes(at155.voice), 'the note after the stop is cut');
  assert.equal(playerSteps().length, 0, 'while it repeated, the player\'s keys moved nobody');
  assert.equal(rig.stageCalls('routine').length, 1, 'no second cheer while it was repeating');

  rig.release(52);
  rig.runTo(18);
  assert.equal(rig.plays('bass').length, before, 'nothing more is played');
  assert.ok(rig.stageCalls('setGroupState', 'bass').some((call) => call.args[1].looping === false));
});

test('the loop rules: finishStarts keeps it going until the button; manual waits for the button', () => {
  const rig = makeRig({ options: { loopRule: 'finishStarts' } });
  rig.playRows(bassRows(10));
  assert.equal(rig.group('bass').repeating, true);
  rig.playRows(bassRows(12.03));
  assert.equal(rig.group('bass').repeating, true, 'finishing again does not stop it');
  rig.session.loopButton();
  assert.equal(rig.group('bass').repeating, false);
  assert.equal(rig.snap().clock.running, false);

  const manual = makeRig({ options: { loopRule: 'manual' } });
  manual.playRows(bassRows(10));
  assert.equal(manual.group('bass').repeating, false, 'finishing starts nothing');
  assert.equal(manual.group('bass').earned, true);
  assert.equal(manual.stageCalls('routine').length, 1, 'but it is still cheered');
  manual.runTo(12);
  manual.session.loopButton('bass');
  assert.equal(manual.group('bass').repeating, true);
  manual.runTo(12.3);
  const first = manual.plays('bass')[0];
  assert.ok(near(first.when, 12.1) && first.note === 45, 'from the button, the part starts from the top a moment later');
  manual.session.loopButton('bass');
  assert.equal(manual.group('bass').repeating, false);

  const toggles = makeRig();
  toggles.session.loopButton('bass');
  assert.equal(toggles.group('bass').repeating, true, 'finishToggles: the button starts it');
  toggles.session.loopButton('bass');
  assert.equal(toggles.group('bass').repeating, false, 'and stops it');
});

test('a second group joins a running clock on the next bar line, in step with the first', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  rig.session.selectGroup('lead');
  rig.playRows([[12.3, 64], [12.4, 62], [12.5, 60], [12.6, 57]]);
  assert.equal(rig.group('lead').repeating, true);
  rig.runTo(15.5);
  const lead = rig.plays('lead').map((p) => [p.note, Math.round(p.when * 1000) / 1000]);
  assert.deepEqual(lead, [[64, 14], [62, 14.25], [60, 15], [57, 15.25]], 'from bar 3 (14 s), on the same grid as the bass');
  assert.ok(rig.plays('bass').some((p) => near(p.when, 14) && p.note === 45), 'both start the bar together');
});

test('with loopEntry "nextStep" a joining part comes in on the next small step', () => {
  const rig = makeRig({ options: { loopEntry: 'nextStep' } });
  rig.playRows(bassRows(10));
  rig.session.selectGroup('lead');
  rig.playRows([[12.3, 64], [12.4, 62], [12.5, 60], [12.6, 57]]);
  rig.runTo(14.1);
  const lead = rig.plays('lead').map((p) => [p.note, Math.round(p.when * 1000) / 1000]);
  // Joining at step 22 (12.75 s), which is place 6 of the part: its next notes are on places 8 and 10.
  assert.deepEqual(lead, [[60, 13], [57, 13.25], [64, 14]]);
});

test('wrong keys: a reaction after the grace time, the place kept, one-finger pairs forgiven', () => {
  const rig = makeRig();
  rig.setTime(10);
  rig.press(47);
  assert.equal(rig.stageCalls('react').length, 0, 'held back for a moment');
  assert.equal(rig.snap().selected.verdict, null);
  rig.runTo(10.05);
  assert.deepEqual(rig.stageCalls('react').map((call) => call.args), [['bass', 'stumble', ms(10.05)]]);
  assert.deepEqual(rig.snap().selected.verdict, { type: 'wrong', note: 47, timeMs: ms(10.05) });
  assert.equal(rig.snap().selected.next, 0, 'still waiting for the first moment');
  assert.deepEqual(rig.snap().selected.wanted, [45]);

  rig.press(45);
  assert.equal(rig.snap().selected.next, 1);
  assert.deepEqual(rig.snap().selected.verdict, { type: 'hit', note: 45, timeMs: ms(10.05) });

  // The right key with its neighbour at the same instant, either way round.
  rig.runTo(10.5);
  rig.press(48);
  rig.press(49);
  rig.runTo(11);
  rig.press(51);
  rig.press(50);
  rig.runTo(11.3);
  assert.equal(rig.stageCalls('react').length, 1, 'no reaction for the neighbours');
  assert.equal(rig.snap().selected.next, 3);

  rig.press(30);
  rig.runTo(11.4);
  assert.equal(rig.stageCalls('react')[1].args[1], 'fall', 'a different reaction from last time');
});

test('no reaction while the part repeats, but the verdict is still shown', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  rig.runTo(12.2);
  rig.press(30);
  rig.runTo(12.4);
  assert.equal(rig.stageCalls('react').length, 0);
  assert.equal(rig.snap().selected.verdict.type, 'wrong');
});

test('a key held across a group change keeps and ends its own sound; a key pressed twice ends the first sound', () => {
  const rig = makeRig();
  rig.press(60);
  rig.session.selectGroup('lead');
  assert.deepEqual(rig.snap().selected.held, [60]);
  rig.release(60);
  const off = rig.engineCalls('noteOff');
  assert.equal(off.length, 1);
  assert.equal(off[0].args[0].instrument, 'bass', 'the bass sound it started is the one ended');

  rig.press(64);
  rig.press(64);
  const names = rig.engine.calls.map((call) => call.name).filter((name) => name === 'noteOn' || name === 'noteOff');
  assert.deepEqual(names.slice(-3), ['noteOn', 'noteOff', 'noteOn'], 'the earlier sound ends before the new one starts');
  rig.release(64);
  assert.ok(rig.keysAllEnded());
  assert.deepEqual(rig.snap().selected.held, []);
});

test('an input that goes away lets go of its own keys only', () => {
  const rig = makeRig();
  rig.session.noteDown({ key: 'a|1|60', note: 60, velocity: 90, timeMs: 5000 });
  rig.session.noteDown({ key: 'a|1|62', note: 62, velocity: 90, timeMs: 5000 });
  rig.session.noteDown({ key: 'b|1|64', note: 64, velocity: 90, timeMs: 5000 });
  rig.session.inputGone('a');
  assert.deepEqual(rig.engineCalls('noteOff').map((call) => call.args[0].note).sort(), [60, 62]);
  assert.deepEqual(rig.snap().selected.held, [64]);
});

test('panic: every sound, repeat, key, preview and lesson stops', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  rig.runTo(12.5);
  rig.press(70);
  rig.session.preview('lead');
  rig.session.startLesson('drums');
  rig.session.panic();
  const snap = rig.snap();
  assert.equal(rig.engineCalls('allOff').length, 1);
  assert.ok(rig.keysAllEnded());
  assert.equal(snap.clock.running, false);
  assert.ok(snap.groups.every((g) => !g.repeating));
  assert.equal(snap.preview.playing, false);
  assert.equal(snap.lesson, null);
  assert.deepEqual(snap.selected.held, []);
  const lastCut = rig.stageCalls('autoCut').pop();
  assert.deepEqual(lastCut && [lastCut.args[0], lastCut.args[1], lastCut.args[3]], [null, null, true], 'the stage is told that everything is silent');
  const count = rig.plays().length;
  rig.runTo(15);
  assert.equal(rig.plays().length, count);
});

test('a group with nothing to play in this section dances freely to every key', () => {
  const rig = makeRig();
  rig.session.selectGroup('pad');
  rig.playRows([[10, 60], [10.3, 62], [10.6, 62], [10.9, 59]]);
  assert.deepEqual(rig.stageCalls('step', 'pad').map((call) => call.args[1].kind), ['same', 'up', 'same', 'down']);
  assert.deepEqual(rig.engineCalls('noteOn').map((call) => call.args[0]), ['pad', 'pad', 'pad', 'pad']);
  assert.equal(rig.snap().selected.next, -1);
  assert.deepEqual(rig.snap().selected.moments, []);
});

test('a group id on a key plays that group, whichever is selected (drums on the computer keys)', () => {
  const rig = makeRig();
  assert.equal(rig.session.drumGroupId(), 'drums');
  rig.playRows([[10, 60], [10.5, 63], [11, 60], [11.5, 63]], 'drums');
  assert.equal(rig.group('drums').repeating, true);
  assert.equal(rig.group('bass').selected, true);
  assert.deepEqual(rig.engineCalls('noteOn').map((call) => call.args[0]), ['drums', 'drums', 'drums', 'drums']);
});

test('the mod wheel sweeps, and the selector buttons step through the groups on each press', () => {
  const rig = makeRig();
  rig.session.control({ controller: 1, value: 127, timeMs: 5000 });
  rig.session.control({ controller: 1, value: 0, timeMs: 5000 });
  assert.deepEqual(rig.engineCalls('setSweep').map((call) => call.args[0]), [1, 0]);
  rig.session.control({ controller: 105, value: 127, timeMs: 5000 });
  assert.equal(rig.snap().selected.id, 'lead');
  rig.session.control({ controller: 105, value: 127, timeMs: 5000 });
  assert.equal(rig.snap().selected.id, 'lead', 'a button held down counts once');
  rig.session.control({ controller: 105, value: 0, timeMs: 5000 });
  rig.session.control({ controller: 107, value: 127, timeMs: 5000 });
  assert.equal(rig.snap().selected.id, 'drums');
  rig.session.previousGroup();
  rig.session.previousGroup();
  rig.session.previousGroup();
  assert.equal(rig.snap().selected.id, 'pad', 'it wraps round');
  const states = rig.stageCalls('setGroupState').slice(-2).map((call) => call.args);
  assert.deepEqual(states, [['bass', { selected: false }], ['pad', { selected: true }]]);
});

test('starting over: back to the first moment and the home step', () => {
  const rig = makeRig();
  rig.playRows([[10, 45], [10.5, 48]]);
  assert.equal(rig.snap().selected.next, 2);
  rig.session.startOver();
  assert.equal(rig.snap().selected.next, 0);
  assert.deepEqual(rig.stageCalls('place').map((call) => call.args), [['bass', 5]]);
  rig.press(45, undefined);
  const last = rig.stageCalls('step', 'bass').slice(-1)[0];
  assert.equal(last.args[1].fromStep, 5);
});

test('an old wrong key is forgotten when the part is heard again, started over or taught', () => {
  const rig = makeRig();
  rig.setTime(10);
  rig.press(47);
  rig.runTo(10.05);
  assert.equal(rig.snap().selected.verdict.type, 'wrong');
  rig.session.preview();
  assert.equal(rig.snap().selected.verdict, null, 'hearing the part is a new start');
  rig.session.stopPreview();

  rig.press(30);
  rig.runTo(10.2);
  assert.equal(rig.snap().selected.verdict.type, 'wrong');
  rig.session.startOver();
  assert.equal(rig.snap().selected.verdict, null);

  rig.press(30);
  rig.runTo(10.4);
  assert.equal(rig.snap().selected.verdict.type, 'wrong');
  rig.session.startLesson();
  assert.equal(rig.snap().selected.verdict, null);
});

test('with every key on its own step, a repeat traces the same steps round after round', () => {
  const rig = makeRig();
  assert.equal(rig.snap().options.movementRule, 'pitch', 'the rule the app starts with');
  rig.playRows(bassRows(10));
  rig.runTo(20.1);
  const steps = rig.stageCalls('step', 'bass').filter((call) => call.args[2] >= ms(12)).map((call) => call.args[1].toStep);
  // The four keys of the part stand on four neighbouring steps in the middle of the lane.
  assert.deepEqual(steps.slice(0, 16), [5, 6, 7, 8, 5, 6, 7, 8, 5, 6, 7, 8, 5, 6, 7, 8]);
});
