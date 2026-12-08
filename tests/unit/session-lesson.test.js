// @ts-check
// Previews and lessons.

import { test, assert } from '../harness.js';
import { makeRig, tinySong, bassRows, near, ms } from './session-fakes.test.js';

const rounded = (plays) => plays.map((p) => [p.note, Math.round(p.when * 1000) / 1000]);

test('a preview plays the part once, ghosts and slides included, without moving anyone', () => {
  const rig = makeRig();
  rig.session.preview('bass');
  const played = rig.plays('bass');
  assert.deepEqual(rounded(played), [[45, 10.15], [48, 10.65], [50, 11.15], [52, 11.65], [40, 11.9]]);
  assert.deepEqual(played[3].options, { slideFrom: 50 });
  assert.deepEqual(rig.snap().preview, { playing: true, groupId: 'bass', moment: -1 });
  rig.runTo(10.7);
  assert.equal(rig.snap().preview.moment, 1);
  assert.equal(rig.stageCalls('step').length, 0);

  // The stage is told of each note, so a stage that shows notes can light them.
  assert.deepEqual(rig.stageCalls('autoNote').map((call) => [call.args[0], call.args[1], call.args[2], call.args[3]]),
    played.map((p) => ['preview', 'bass', p.note, ms(p.when)]));

  rig.session.stopPreview();
  assert.deepEqual(rig.engineCalls('cut').map((call) => call.args[0]), played.map((p) => p.voice));
  assert.equal(rig.snap().preview.playing, false);
  const cut = rig.stageCalls('autoCut').pop();
  assert.deepEqual(cut && [cut.args[0], cut.args[1], cut.args[3]], ['preview', null, true], 'and of the cut, sounding notes included');
});

test('the end of a preview is noticed, and the listeners told', () => {
  const rig = makeRig();
  let told = 0;
  rig.session.subscribe(() => told++);
  rig.session.preview('bass');
  assert.equal(told, 1);
  rig.runTo(12.0);
  assert.equal(rig.snap().preview.playing, true);
  const before = told;
  rig.runTo(12.05);
  assert.equal(rig.snap().preview.playing, false, 'it ended at 12.025 s');
  assert.equal(told, before + 1);
  assert.equal(rig.engineCalls('cut').length, 0, 'nothing needed cutting');
});

test('a whole lesson: listen and play each phrase, then the whole part, then it repeats', () => {
  const rig = makeRig();
  rig.session.startLesson('lead');
  let snap = rig.snap();
  assert.equal(snap.selected.id, 'lead', 'the lesson\'s group is selected');
  assert.deepEqual(snap.lesson, { groupId: 'lead', stage: 'listen', kind: 'phrase', phrase: 1, count: 2 });
  assert.equal(snap.selected.listening, true);
  assert.deepEqual(snap.selected.moments, [{ at: 0, notes: [64] }, { at: 2, notes: [62] }]);
  assert.deepEqual(rounded(rig.plays('lead')), [[64, 10.15], [62, 10.4]]);

  // While listening, keys sound but are not followed.
  rig.runTo(10.2);
  rig.press(64);
  rig.release(64);
  assert.equal(rig.engineCalls('noteOn').length, 1);
  assert.equal(rig.snap().selected.next, 0);
  assert.equal(rig.stageCalls('step').length, 0);

  rig.runTo(10.6);
  assert.equal(rig.snap().lesson.stage, 'play', 'the page moved the lesson on when the phrase was over');
  rig.playRows([[10.7, 64], [10.9, 62]]);
  snap = rig.snap();
  assert.deepEqual(snap.lesson, { groupId: 'lead', stage: 'listen', kind: 'phrase', phrase: 2, count: 2 });
  assert.deepEqual(rounded(rig.plays('lead').slice(2)), [[60, 11.05], [57, 11.3]], 'the second phrase is played to the player');

  rig.runTo(11.5);
  assert.equal(rig.snap().lesson.stage, 'play');
  rig.playRows([[11.6, 60], [11.8, 57]]);
  assert.deepEqual(rig.snap().lesson, { groupId: 'lead', stage: 'whole', kind: 'whole', phrase: 2, count: 2 });
  assert.equal(rig.stageCalls('routine').length, 0, 'no cheer before the end');
  assert.equal(rig.group('lead').earned, false);

  rig.playRows([[12, 64], [12.25, 62], [13, 60], [13.25, 57]]);
  snap = rig.snap();
  assert.equal(snap.lesson, null);
  assert.equal(rig.group('lead').earned, true);
  assert.equal(rig.group('lead').repeating, true);
  assert.deepEqual(rig.stageCalls('routine').map((call) => call.args), [['lead', 'cheer', ms(13.25)]]);
  assert.equal(snap.selected.moments.length, 4, 'the follower is back on the whole part');

  // The last key (13.25 s) sits on step 10, so the part's top comes round at 14 s.
  rig.runTo(14.1);
  const loop = rig.plays('lead').filter((p) => p.when > 13.3);
  assert.ok(near(loop[0].when, 14) && loop[0].note === 64);
  assert.deepEqual(rig.session.faults(), []);
});

test('lessonAgain plays the phrase again; lessonSkip moves on; skipping past the end earns nothing', () => {
  const rig = makeRig();
  rig.session.startLesson('lead');
  rig.runTo(10.6);
  rig.press(64);
  assert.equal(rig.snap().selected.next, 1);
  rig.session.lessonAgain();
  assert.equal(rig.snap().lesson.stage, 'listen');
  assert.equal(rig.snap().selected.next, 0, 'the phrase starts over');
  assert.deepEqual(rounded(rig.plays('lead').slice(2)), [[64, 10.75], [62, 11.0]]);

  rig.session.lessonSkip();
  assert.deepEqual(rig.snap().lesson, { groupId: 'lead', stage: 'listen', kind: 'phrase', phrase: 2, count: 2 });
  assert.ok(rig.engineCalls('cut').length >= 2, 'the phrase being played was cut');
  rig.session.lessonSkip();
  assert.equal(rig.snap().lesson.stage, 'whole');
  rig.session.lessonAgain();
  assert.equal(rig.snap().lesson.stage, 'whole', 'again on the whole part plays it, and stays');
  assert.equal(rig.snap().preview.playing, true);
  rig.session.lessonSkip();
  assert.equal(rig.snap().lesson, null);
  assert.equal(rig.group('lead').earned, false);
  assert.equal(rig.group('lead').repeating, false);
  assert.equal(rig.snap().preview.playing, false);
});

test('stopping the preview while listening hands over to the player; stopLesson ends it', () => {
  const rig = makeRig();
  rig.session.startLesson('lead');
  rig.session.stopPreview();
  assert.equal(rig.snap().lesson.stage, 'play');
  rig.session.stopLesson();
  assert.equal(rig.snap().lesson, null);
  assert.equal(rig.snap().selected.moments.length, 4);
});

test('starting a lesson on a repeating group stops its repeat; a section change with a new part ends it', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  assert.equal(rig.group('bass').repeating, true);
  rig.session.startLesson('bass');
  assert.equal(rig.group('bass').repeating, false);
  assert.equal(rig.snap().clock.running, false);
  assert.equal(rig.snap().lesson.groupId, 'bass');
  rig.session.selectSection('c');
  assert.equal(rig.snap().lesson, null);
  rig.session.startLesson('pad');
  assert.equal(rig.snap().lesson.groupId, 'pad');
  rig.session.startLesson('drums');
  assert.equal(rig.snap().lesson.groupId, 'pad', 'drums rest in C: there is nothing to teach, so nothing changes');
});

test('a preview during a lesson plays the piece being taught', () => {
  const rig = makeRig();
  rig.session.startLesson('lead');
  rig.runTo(10.6);
  rig.session.preview();
  assert.deepEqual(rounded(rig.plays('lead').slice(2)), [[64, 10.75], [62, 11.0]]);
  assert.equal(rig.snap().lesson.stage, 'play', 'it is just a reminder: the player keeps their turn');
});

test('a preview of a part that opens with a silence starts on its first note', () => {
  const late = tinySong({
    parts: {
      bass: { a: { bars: 1, notes: [{ at: 0, note: 45 }] } },
      // Two lead-in keys at the end of the bar, as a riff that waits for its bar has.
      lead: { a: { bars: 2, notes: [{ at: 14, note: 52 }, { at: 15, note: 57 }, { at: 16, note: 62 }, { at: 18, note: 60 }] } }
    }
  });
  const rig = makeRig({ songs: [late] });
  rig.session.preview('lead');
  // 0.15 s from now, not 14 steps (1.75 s) later.
  assert.deepEqual(rounded(rig.plays('lead')), [[52, 10.15], [57, 10.275], [62, 10.4], [60, 10.65]]);
  rig.runTo(10.3);
  assert.equal(rig.snap().preview.moment, 1, 'the second key is the one sounding');
  rig.runTo(10.9);
  assert.equal(rig.snap().preview.playing, false, 'and it ends after its last note');
});
