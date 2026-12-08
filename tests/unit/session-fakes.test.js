// @ts-check
// Fakes for the session tests: an engine and a stage that write down every
// call, a small made-up song, and clocks moved by hand. The other
// session-*.test.js files import these.

import { test, assert } from '../harness.js';
import { createSession } from '../../app/session.js';
import { loadSong } from '../../app/core/song.js';
import { resolveConfig } from '../../app/core/config.js';

export const AUDIO0 = 10;   // the audio clock (s) starts here
export const PERF0 = 5000;  // and the performance clock (ms) here, at the same moment
export const STEP = 0.125;  // one grid step at 120 beats a minute

/** Performance time (ms) of an audio time (s). */
export const ms = (audio) => PERF0 + (audio - AUDIO0) * 1000;

/**
 * Tempo 120, so a step is 0.125 s and a bar 2 s. Sections a, b and c, one bar each.
 * bass: the same part in a and b, another in c. lead: two phrases in a, another part in b.
 * drums: only in a. pad: only in c, so it plays freely in a and b.
 */
export function tinySong(extra = {}) {
  const { song, problems } = loadSong(Object.assign({
    id: 'tiny',
    title: 'Tiny',
    tempo: 120,
    sections: [
      { id: 'a', label: 'A', bars: 1 },
      { id: 'b', label: 'B', bars: 1 },
      { id: 'c', label: 'C', bars: 1 }
    ],
    groups: [
      { id: 'bass', label: 'Bass people', instrument: 'bass', figure: 'x', color: '#112233' },
      { id: 'lead', label: 'Lead people', instrument: 'lead', figure: 'x', color: '#445566' },
      { id: 'drums', label: 'Drum people', instrument: 'drums', figure: 'x', color: '#778899' },
      { id: 'pad', label: 'Pad people', instrument: 'pad', figure: 'x', color: '#aabbcc' }
    ],
    parts: {
      bass: {
        a: {
          bars: 1,
          notes: [
            { at: 0, note: 45, len: 2 }, { at: 4, note: 48, len: 2 }, { at: 8, note: 50, len: 2 },
            { at: 12, note: 52, len: 2, slide: true }, { at: 14, note: 40, ghost: true }
          ]
        },
        b: 'a',
        c: { bars: 1, notes: [{ at: 0, note: 41 }, { at: 8, note: 43 }] }
      },
      lead: {
        a: { bars: 1, notes: [{ at: 0, note: 64 }, { at: 2, note: 62 }, { at: 8, note: 60 }, { at: 10, note: 57 }] },
        b: { bars: 1, notes: [{ at: 0, note: 67 }, { at: 4, note: 69 }] }
      },
      drums: {
        a: {
          bars: 1,
          notes: [
            { at: 0, note: 60 }, { at: 2, note: 66, ghost: true }, { at: 4, note: 63 },
            { at: 8, note: 60 }, { at: 12, note: 63 }
          ]
        }
      },
      pad: { c: { bars: 1, notes: [{ at: 0, note: 57 }] } }
    }
  }, extra));
  if (problems.length && !extra.allowProblems) throw new Error('the tiny song has problems: ' + problems.join(' '));
  return song;
}

/** @param {string} [broken]  An instrument whose sounds throw. */
export function fakeEngine(broken) {
  /** @type {{ name: string, args: any[], result?: any }[]} */
  const calls = [];
  let count = 0;
  const record = (name, args, makes) => {
    const call = { name, args };
    calls.push(call);
    if (makes) {
      if (args[0] === broken) throw new Error('there is no sound called ' + broken);
      call.result = { voice: ++count, name, instrument: args[0], note: args[1] };
      return call.result;
    }
    return undefined;
  };
  return {
    calls,
    context: /** @type {any} */ (null),
    master: /** @type {any} */ (null),
    analyser: /** @type {any} */ (null),
    noteOn: (...args) => record('noteOn', args, true),
    noteOff: (...args) => record('noteOff', args, false),
    play: (...args) => record('play', args, true),
    cut: (...args) => record('cut', args, false),
    allOff: (...args) => record('allOff', args, false),
    setSweep: (...args) => record('setSweep', args, false),
    setTempo: (...args) => record('setTempo', args, false),
    instruments: () => [
      { id: 'bass', label: 'Bass', kind: 'synth', mono: true, hint: '', testNote: 45 },
      { id: 'lead', label: 'Lead', kind: 'synth', mono: false, hint: '', testNote: 64 },
      { id: 'drums', label: 'Drums', kind: 'drums', mono: false, hint: '', testNote: 60 },
      { id: 'pad', label: 'Pad', kind: 'synth', mono: false, hint: '', testNote: 57 }
    ]
  };
}

export const LIMITS = Object.freeze({ count: 12, min: 3, max: 11, home: 5 });

export function fakeStage() {
  /** @type {{ name: string, args: any[] }[]} */
  const calls = [];
  const finaleLimits = { count: 40, min: 0, max: 39, home: 0 };
  let finale = false;
  const record = (name) => (...args) => {
    calls.push({ name, args });
  };
  return {
    calls,
    setGroups: record('setGroups'),
    limits: (id) => {
      calls.push({ name: 'limits', args: [id] });
      return Object.assign({}, finale ? finaleLimits : LIMITS);
    },
    step: record('step'),
    place: record('place'),
    react: record('react'),
    routine: record('routine'),
    setGroupState: record('setGroupState'),
    beat: record('beat'),
    setCamera: record('setCamera'),
    autoNote: record('autoNote'),
    autoCut: record('autoCut'),
    setFinale: (on, timeMs) => {
      finale = on;
      calls.push({ name: 'setFinale', args: [on, timeMs] });
    },
    draw: record('draw'),
    start: record('start'),
    stop: record('stop')
  };
}

/**
 * A session on fakes, with hand-moved clocks.
 * @param {{ songs?: any, options?: Record<string, any>, preset?: string, broken?: string }} [setup]
 */
export function makeRig(setup = {}) {
  const time = { audio: AUDIO0, perf: PERF0 };
  const engine = fakeEngine(setup.broken);
  const stage = fakeStage();
  const session = createSession({
    engine: /** @type {any} */ (engine),
    stage: /** @type {any} */ (stage),
    songs: setup.songs || [tinySong()],
    options: resolveConfig(setup.preset || 'practice', setup.options || {}),
    audioTime: () => time.audio,
    perfTime: () => time.perf,
    random: () => 0
  });

  /** Moves both clocks to this audio time at once, without a tick. */
  const setTime = (audio) => {
    time.audio = audio;
    time.perf = ms(audio);
  };
  /** Moves the clocks on in 25 ms steps up to this audio time, ticking at each. */
  const runTo = (audio) => {
    const start = time.audio;
    if (audio < start - 1e-9) throw new Error('the test asked the clock to go back from ' + start + ' to ' + audio);
    const count = Math.ceil((audio - start) / 0.025 - 1e-9);
    for (let i = 1; i <= count; i++) {
      setTime(Math.min(audio, start + i * 0.025));
      session.tick();
    }
  };
  /** Presses a key now (on the 'kb' input), and optionally for a group. */
  const press = (note, groupId) => session.noteDown({ key: 'kb|1|' + note, note, velocity: 100, timeMs: time.perf, groupId });
  const release = (note) => session.noteUp({ key: 'kb|1|' + note });
  /**
   * Plays [audioTime, ...notes] rows: the clocks run to each time, the keys
   * go down together, and come up 0.05 s later.
   * @param {[number, ...number[]][]} rows
   */
  const playRows = (rows, groupId) => {
    for (const [at, ...notes] of rows) {
      runTo(at);
      for (const note of notes) press(note, groupId);
      runTo(at + 0.05);
      for (const note of notes) release(note);
    }
  };

  const engineCalls = (name) => engine.calls.filter((call) => call.name === name);
  const stageCalls = (name, groupId) => stage.calls.filter((call) => call.name === name && (groupId === undefined || call.args[0] === groupId));
  /** The repeat's and previews' notes: { instrument, note, when, seconds, options }. */
  const plays = (instrument) => engineCalls('play')
    .filter((call) => instrument === undefined || call.args[0] === instrument)
    .map((call) => ({ note: call.args[1], vel: call.args[2], when: call.args[3], seconds: call.args[4], options: call.args[5], voice: call.result }));
  const snap = () => session.snapshot();
  const group = (id) => /** @type {any} */ (snap().groups.find((g) => g.id === id));

  /** Every voice a key started has been ended. */
  const keysAllEnded = () => {
    const ended = new Set(engineCalls('noteOff').map((call) => call.args[0]));
    return engineCalls('noteOn').every((call) => !call.result || ended.has(call.result));
  };

  return { session, engine, stage, time, setTime, runTo, press, release, playRows, engineCalls, stageCalls, plays, snap, group, keysAllEnded };
}

/** The rows that play the tiny bass part once, starting at `start` in time with the song. */
export const bassRows = (start) => /** @type {[number, ...number[]][]} */ ([
  [start, 45], [start + 4 * STEP, 48], [start + 8 * STEP, 50], [start + 12 * STEP, 52]
]);

export const near = (a, b) => Math.abs(a - b) < 1e-6;

test('the fakes: a session opens the first song on them', () => {
  const rig = makeRig();
  assert.equal(rig.stageCalls('setGroups').length, 1);
  assert.deepEqual(rig.engineCalls('setTempo').map((call) => call.args[0]), [120]);
  const snap = rig.snap();
  assert.equal(snap.songId, 'tiny');
  assert.deepEqual(snap.songs, [{ id: 'tiny', title: 'Tiny' }]);
  assert.deepEqual(snap.groups.map((g) => g.id), ['bass', 'lead', 'drums', 'pad']);
  assert.equal(rig.group('bass').selected, true);
  assert.equal(rig.group('pad').resting, true);
  assert.equal(snap.sections[0].current, true);
  assert.deepEqual(snap.clock, { running: false, bar: 0, beat: 0 });
  assert.deepEqual(rig.session.faults(), []);
});
