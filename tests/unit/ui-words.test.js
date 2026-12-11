// @ts-check
// The prompt line for every state the snapshot can be in, and the status
// line's messages.

import { test, assert } from '../harness.js';
import { makeRig, bassRows } from './session-fakes.test.js';
import { loadSong } from '../../app/core/song.js';
import { promptFor, keyList, inSection, midiFailure, deviceStatus, noWebMidi, DENIED_HELP } from '../../app/ui/words.js';
import { KEY_LABELS } from '../../app/ui/keys.js';

const say = (rig, started = true) => promptFor(rig.snap(), { started, keys: KEY_LABELS });

function chordSong() {
  const { song, problems } = loadSong({
    id: 'chords', title: 'Chords', tempo: 120,
    sections: [{ id: 'a', label: 'Verse', bars: 1 }, { id: 'b', label: 'Chorus', bars: 1 }],
    groups: [{ id: 'g', label: 'Chord people', instrument: 'lead', figure: 'x', color: '#123456' }],
    parts: { g: { a: { bars: 1, notes: [{ at: 0, note: 57 }, { at: 0, note: 64 }, { at: 8, note: 60 }] } } }
  });
  assert.deepEqual(problems, []);
  return song;
}

test('words: key lists and section names read naturally', () => {
  assert.equal(keyList([45]), 'A2');
  assert.equal(keyList([57, 64]), 'A3 and E4');
  assert.equal(keyList([57, 60, 64]), 'A3, C4 and E4');
  assert.equal(inSection('Chorus'), 'in the Chorus');
  assert.equal(inSection('Part B'), 'in Part B');
  assert.equal(inSection('A'), 'in A');
});

test('prompt: before Start, and with no song', () => {
  const rig = makeRig();
  assert.deepEqual(say(rig, false), { tone: 'start', text: 'Click Start, at the top right, or press Space, to turn on the sound.' });
  const empty = makeRig({ songs: [] });
  assert.equal(say(empty).text, 'There is no song to play.');
});

test('prompt: playing a part names the lit key, then the next, and a wrong one', () => {
  const rig = makeRig();
  assert.deepEqual(say(rig), { tone: 'play', text: 'Press the lit key: A2.' });
  rig.playRows([[10, 45]]);
  assert.equal(say(rig).text, 'Press the lit key: C3.');
  rig.runTo(10.3);
  rig.press(47);
  rig.runTo(10.4);
  assert.deepEqual(say(rig), { tone: 'wrong', text: 'Not B2. Press the lit key: C3.' });
  rig.release(47);
  rig.playRows([[10.5, 48]]);
  assert.equal(say(rig).text, 'Press the lit key: D3.', 'a right key clears the wrong one');
});

test('prompt: with the hints off it counts boxes instead of naming keys', () => {
  const rig = makeRig({ options: { hints: false } });
  assert.equal(say(rig).text, 'Play box 1 of 4.');
  rig.playRows([[10, 45]]);
  assert.equal(say(rig).text, 'Play box 2 of 4.');
});

test('prompt: chords ask for the keys together, then for the one still missing', () => {
  const rig = makeRig({ songs: [chordSong()] });
  assert.equal(say(rig).text, 'Press the lit keys together: A3 and E4.');
  rig.press(57);
  assert.equal(say(rig).text, 'Now also press the lit key: E4.');
});

test('prompt: the repeat, for the rule "play through to start and again to stop"', () => {
  const rig = makeRig();
  rig.playRows(bassRows(10));
  assert.deepEqual(say(rig), { tone: 'repeat', text: 'That was the whole part. It now repeats by itself. Play it through again to stop it.' });
  rig.playRows([[12.03, 45]]);
  assert.equal(say(rig).text, 'Keep going to stop the repeat. Press the lit key: C3.');
  rig.playRows([[12.53, 48], [13.03, 50], [13.53, 52]]);
  assert.equal(rig.group('bass').repeating, false);
  assert.equal(say(rig).text, 'The repeat has stopped. Play the part through to start it again. Press the lit key: A2.');

  const button = makeRig();
  button.session.loopButton();
  assert.equal(say(button).text, 'The part repeats by itself. Play it through to stop it, or press Repeat (.).');
});

test('prompt: the repeat, for the other two rules', () => {
  const starts = makeRig({ options: { loopRule: 'finishStarts' } });
  starts.playRows(bassRows(10));
  assert.equal(say(starts).text, 'That was the whole part. It now repeats by itself. Press Repeat (.) to stop it.');

  const manual = makeRig({ options: { loopRule: 'manual' } });
  manual.playRows(bassRows(10));
  assert.equal(say(manual).text, 'That was the whole part. Press Repeat (.) to make it repeat by itself, or play it again.');
  manual.session.loopButton();
  assert.equal(say(manual).text, 'The part repeats by itself. Press Repeat (.) to stop it, or choose another group.');
});

test('prompt: free play asks for nothing and calls no key wrong', () => {
  const rig = makeRig();
  rig.session.setFreePlay(true);
  assert.deepEqual(say(rig), { tone: 'free', text: 'Free play. Press any keys you like: none is wrong.' });
  rig.press(61);
  rig.release(61);
  rig.runTo(10.2);
  assert.equal(say(rig).text, 'Free play. Press any keys you like: none is wrong.', 'a key the part does not have changes nothing');
  assert.equal(say(rig, false).text, 'Click Start, at the top right, or press Space, to turn on the sound.', 'before Start it still asks for Start');

  rig.session.loopButton();
  assert.deepEqual(say(rig), { tone: 'repeat', text: 'This part repeats by itself. Play anything you like over it. Press Repeat (.) to stop it.' });
  rig.session.loopButton();
  rig.session.preview('bass');
  assert.deepEqual(say(rig), { tone: 'listen', text: 'Listen. This is the part as it is written.' });
  rig.session.stopPreview();

  // A group with nothing to play is free play like any other.
  rig.session.selectGroup('pad');
  assert.equal(say(rig).text, 'Free play. Press any keys you like: none is wrong.');
});

test('prompt: a group with nothing to play, and a preview', () => {
  const rig = makeRig();
  rig.session.selectGroup('pad');
  assert.deepEqual(say(rig), { tone: 'free', text: 'This group has nothing to play in A. Any key moves the dancers.' });
  assert.equal(promptFor(rig.snap(), { started: true, keys: KEY_LABELS, characters: false }).text,
    'This group has nothing to play in A. Any key lights its kitten.', 'no dancers are mentioned on a stage without them');
  const chords = makeRig({ songs: [chordSong()] });
  chords.session.selectSection('b');
  assert.equal(say(chords).text, 'This group has nothing to play in the Chorus. Any key moves the dancers.');

  rig.session.selectGroup('bass');
  rig.session.preview();
  assert.deepEqual(say(rig), { tone: 'listen', text: 'Listen. This is the part you will play.' });
});

test('prompt: a lesson, from listening to the whole part', () => {
  const rig = makeRig();
  rig.session.startLesson('lead');
  assert.deepEqual(say(rig), { tone: 'listen', text: 'Listen to phrase 1 of 2. Your turn comes next.' });
  rig.runTo(10.6);
  assert.equal(say(rig).text, 'Your turn: play phrase 1 of 2. Press the lit key: E4.');
  rig.press(65);
  rig.runTo(10.7);
  assert.equal(say(rig).text, 'Not F4. Your turn: play phrase 1 of 2. Press the lit key: E4.');
  rig.release(65);
  rig.playRows([[10.8, 64], [11.0, 62]]);
  assert.equal(say(rig).text, 'Listen to phrase 2 of 2. Your turn comes next.');
  rig.runTo(11.6);
  rig.playRows([[11.7, 60], [11.9, 57]]);
  assert.equal(say(rig).text, 'Your turn: play the whole part. Press the lit key: E4.');
  rig.session.lessonAgain();
  assert.equal(say(rig).text, 'Listen to the whole part once more.');
});

test('status: every way asking for MIDI can go', () => {
  const denied = midiFailure({ name: 'NotAllowedError', message: 'x' });
  assert.equal(denied.kind, 'bad');
  assert.deepEqual(denied.lines.slice(0, 3), DENIED_HELP);
  assert.equal(midiFailure({ name: 'SecurityError' }).device, 'blocked by Chrome');
  assert.equal(midiFailure({ name: 'NotSupportedError' }).lines[0], 'This computer reports that MIDI is not available to the browser.');
  assert.deepEqual(midiFailure({ name: 'AbortError', message: 'gone' }).lines, ['Could not get MIDI access.', 'AbortError: gone']);
  assert.equal(noWebMidi().lines[0], 'This browser has no Web MIDI.');
  assert.deepEqual(deviceStatus([], 'Esc').lines[0], 'Sound is on, but no MIDI device is connected.');
  assert.equal(deviceStatus([{ name: 'AKM322', connected: false }], 'Esc').kind, 'warn');
  assert.deepEqual(deviceStatus([{ name: 'AKM322', connected: true, error: 'busy' }], 'Esc').lines[0], 'AKM322 is listed but could not be opened.');
  assert.deepEqual(deviceStatus([{ name: 'AKM322', connected: true }], 'Esc'), { kind: 'good', lines: ['Ready. Play AKM322.', 'Press Esc to stop all sound.'] });
});
