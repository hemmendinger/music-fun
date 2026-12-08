// @ts-check
// The real pieces together: the real sound engine on an offline audio
// context, the real stage on a canvas that is not on the page, and the
// example song. The player's keys go in at their times while the render runs
// (the render stops at each moment to let the session work), the repeat runs
// two rounds, and Stop everything ends it. Then the sound is measured.

import { test, assert, shot } from '../harness.js';
import { createSession } from '../../app/session.js';
import { createEngine } from '../../app/sound/engine.js';
import { createStage } from '../../app/stage/stage.js';
import { loadSong, stepSeconds } from '../../app/core/song.js';
import { resolveConfig } from '../../app/core/config.js';
import example from '../../app/songs/example.js';

const RATE = 48000;
const QUANTUM = 128;
const PERF0 = 1000;

/** @param {Float32Array} samples @param {number} from @param {number} to */
function rms(samples, from, to) {
  const a = Math.max(0, Math.round(from * RATE));
  const b = Math.min(samples.length, Math.round(to * RATE));
  let sum = 0;
  for (let i = a; i < b; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, b - a));
}

/** @param {Float32Array} samples @param {number} from @param {number} to */
function peak(samples, from, to) {
  let top = 0;
  for (let i = Math.max(0, Math.round(from * RATE)); i < Math.min(samples.length, Math.round(to * RATE)); i++) top = Math.max(top, Math.abs(samples[i]));
  return top;
}

test('the real engine and stage: a part played through repeats in time, and Stop everything silences it', async () => {
  const { song, problems } = loadSong(example);
  assert.deepEqual(problems, []);
  const step = stepSeconds(song);
  const part = /** @type {any} */ (song.parts.bass).a;
  const T0 = 0.5;              // the player's first key
  const ROUND = 32 * step;     // the bass part is two bars
  const PANIC = T0 + 3 * ROUND + 0.05;
  const END = PANIC + 1.2;

  const context = new OfflineAudioContext(2, Math.ceil(END * RATE), RATE);
  const engine = createEngine(context);
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const stage = createStage(canvas);
  const clock = { audio: 0 };
  const session = createSession({
    engine, stage, songs: [song], options: resolveConfig('practice'),
    audioTime: () => clock.audio, perfTime: () => PERF0 + clock.audio * 1000, random: () => 0
  });
  assert.equal(session.snapshot().selected?.id, 'bass');

  /** @type {Map<number, (() => void)[]>} quantum index -> what happens then */
  const plan = new Map();
  const at = (time, fn) => {
    const index = Math.round(time * RATE / QUANTUM);
    if (!plan.has(index)) plan.set(index, []);
    /** @type {(() => void)[]} */ (plan.get(index)).push(fn);
  };
  for (let t = 0.025; t < END - 0.05; t += 0.025) at(t, () => session.tick());
  part.notes.forEach((note, i) => {
    const time = T0 + note.at * step;
    const key = 'test|1|' + note.note + '|' + i;
    at(time, () => session.noteDown({ key, note: note.note, velocity: 100, timeMs: PERF0 + time * 1000 }));
    at(time + 0.08, () => session.noteUp({ key }));
  });
  let repeatingAfterPlay = false;
  at(T0 + 28 * step + 0.1, () => { repeatingAfterPlay = session.snapshot().groups[0].repeating; });
  at(T0 + 2 * ROUND + 6 * step, () => {
    stage.draw(PERF0 + (T0 + 2 * ROUND + 6 * step) * 1000);
    shot('app-real-stage-repeating', canvas);
  });
  at(PANIC, () => session.panic());

  for (const [index, actions] of plan) {
    const time = index * QUANTUM / RATE;
    context.suspend(time).then(() => {
      clock.audio = context.currentTime;
      actions.forEach((fn) => fn());
      context.resume();
    });
  }
  const buffer = await context.startRendering();
  const left = buffer.getChannelData(0);

  assert.ok(repeatingAfterPlay, 'the part repeats after its last key');
  assert.deepEqual(session.faults(), []);
  for (let round = 1; round <= 2; round++) {
    for (const note of part.notes) {
      const time = T0 + round * ROUND + note.at * step;
      assert.ok(rms(left, time + 0.005, time + 0.06) > 0.01, 'sound at round ' + round + ', step ' + note.at + ' (' + time.toFixed(3) + ' s)');
    }
  }
  // The gap before the first note of a round is the end of the long last note, not silence: check a real rest instead.
  const restStart = T0 + ROUND + 3 * step + 0.06;
  assert.ok(rms(left, restStart, T0 + ROUND + 6 * step - 0.01) < rms(left, T0 + ROUND + 0.005, T0 + ROUND + 0.06), 'quieter in the rest than on the note');
  assert.ok(peak(left, PANIC + 0.15, END) < 1e-3, 'silence after Stop everything, peak ' + peak(left, PANIC + 0.15, END));
  assert.equal(session.snapshot().clock.running, false);
});
