// @ts-check
// Whole stories through several core modules at once: the real keyboard's
// messages, and the example song played by a person.

import { test, assert } from '../harness.js';
import { createMidiInput } from '../../app/core/midi.js';
import { createFakeAccess } from '../../app/core/fake-midi.js';
import { createHeldNotes } from '../../app/core/held-notes.js';
import { loadSong, partOf, momentsOf, partSteps, stepSeconds } from '../../app/core/song.js';
import { newFollow, followNote, followTick } from '../../app/core/follower.js';
import { createMover } from '../../app/core/movement.js';
import { LOOP_RULES } from '../../app/core/loop-rules.js';
import { createTransport, createLoopScheduler, alignOrigin } from '../../app/core/transport.js';
import example from '../../app/songs/example.js';

/** The rows of the keyboard log that carry bytes: [timeMs, bytes]. */
async function readLog() {
  const response = await fetch('/fixtures/akm322-midi-check-log.txt');
  assert.ok(response.ok, 'the log file is there');
  const rows = [];
  for (const line of (await response.text()).split(/\r?\n/)) {
    const cells = line.split('\t');
    if (cells.length < 4 || !/^[0-9A-F]{2}( [0-9A-F]{2})*$/.test(cells[2])) continue;
    rows.push([Math.round(Number(cells[0]) * 1000), cells[2].split(' ').map((hex) => parseInt(hex, 16))]);
  }
  return rows;
}

test('replaying the real keyboard log: every key that went down came back up', async () => {
  const rows = await readLog();
  assert.ok(rows.length > 80, 'the log was read');
  const fake = createFakeAccess();
  const keyboard = fake.addInput('akm', 'AKM322');
  const held = createHeldNotes();
  const downs = [];
  const controls = new Set();
  let ups = 0;
  let unmatched = 0;
  const midi = createMidiInput({
    onNote: (note) => {
      if (note.down) {
        downs.push(note);
        if (held.press(note.key, note)) unmatched++;
      } else if (held.release(note.key)) {
        ups++;
      } else {
        unmatched++;
      }
    },
    onControl: (control) => controls.add(control.controller)
  });
  midi.useAccess(fake.access);
  for (const [time, bytes] of rows) keyboard.send(bytes, time);

  assert.equal(held.size, 0, 'no key is left hanging');
  assert.equal(unmatched, 0);
  assert.equal(ups, downs.length);
  assert.equal(downs.length, 37);
  assert.deepEqual([...controls].sort((a, b) => a - b), [1, 23, 105, 106, 107]);

  // Keys that arrive at the same instant are both seen.
  const at = (ms) => downs.filter((note) => note.timeMs === ms).map((note) => note.note).sort();
  assert.deepEqual(at(3628), [52, 53]);
  assert.deepEqual(at(100362), [59, 60]);
  assert.ok(downs.every((note) => note.channel === 1 && note.inputId === 'akm'));
});

test('replaying the log through the mover: one-finger pairs make one move', async () => {
  const rows = await readLog();
  const fake = createFakeAccess();
  const keyboard = fake.addInput('akm', 'AKM322');
  const mover = createMover({ rule: 'walkLoop', limits: { count: 100, min: 0, max: 99, home: 0 } });
  let presses = 0;
  let moves = 0;
  const midi = createMidiInput({
    onNote: (note) => {
      if (!note.down) return;
      presses++;
      if (mover.note(note.note, note.timeMs)) moves++;
    }
  });
  midi.useAccess(fake.access);
  for (const [time, bytes] of rows) keyboard.send(bytes, time);
  // Pairs closer than 30 ms in the log: 3.628 (x2), 100.362 (x2), 102.128/102.145, 102.256/102.268, 102.647/102.648.
  assert.equal(presses, 37);
  assert.equal(moves, 32);
  assert.equal(mover.step, 32);
});

/** Plays every moment of a part in time at this tempo; returns the follower's events. */
function playPart(part, startMs, stepMs, extra = () => []) {
  let state = newFollow(part);
  const events = [];
  for (const moment of momentsOf(part)) {
    const time = startMs + moment.at * stepMs;
    for (const [note, offset] of extra(moment)) {
      const r = followNote(state, note, time + offset);
      state = r.state;
      events.push(...r.events);
    }
    for (const note of moment.notes) {
      const r = followNote(state, note, time);
      state = r.state;
      events.push(...r.events);
    }
  }
  const r = followTick(state, 1e12);
  events.push(...r.events);
  return { state: r.state, events };
}

test('the example song: every part played right finishes once and moves its dancers', () => {
  const { song } = loadSong(example);
  const stepMs = stepSeconds(song) * 1000;
  for (const group of song.groups) {
    for (const section of song.sections) {
      const part = partOf(song, group.id, section.id);
      if (!part) continue;
      const { events } = playPart(part, 0, stepMs);
      const hits = events.filter((event) => event.type === 'hit');
      const notes = momentsOf(part).reduce((sum, moment) => sum + moment.notes.length, 0);
      assert.equal(hits.length, notes, group.id + ' ' + section.id + ': every key is a hit');
      assert.deepEqual(events.filter((event) => event.type !== 'hit'), [{ type: 'finished', rounds: 1 }]);

      const mover = createMover({ rule: 'climb', limits: { count: 12, min: 0, max: 11, home: 5 } });
      let moves = 0;
      for (const moment of momentsOf(part)) {
        for (const note of moment.notes) if (mover.note(note, moment.at * stepMs)) moves++;
      }
      assert.equal(moves, momentsOf(part).length, 'one move a moment: chord keys merge into one');
    }
  }
});

test('the example song with a sloppy player: fat fingers forgiven, real mistakes counted', () => {
  const { song } = loadSong(example);
  const stepMs = stepSeconds(song) * 1000;
  const keys = /** @type {any} */ (partOf(song, 'keys', 'a'));
  // Every right key comes with its upper neighbour at the same instant, and
  // before the third moment the player hits a wrong key well ahead of time.
  const { events, state } = playPart(keys, 1000, stepMs, (moment) => {
    const stray = [[moment.notes[0] + 1, 0]];
    if (moment.at === 4) stray.unshift([71, -100]);
    return stray;
  });
  const count = (type) => events.filter((event) => event.type === type).length;
  assert.equal(count('wrong'), 1);
  assert.equal(count('ignored'), momentsOf(keys).length);
  assert.equal(count('hit'), momentsOf(keys).length);
  assert.equal(count('finished'), 1);
  assert.equal(state.rounds, 1);
});

test('finishing a part starts its loop on the next bar, finishing again stops it', () => {
  const { song } = loadSong(example);
  const part = /** @type {any} */ (partOf(song, 'drums', 'a'));
  const transport = createTransport({ tempo: song.tempo });
  const played = [];
  const scheduler = createLoopScheduler({ transport, onNote: (id, note, when, step) => played.push({ id, step, ghost: !!note.ghost }) });
  const rule = LOOP_RULES.finishToggles;
  let looping = false;

  // The player plays the part through; the clock starts from their notes.
  const stepSec = transport.stepSeconds;
  const lastAt = momentsOf(part)[momentsOf(part).length - 1].at;
  const lastTime = 3 + lastAt * stepSec;
  transport.start(alignOrigin(lastTime, lastAt, stepSec));
  const { events } = playPart(part, 3000, stepSec * 1000);
  assert.ok(events.some((event) => event.type === 'finished'));

  const decision = rule('finished', looping);
  assert.equal(decision, 'start');
  looping = true;
  const from = transport.nextBarStep(lastTime);
  assert.equal(from, 16, 'the loop takes over right where the player stopped');
  scheduler.queue('drums', { notes: part.notes, steps: partSteps(song, part) }, from);
  for (let t = lastTime; t < lastTime + 4; t += 0.025) scheduler.advance(t);
  assert.ok(played.length > 0);
  assert.equal(played[0].step, 16);
  assert.ok(played.some((note) => note.ghost), 'the loop plays the ghost hats too');

  assert.equal(rule('finished', looping), 'stop');
  const stopAt = transport.nextBarStep(lastTime + 4);
  scheduler.queue('drums', null, stopAt);
  const before = played.length;
  for (let t = lastTime + 4; t < lastTime + 10; t += 0.025) scheduler.advance(t);
  assert.ok(played.slice(before).every((note) => note.step < stopAt));
  assert.equal(scheduler.isPlaying('drums', stopAt), false);
});
