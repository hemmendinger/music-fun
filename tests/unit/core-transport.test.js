// @ts-check
import { test, assert } from '../harness.js';
import { createTransport, createLoopScheduler, alignOrigin } from '../../app/core/transport.js';

// At 120 beats a minute a step is 0.125 s, a beat 0.5 s and a bar 2 s.
const TEMPO = 120;

test('the transport turns times into steps, bars and beats', () => {
  const transport = createTransport({ tempo: TEMPO });
  assert.equal(transport.stepSeconds, 0.125);
  assert.equal(transport.running, false);
  transport.start(10);
  assert.equal(transport.running, true);
  assert.equal(transport.stepAt(10), 0);
  assert.equal(transport.stepAt(10.0625), 0.5);
  assert.equal(transport.timeOfStep(16), 12);
  assert.deepEqual(transport.position(10), { bar: 1, beat: 1, step: 0 });
  assert.deepEqual(transport.position(12.6), { bar: 2, beat: 2, step: 20 });
  assert.deepEqual(transport.position(9.9), { bar: 0, beat: 4, step: -1 });
  transport.stop();
  assert.equal(transport.running, false);
});

test('next bar line and next step, at or after a time', () => {
  const transport = createTransport({ tempo: TEMPO });
  transport.start(0);
  assert.equal(transport.nextBarStep(0), 0);
  assert.equal(transport.nextBarStep(0.01), 16);
  assert.equal(transport.nextBarStep(2), 16);
  assert.equal(transport.nextBarStep(2 + 1e-9), 16, 'a hair past the line is still on it');
  assert.equal(transport.nextStep(0.13), 2);
  assert.equal(transport.nextStep(0.25), 2);
  const waltz = createTransport({ tempo: TEMPO, beatsPerBar: 3 });
  waltz.start(0);
  assert.equal(waltz.nextBarStep(0.1), 12);
});

test('alignOrigin puts the last note played on its step', () => {
  const origin = alignOrigin(20, 6, 0.125);
  assert.equal(origin, 19.25);
  const transport = createTransport({ tempo: TEMPO });
  transport.start(origin);
  assert.equal(transport.stepAt(20), 6);
});

/** A scheduler with a fake clock that records what it reports. */
function setUp(lookahead = 0.1) {
  const transport = createTransport({ tempo: TEMPO });
  const notes = [];
  const beats = [];
  const scheduler = createLoopScheduler({
    transport,
    lookahead,
    onNote: (id, note, when, step) => notes.push({ id, note: note.note, when, step }),
    onBeat: (when, beatInBar, step) => beats.push({ when, beatInBar, step })
  });
  return { transport, scheduler, notes, beats };
}

// A pattern with one note on the first step of each bar, the note telling which bar.
function barMarks(bars) {
  const notes = [];
  for (let bar = 0; bar < bars; bar++) notes.push({ at: bar * 16, note: 60 + bar });
  return { notes, steps: bars * 16 };
}

test('patterns of 2 and 4 bars stay lined up with the clock', () => {
  const { transport, scheduler, notes } = setUp();
  transport.start(0);
  scheduler.queue('two', barMarks(2), 0);
  scheduler.queue('four', barMarks(4), 32);  // joins late, at bar 3
  for (let t = 0; t <= 24; t += 0.025) scheduler.advance(t);
  const byBar = (id) => notes.filter((n) => n.id === id).map((n) => n.step / 16 + ':' + (n.note - 60));
  assert.deepEqual(byBar('two').slice(0, 6), ['0:0', '1:1', '2:0', '3:1', '4:0', '5:1']);
  // Joining at bar 2 (counted from 0), the 4-bar pattern plays its own bar 2: global step mod its length.
  assert.deepEqual(byBar('four').slice(0, 6), ['2:2', '3:3', '4:0', '5:1', '6:2', '7:3']);
  for (const n of notes) assert.near(n.when, n.step * 0.125, 1e-9);
});

test('nothing is reported twice across many small advances', () => {
  const { transport, scheduler, notes, beats } = setUp();
  transport.start(0);
  const everyStep = { notes: Array.from({ length: 16 }, (_, at) => ({ at, note: 50 + at })), steps: 16 };
  scheduler.queue('x', everyStep, 0);
  for (let t = 0; t < 10; t += 0.003) scheduler.advance(t);
  const steps = notes.map((n) => n.step);
  assert.equal(new Set(steps).size, steps.length, 'no step twice');
  assert.deepEqual(steps, Array.from({ length: steps.length }, (_, i) => i), 'no step missed');
  assert.ok(steps.length >= 80);
  assert.deepEqual(beats.slice(0, 5).map((b) => b.beatInBar), [1, 2, 3, 4, 1]);
  assert.equal(beats.length, steps.filter((s) => s % 4 === 0).length);
});

test('notes are reported ahead of time, within the lookahead', () => {
  const { transport, scheduler, notes } = setUp(0.1);
  transport.start(1);
  scheduler.queue('x', { notes: [{ at: 0, note: 60 }, { at: 4, note: 62 }], steps: 16 }, 0);
  scheduler.advance(0.85);
  assert.equal(notes.length, 0, 'step 0 at 1 s is still too far ahead');
  scheduler.advance(0.95);
  assert.deepEqual(notes.map((n) => [n.note, n.when]), [[60, 1]]);
  scheduler.advance(1.45);
  assert.deepEqual(notes.map((n) => [n.note, n.when]), [[60, 1], [62, 1.5]]);
});

test('a change queued at a bar line takes over exactly there', () => {
  const { transport, scheduler, notes } = setUp();
  transport.start(0);
  const a = { notes: [{ at: 0, note: 1 }, { at: 8, note: 2 }], steps: 16 };
  const b = { notes: [{ at: 0, note: 3 }, { at: 8, note: 4 }], steps: 16 };
  scheduler.queue('x', a, 0);
  for (let t = 0; t < 0.5; t += 0.02) scheduler.advance(t);
  scheduler.queue('x', b, transport.nextBarStep(0.5));
  scheduler.queue('x', null, 48);
  for (let t = 0.5; t < 8; t += 0.02) scheduler.advance(t);
  assert.deepEqual(notes.map((n) => n.step + ':' + n.note), ['0:1', '8:2', '16:3', '24:4', '32:3', '40:4']);
  assert.equal(scheduler.isPlaying('x', 50), false);
});

test('a loop given an anchor counts its place from that step, not from step 0', () => {
  const { transport, scheduler, notes } = setUp();
  transport.start(0);
  const four = { notes: [{ at: 0, note: 1 }, { at: 16, note: 2 }, { at: 32, note: 3 }, { at: 48, note: 4 }], steps: 64 };
  scheduler.queue('top', four, 32, 32);  // starts at bar 3, from its own first bar
  scheduler.queue('place', four, 32);    // starts at bar 3, at the place the clock has reached
  for (let t = 0; t <= 24; t += 0.025) scheduler.advance(t);
  const of = (id) => notes.filter((n) => n.id === id).slice(0, 5).map((n) => n.step + ':' + n.note);
  assert.deepEqual(of('top'), ['32:1', '48:2', '64:3', '80:4', '96:1']);
  assert.deepEqual(of('place'), ['32:3', '48:4', '64:1', '80:2', '96:3']);
});

test('a later change replaces one queued for the same bar', () => {
  const { transport, scheduler, notes } = setUp();
  transport.start(0);
  scheduler.queue('x', { notes: [{ at: 0, note: 1 }], steps: 16 }, 16);
  assert.equal(scheduler.isPlaying('x', 16), true);
  scheduler.queue('x', null, 16);  // start, then stop before it began
  assert.equal(scheduler.isPlaying('x', 16), false);
  for (let t = 0; t < 5; t += 0.02) scheduler.advance(t);
  assert.equal(notes.length, 0);
});

test('a long pause skips what was missed instead of a burst of late notes', () => {
  const { transport, scheduler, notes } = setUp();
  transport.start(0);
  scheduler.queue('x', { notes: Array.from({ length: 16 }, (_, at) => ({ at, note: 60 })), steps: 16 }, 0);
  for (let t = 0; t < 1; t += 0.02) scheduler.advance(t);
  const before = notes.length;
  scheduler.advance(30);  // the tab slept for half a minute
  const burst = notes.slice(before);
  assert.ok(burst.length <= 2, 'only what falls within the lookahead, not ' + burst.length + ' notes');
  for (const n of burst) assert.ok(n.when >= 30 - 1e-9, 'nothing late');
  for (let t = 30; t < 31; t += 0.02) scheduler.advance(t);
  const steps = notes.slice(before).map((n) => n.step);
  assert.deepEqual(steps, Array.from({ length: steps.length }, (_, i) => steps[0] + i), 'then steady again');
});

test('a stopped transport reports nothing, and starting again begins afresh', () => {
  const { transport, scheduler, notes } = setUp();
  scheduler.queue('x', { notes: [{ at: 0, note: 60 }], steps: 4 }, 0);
  scheduler.advance(1);
  assert.equal(notes.length, 0);
  transport.start(5);
  for (let t = 4.9; t < 5.95; t += 0.02) scheduler.advance(t);
  assert.deepEqual(notes.map((n) => n.step), [0, 4, 8]);
  transport.start(100);
  for (let t = 99.95; t < 100.45; t += 0.02) scheduler.advance(t);
  assert.deepEqual(notes.map((n) => n.step), [0, 4, 8, 0, 4]);
  scheduler.clear();
  for (let t = 100.3; t < 102; t += 0.02) scheduler.advance(t);
  assert.equal(notes.length, 5);
});
