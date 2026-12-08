// @ts-check
// Options changed live, the finale, changing song, the listeners, and bad
// input of every kind.

import { test, assert } from '../harness.js';
import { makeRig, bassRows, tinySong, near } from './session-fakes.test.js';
import { loadSong } from '../../app/core/song.js';
import example from '../../app/songs/example.js';

test('options take effect at once: movement rule, camera, wrong notes, celebration', () => {
  const rig = makeRig();
  rig.session.selectGroup('pad');
  rig.session.setOption('movementRule', 'walkLoop');
  rig.playRows([[10, 60], [10.3, 50]]);
  assert.deepEqual(rig.stageCalls('step', 'pad').map((call) => call.args[1].kind), ['right', 'right']);
  assert.equal(rig.snap().options.movementRule, 'walkLoop');

  rig.session.setOption('camera', 'follow');
  assert.deepEqual(rig.stageCalls('setCamera').slice(-1)[0].args, ['follow', 'pad']);
  rig.session.selectGroup('bass');
  assert.deepEqual(rig.stageCalls('setCamera').slice(-1)[0].args, ['follow', 'bass']);
  rig.session.setOption('camera', 'wide');
  assert.deepEqual(rig.stageCalls('setCamera').slice(-1)[0].args, ['wide']);

  rig.session.setOption('wrongNote', 'none');
  rig.session.setOption('celebrate', 'none');
  rig.runTo(11);
  rig.press(30);
  rig.runTo(11.1);
  assert.equal(rig.stageCalls('react').length, 0);
  assert.equal(rig.snap().selected.verdict.type, 'wrong');
  rig.playRows(bassRows(11.2));
  assert.equal(rig.stageCalls('routine').length, 0);
  assert.equal(rig.group('bass').repeating, true, 'the repeat still starts');

  rig.session.setOption('wrongNote', 'shake');
  rig.session.setOption('celebrate', 'spin');
  rig.session.selectGroup('lead');
  rig.playRows([[14.1, 30], [14.2, 64], [14.3, 62], [14.4, 60], [14.5, 57]]);
  assert.deepEqual(rig.stageCalls('react').map((call) => call.args[1]), ['shake']);
  assert.deepEqual(rig.stageCalls('routine').map((call) => call.args[1]), ['spin']);
});

test('bad option names and values are ignored; a preset changes several at once', () => {
  const rig = makeRig();
  const before = rig.snap().options;
  rig.session.setOption('movementRule', 'fly');
  rig.session.setOption('nope', 1);
  rig.session.setOption('mergeMs', 1000);
  rig.session.setOption('hints', 'yes');
  rig.session.setOption(/** @type {any} */ (null), null);
  rig.session.setPreset('nope');
  assert.deepEqual(rig.snap().options, before);
  rig.session.setPreset('show');
  const after = rig.snap();
  assert.equal(after.preset, 'show');
  assert.equal(after.options.hints, false);
  assert.equal(after.options.camera, 'follow');
  assert.deepEqual(rig.stageCalls('setCamera').slice(-1)[0].args, ['follow', 'bass']);
});

test('a new merge time reaches the movers and keeps their places', () => {
  const rig = makeRig();
  rig.session.selectGroup('pad');
  rig.playRows([[10, 60], [10.3, 62]]);
  rig.session.setOption('mergeMs', 0);
  rig.runTo(11);
  rig.press(64);
  rig.press(65);
  const kinds = rig.stageCalls('step', 'pad').map((call) => [call.args[1].fromStep, call.args[1].kind]);
  assert.deepEqual(kinds.slice(2), [[6, 'same'], [6, 'up']], 'with no merge time two keys at once make two moves');
});

test('the finale: everyone walks the shared path, and comes home after', () => {
  const rig = makeRig();
  rig.session.setFinale(true);
  assert.deepEqual(rig.stageCalls('setFinale').map((call) => call.args), [[true, 5000]]);
  assert.equal(rig.snap().finale, true);
  rig.session.selectGroup('pad');
  rig.playRows([[10, 60], [10.3, 55], [10.6, 50]]);
  assert.deepEqual(rig.stageCalls('step', 'pad').map((call) => [call.args[1].fromStep, call.args[1].kind]),
    [[5, 'right'], [6, 'right'], [7, 'right']], 'the walking rule, on the finale path\'s limits');
  rig.session.setOption('movementRule', 'climb');
  rig.press(40);
  assert.equal(rig.stageCalls('step', 'pad').slice(-1)[0].args[1].kind, 'right', 'the walking rule stays for the finale');

  rig.session.setFinale(false);
  assert.deepEqual(rig.stageCalls('place').map((call) => call.args), [['bass', 5], ['lead', 5], ['drums', 5], ['pad', 5]]);
  rig.runTo(11);
  rig.press(60);
  rig.press(62);
  rig.runTo(11.5);
  rig.press(64);
  assert.deepEqual(rig.stageCalls('step', 'pad').slice(-2).map((call) => [call.args[1].fromStep, call.args[1].kind]),
    [[5, 'same'], [5, 'up']]);
});

test('changing song stops everything and opens the new one', () => {
  const songs = [tinySong(), loadSong(example).song];
  const rig = makeRig({ songs });
  rig.playRows(bassRows(10));
  rig.press(70);
  rig.session.selectGroup('lead');
  rig.session.selectSong('example');
  const snap = rig.snap();
  assert.equal(snap.songId, 'example');
  assert.deepEqual(snap.songs.map((s) => s.id), ['tiny', 'example']);
  assert.equal(snap.clock.running, false);
  assert.ok(rig.keysAllEnded());
  assert.equal(snap.selected.id, 'bass');
  assert.equal(snap.sections[0].id, 'a');
  assert.deepEqual(rig.engineCalls('setTempo').map((call) => call.args[0]), [120, 118]);
  assert.deepEqual(rig.stageCalls('setGroups').slice(-1)[0].args[0].map((g) => g.id), ['bass', 'keys', 'drums', 'guitar', 'voice']);
  const count = rig.plays().length;
  rig.runTo(14);
  assert.equal(rig.plays().length, count, 'the old repeat is gone');
  rig.session.selectSong('nope');
  assert.equal(rig.snap().songId, 'example');
});

test('listeners: told once per call when something visible changed, and only then', () => {
  const rig = makeRig();
  let told = 0;
  const stop = rig.session.subscribe(() => told++);
  rig.session.tick();
  rig.runTo(10.5);
  assert.equal(told, 0, 'nothing changed');
  rig.session.selectGroup('bass');
  assert.equal(told, 0, 'already selected');
  rig.session.selectGroup('lead');
  assert.equal(told, 1);
  rig.session.selectGroup('bass');
  told = 0;
  rig.playRows(bassRows(11));
  assert.equal(told, 8, 'each key down and up once (the held keys show)');
  told = 0;
  rig.press(30);
  assert.equal(told, 1);
  rig.runTo(13);
  assert.ok(told > 1, 'the running clock and the verdict show changes');
  const whileRunning = told;
  rig.session.tick();
  assert.equal(told, whileRunning, 'a tick at the same moment changes nothing');
  stop();
  rig.session.selectGroup('lead');
  assert.equal(told, whileRunning);
});

test('bad input of every kind is ignored without an error', () => {
  const rig = makeRig();
  const s = /** @type {any} */ (rig.session);
  const calls = [
    () => s.noteDown(), () => s.noteDown(null), () => s.noteDown(5), () => s.noteDown({}),
    () => s.noteDown({ key: 'k', note: 'x' }), () => s.noteDown({ key: 'k', note: 300 }),
    () => s.noteDown({ key: 'k', note: 60, groupId: 'nobody' }), () => s.noteDown({ note: 60 }),
    () => s.noteDown({ key: 'k2', note: 60, velocity: 'loud', timeMs: NaN }),
    () => s.noteUp(), () => s.noteUp({ key: 'never' }), () => s.noteUp('k'),
    () => s.control(), () => s.control({ controller: 'x' }), () => s.control({ controller: 1, value: 1e9 }),
    () => s.inputGone(), () => s.inputGone(42),
    () => s.selectGroup('nobody'), () => s.selectGroup(), () => s.loopButton('nobody'), () => s.loopButton('pad'),
    () => s.startOver('nobody'), () => s.selectSection(null), () => s.preview('nobody'), () => s.preview('pad'),
    () => s.stopPreview(), () => s.startLesson('nobody'), () => s.startLesson('pad'), () => s.stopLesson(),
    () => s.lessonAgain(), () => s.lessonSkip(), () => s.setOption(), () => s.setPreset(), () => s.setPreset(7),
    () => s.selectSong(), () => s.selectSong({}), () => s.setFinale('maybe'), () => s.setFinale(false),
    () => s.subscribe('not a function')(), () => s.stopLoops(), () => s.panic(), () => s.tick()
  ];
  calls.forEach((call, index) => {
    try {
      call();
    } catch (err) {
      assert.fail('call number ' + (index + 1) + ' threw: ' + err.message);
    }
  });
  assert.ok(rig.keysAllEnded());
  assert.deepEqual(rig.session.faults(), []);
  assert.equal(rig.snap().selected.held.length, 0);
});

test('a group with a broken sound, a throwing stage and a song with no groups do not break the rest', () => {
  const song = tinySong({
    groups: [
      { id: 'bass', label: 'Bass people', instrument: 'broken', figure: 'x', color: '#112233' },
      { id: 'lead', label: 'Lead people', instrument: 'lead', figure: 'x', color: '#445566' }
    ],
    allowProblems: true
  });
  const rig = makeRig({ songs: [song], broken: 'broken' });
  rig.playRows(bassRows(10));
  assert.equal(rig.group('bass').repeating, true, 'the dancing goes on without the sound');
  rig.session.selectGroup('lead');
  rig.playRows([[11.6, 64], [11.7, 62], [11.8, 60], [11.9, 57]]);
  rig.runTo(14.2);
  assert.ok(rig.plays('lead').some((p) => near(p.when, 14)), 'the other group sounds, from the next bar line');
  assert.ok(rig.session.faults().length > 0, 'the problems were noted');

  const stage = /** @type {any} */ (rig.stage);
  stage.step = () => { throw new Error('the stage fell over'); };
  rig.press(10);
  rig.runTo(16.2);
  assert.ok(rig.plays('lead').some((p) => near(p.when, 16)), 'the repeat carries on');

  const empty = loadSong({ id: 'empty', title: 'Empty', tempo: 100, sections: [{ id: 'a', label: 'A', bars: 1 }], groups: [] }).song;
  const bare = makeRig({ songs: [empty] });
  bare.press(60);
  bare.session.loopButton();
  bare.session.startLesson();
  bare.session.nextGroup();
  bare.session.setFinale(true);
  bare.runTo(11);
  assert.deepEqual(bare.snap().groups, []);
  assert.equal(bare.snap().selected, null);
  assert.equal(bare.session.drumGroupId(), null);

  const none = makeRig({ songs: [] });
  none.press(60);
  none.session.selectSection('a');
  none.runTo(10.5);
  assert.equal(none.snap().songId, null);
  assert.deepEqual(none.snap().sections, []);
});

test('the problems the songs were loaded with are in the snapshot', () => {
  const rig = makeRig({ songs: { songs: [tinySong()], problems: ['In x.local.js: the song has no tempo.'] } });
  assert.deepEqual(rig.snap().problems, ['In x.local.js: the song has no tempo.']);
  assert.equal(rig.snap().songId, 'tiny');
});
