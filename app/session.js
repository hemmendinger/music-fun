// @ts-check
// The session: the one object that joins the app's pieces together. Key
// presses and button presses come in; it tells the sound engine what to play
// and the stage what to draw, and keeps a snapshot for the page's controls.
// It owns no clock, timer, page or MIDI access: everything comes in through
// its arguments, so a test can drive it with fakes and hand-moved clocks.
//
// Two clocks meet here. Keys carry times on the performance clock (ms); sound
// is scheduled on the audio clock (s). Every call reads both once, at its
// start, and converts between them with that pair.
//
// The work is shared out in app/session/: play.js (keys, groups, options),
// clock.js (repeats and sections), teach.js (previews and lessons).

import { createTransport, createLoopScheduler } from './core/transport.js';
import { resolveConfig } from './core/config.js';
import { createHeldNotes } from './core/held-notes.js';
import { guard, makeClock, ENGINE_METHODS, STAGE_METHODS } from './session/safe.js';
import { buildSnapshot } from './session/snapshot.js';
import { LOOKAHEAD } from './session/context.js';
import { playParts } from './session/play.js';
import { clockParts } from './session/clock.js';
import { teachParts } from './session/teach.js';

/** @typedef {import('./types.js').Song} Song */
/** @typedef {import('./types.js').Engine} Engine */
/** @typedef {import('./types.js').Stage} Stage */
/** @typedef {import('./session/snapshot.js').Snapshot} Snapshot */

/**
 * @param {{
 *   engine: Engine, stage: Stage,
 *   songs: Song[] | { songs: Song[], problems?: string[] },
 *   options?: Record<string, any>, problems?: string[],
 *   audioTime: () => number, perfTime: () => number, random?: () => number
 * }} args
 *   songs: a list of loaded songs, or what loadSongs gives (its problems are shown too).
 *   options: a resolved config (resolveConfig in app/core/config.js).
 */
export function createSession(args) {
  const input = /** @type {any} */ (args && typeof args === 'object' ? args : {});

  /** @type {string[]} */
  const faultList = [];
  const fault = (where, err) => {
    if (faultList.length >= 50) faultList.shift();
    faultList.push(where + ': ' + (err && err.message ? err.message : String(err)));
  };
  const readClock = makeClock(input.audioTime, input.perfTime, fault);
  const { songs, problems } = readSongs(input.songs, input.problems);
  const transport = createTransport({ tempo: 120 });

  /** @type {any} The context: see Context in app/session/context.js. */
  const ctx = {
    engine: guard(input.engine, ENGINE_METHODS, 'engine', fault),
    stage: guard(input.stage, STAGE_METHODS, 'stage', fault),
    random: typeof input.random === 'function' ? input.random : Math.random,
    options: startOptions(input.options),
    preset: null,
    finale: false,
    freePlay: false,
    held: createHeldNotes(),
    heldNotes: new Map(),
    buttonsDown: new Map(),
    songs,
    problems,
    song: null,
    sectionId: null,
    pending: null,
    sectionStart: 0,
    groups: [],
    selectedId: null,
    transport,
    scheduler: createLoopScheduler({ transport }),
    lesson: null,
    preview: null,
    loopVoices: [],
    now: readClock()
  };
  Object.assign(ctx, playParts(ctx), clockParts(ctx), teachParts(ctx));

  // ---------- Songs ----------

  /** @param {Song} song */
  function openSong(song) {
    ctx.song = song;
    const groupList = Array.isArray(song.groups) ? song.groups : [];
    ctx.stage.setGroups(groupList);
    ctx.engine.setTempo(song.tempo);
    ctx.transport = createTransport({ tempo: song.tempo, stepsPerBeat: song.stepsPerBeat || 4, beatsPerBar: song.beatsPerBar || 4 });
    ctx.scheduler = createLoopScheduler({ transport: ctx.transport, lookahead: LOOKAHEAD, onNote: ctx.loopNote, onBeat: ctx.loopBeat });
    const sections = Array.isArray(song.sections) ? song.sections : [];
    ctx.sectionId = sections.length ? sections[0].id : null;
    ctx.pending = null;
    ctx.sectionStart = 0;
    ctx.groups = groupList.map(ctx.makeGroup);
    ctx.selectedId = ctx.groups.length ? ctx.groups[0].id : null;
    for (const g of ctx.groups) {
      ctx.stage.setGroupState(g.id, { selected: g.id === ctx.selectedId, looping: false, resting: !g.part });
    }
    ctx.showCamera();
  }

  function selectSong(id) {
    const song = songs.find((item) => item.id === id);
    if (!song) return;
    // Everything of the old song stops first.
    ctx.stopAllRepeats();
    ctx.endLesson();
    ctx.cutPreview();
    ctx.releaseKeys(ctx.held.releaseAll());
    if (ctx.finale) {
      ctx.finale = false;
      ctx.stage.setFinale(false, ctx.now.perf);
    }
    openSong(song);
  }

  function panic() {
    ctx.stopAllRepeats();
    ctx.endLesson();
    ctx.cutPreview();
    ctx.loopVoices = [];
    ctx.releaseKeys(ctx.held.releaseAll());
    ctx.buttonsDown.clear();
    ctx.engine.allOff();
    // Whatever was still ringing is silent now.
    ctx.stage.autoCut(null, null, ctx.now.perf, true);
  }

  function tick() {
    if (!ctx.song) return;
    ctx.tickClock();
    ctx.tickFollowers();
    ctx.tickPreview();
  }

  // ---------- What goes out ----------

  /** @returns {Snapshot} */
  function snapshot() {
    try {
      return buildSnapshot(ctx);
    } catch (err) {
      fault('snapshot', err);
      return buildSnapshot(Object.assign({}, ctx, {
        song: null, sectionId: null, pending: null, groups: [], selectedId: null, lesson: null, preview: null, heldNotes: new Map()
      }));
    }
  }

  /** @type {Set<() => void>} */
  const listeners = new Set();
  let depth = 0;
  let notifying = false;
  let lastSeen = '';

  // Listeners hear of a change only when the snapshot really is different.
  function notify() {
    if (notifying || !listeners.size) return;
    const seen = JSON.stringify(snapshot());
    if (seen === lastSeen) return;
    lastSeen = seen;
    notifying = true;
    try {
      for (const listener of [...listeners]) {
        try {
          listener();
        } catch (err) {
          fault('listener', err);
        }
      }
    } finally {
      notifying = false;
    }
  }

  /**
   * Every way in: reads the clocks once, never throws, and tells the
   * listeners at most once, when something they could see changed.
   * @param {string} name
   * @param {(...args: any[]) => void} fn
   * @returns {(...args: any[]) => void}
   */
  function entry(name, fn) {
    return (...callArgs) => {
      if (depth === 0) ctx.now = readClock();
      depth++;
      try {
        fn(...callArgs);
      } catch (err) {
        fault(name, err);
      } finally {
        depth--;
        if (depth === 0) notify();
      }
    };
  }

  /** @param {() => void} listener @returns {() => void} */
  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    if (!listeners.size) lastSeen = JSON.stringify(snapshot());
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /** The first group whose sound is drums, or null. */
  function drumGroupId() {
    try {
      const list = ctx.engine.instruments();
      const drums = new Set((Array.isArray(list) ? list : []).filter((item) => item && item.kind === 'drums').map((item) => item.id));
      const found = ctx.groups.find((g) => drums.has(g.group.instrument));
      return found ? found.id : null;
    } catch (err) {
      fault('drumGroupId', err);
      return null;
    }
  }

  if (songs.length) entry('opening the first song', openSong)(songs[0]);

  return {
    noteDown: entry('noteDown', ctx.noteDown),
    noteUp: entry('noteUp', ctx.noteUp),
    control: entry('control', ctx.control),
    inputGone: entry('inputGone', ctx.inputGone),
    selectGroup: entry('selectGroup', ctx.selectGroup),
    nextGroup: entry('nextGroup', () => ctx.moveSelection(1)),
    previousGroup: entry('previousGroup', () => ctx.moveSelection(-1)),
    loopButton: entry('loopButton', ctx.loopButton),
    startOver: entry('startOver', ctx.startOver),
    selectSection: entry('selectSection', ctx.selectSection),
    preview: entry('preview', ctx.startPreview),
    stopPreview: entry('stopPreview', ctx.stopPreview),
    startLesson: entry('startLesson', ctx.startLesson),
    stopLesson: entry('stopLesson', ctx.endLesson),
    lessonAgain: entry('lessonAgain', ctx.lessonAgain),
    lessonSkip: entry('lessonSkip', ctx.lessonSkip),
    playAll: entry('playAll', ctx.startAllRepeats),
    stopLoops: entry('stopLoops', ctx.stopAllRepeats),
    panic: entry('panic', panic),
    setOption: entry('setOption', ctx.setOption),
    setPreset: entry('setPreset', ctx.setPreset),
    setFinale: entry('setFinale', ctx.setFinale),
    setFreePlay: entry('setFreePlay', ctx.setFreePlay),
    selectSong: entry('selectSong', selectSong),
    tick: entry('tick', tick),
    snapshot,
    subscribe,
    drumGroupId,
    /** What went wrong inside the session lately, newest last; for finding faults, not for the audience. */
    faults: () => faultList.slice()
  };
}

/** @typedef {ReturnType<typeof createSession>} Session */

/** The songs, from a list or from what loadSongs gives. */
function readSongs(given, extraProblems) {
  const list = Array.isArray(given) ? given : given && Array.isArray(given.songs) ? given.songs : [];
  const problems = [];
  if (given && !Array.isArray(given) && Array.isArray(given.problems)) problems.push(...given.problems);
  if (Array.isArray(extraProblems)) problems.push(...extraProblems);
  const songs = list.filter((song) => song && typeof song === 'object' && typeof song.id === 'string' &&
    Number.isFinite(song.tempo) && song.tempo > 0);
  return { songs, problems: problems.filter((text) => typeof text === 'string') };
}

/** The options given, with anything missing filled in from the defaults. */
function startOptions(given) {
  const base = resolveConfig();
  if (!given || typeof given !== 'object') return base;
  return Object.assign(base, given);
}
