// @ts-check
// The page's entry: it joins the browser (sound, MIDI, the computer keyboard,
// saved choices, timers) to the session, the stage and the controls.
//
// Before Start there is no sound engine: the session runs on a silent
// stand-in, so the stage and every control can be shown at once. Start makes
// the audio context inside the click itself, then the real engine and a
// fresh session, then asks for MIDI.

import { createSession } from './session.js';
import { createEngine } from './sound/engine.js';
import { createStage } from './stage/stage.js';
import { createKittenStage } from './kittens/kittenStage.js';
import { loadSongs } from './songs/index.js';
import { createMidiInput } from './core/midi.js';
import { resolveConfig, loadSavedOptions, OPTION_INFO } from './core/config.js';
import { createSilentEngine } from './ui/silent-engine.js';
import { createPage, savedSong } from './ui/page.js';
import { restoreTuning } from './ui/tuning.js';
import { KEY_LABELS } from './ui/keys.js';
import { startTicker } from './ui/ticker.js';
import { askBranch, showBranch } from './ui/branch.js';
import * as words from './ui/words.js';

/** @typedef {import('./session.js').Session} Session */
/** @typedef {import('./types.js').Song} Song */

const TICK_MS = 25;

/** @returns {Storage | null} */
function openStorage() {
  try {
    const storage = window.localStorage;
    storage.getItem('music-fun.options');
    return storage;
  } catch (err) {
    return null;
  }
}

const storage = openStorage();
restoreTuning(storage);

const root = /** @type {HTMLElement} */ (document.getElementById('app'));
root.replaceChildren();
const page = createPage(root, {
  storage,
  clipboard: navigator.clipboard || null,
  onStart: start,
  onStage: showStage,
  onStop: () => letGoOfKittens()
});
const stage = createStage(page.canvas);
// The second stage: a kitten for each key, lit while the key is held. It hears
// the keyboard directly, and the session tells it of every note it plays by
// itself (a repeat, a preview), so those light their kittens too.
const kittens = createKittenStage(page.kittenCanvas);
// What the session is given as its stage: the dancers, with the notes the
// page plays by itself passed on to the kittens.
const sessionStage = Object.assign({}, stage, { autoNote: kittens.autoNote, autoCut: kittens.autoCut });
let kittenKeys = { low: 41, high: 72 };
/** @type {Map<string, number>} keys held on the keyboard: the key's own name -> its note */
const kittenHolds = new Map();

/**
 * Only the stage on show is redrawn on every frame.
 * @param {string} id  'dancers' or 'kittens'
 */
function showStage(id) {
  if (id === 'kittens') {
    stage.stop();
    kittens.start();
  } else {
    kittens.stop();
    stage.start();
  }
}

function letGoOfKittens() {
  kittenHolds.clear();
  kittens.releaseAll(performance.now());
}

showStage(page.stage());

/** @type {{ songs: Song[], problems: string[] }} */
let loaded = { songs: [], problems: [] };
/** @type {Session | null} */
let session = null;
/** @type {AudioContext | null} */
let audio = null;
/** @type {any} */
let access = null;
let askingForMidi = false;
let midiProblem = '';
let started = false;
let stopTicker = () => {};
let ticks = 0;

const midi = createMidiInput({
  onNote(note) {
    if (!session) return;
    // The sound first; the kittens and the delay figure after.
    if (note.down) session.noteDown({ key: note.key, note: note.note, velocity: note.velocity, timeMs: note.timeMs });
    else session.noteUp({ key: note.key });
    if (note.down) {
      kittenHolds.set(note.key, note.note);
      kittens.press(note.note, note.timeMs);
    } else if (kittenHolds.delete(note.key)) {
      kittens.release(note.note, note.timeMs);
    }
    if (note.down) page.details.noteDelay(performance.now() - note.timeMs);
  },
  onControl(control) {
    if (session) session.control({ controller: control.controller, value: control.value });
  },
  onInputGone(inputId) {
    if (session) session.inputGone(inputId);
    // An unplugged keyboard sends no releases, so its kittens are put out here.
    for (const [key, note] of [...kittenHolds]) {
      if (!key.startsWith(inputId + '|')) continue;
      kittenHolds.delete(key);
      kittens.release(note, performance.now());
    }
  },
  onDevices(devices) {
    const connected = devices.filter((device) => device.connected);
    page.details.setDevice(connected.length ? connected.map((device) => device.name).join(', ') : 'none connected');
    if (started) page.setStatus(words.deviceStatus(devices, KEY_LABELS.stop));
  }
});

/**
 * A session over the loaded songs, carrying on from the one before.
 * @param {import('./types.js').Engine} engine
 * @param {() => number} audioTime
 */
function makeSession(engine, audioTime) {
  const before = session ? session.snapshot() : null;
  const next = createSession({
    engine,
    stage: sessionStage,
    songs: loaded,
    options: before ? before.options : resolveConfig('practice', loadSavedOptions(storage)),
    audioTime,
    perfTime: () => performance.now()
  });
  const songId = before ? before.songId : savedSong(storage);
  if (songId && songId !== next.snapshot().songId) next.selectSong(songId);
  if (before) {
    if (before.preset) {
      // The set stays marked; choices made after it are put back on top.
      next.setPreset(before.preset);
      const now = next.snapshot().options;
      for (const name of Object.keys(OPTION_INFO)) if (now[name] !== before.options[name]) next.setOption(name, before.options[name]);
    }
    const section = before.sections.find((item) => item.current);
    if (section) next.selectSection(section.id);
    if (before.selected) next.selectGroup(before.selected.id);
    if (before.finale) next.setFinale(true);
  }
  if (session) session.panic();
  session = next;
  // One kitten for each key of the keyboard the options describe.
  const keyboard = next.snapshot().options.keyboard;
  if (keyboard && (keyboard.low !== kittenKeys.low || keyboard.high !== kittenKeys.high)) {
    kittenKeys = { low: keyboard.low, high: keyboard.high };
    kittenHolds.clear();
    kittens.setKeys(kittenKeys);
  }
  page.setSession(next, engine.instruments());
  return next;
}

function tick() {
  if (session) session.tick();
  // Out of sight the screen is not redrawn, so the dancers are brought up to
  // date here a few times a second: they are in place when the page is seen
  // again, or when the stage is switched back from the kittens.
  ticks++;
  if ((document.hidden || page.stage() !== 'dancers') && ticks % 10 === 0) stage.draw(performance.now());
  // The kittens, when not on show, only keep count of what is held and played.
  if ((document.hidden || page.stage() !== 'kittens') && ticks % 10 === 0) kittens.catchUp(performance.now());
}

// ---------- Start ----------

function showStartButton() {
  if (!audio || audio.state !== 'running') {
    page.setStartButton({ text: 'Start', disabled: false });
  } else if (midiProblem && midiProblem !== 'this browser has no Web MIDI') {
    page.setStartButton({ text: 'Try MIDI again', disabled: false });
  } else {
    page.setStartButton({ text: 'Running', disabled: askingForMidi || !!access || !!midiProblem });
  }
}

function audioChanged() {
  if (audio && audio.state !== 'running' && started) page.setStatus(words.asleep());
  else if (audio && audio.state === 'running' && started && access) page.setStatus(words.deviceStatus(midi.devices(), KEY_LABELS.stop));
  page.details.updateFacts();
  showStartButton();
}

function requestMidi() {
  const nav = /** @type {any} */ (navigator);
  if (typeof nav.requestMIDIAccess !== 'function') {
    midiProblem = 'this browser has no Web MIDI';
    page.details.setDevice(midiProblem);
    page.setStatus(words.noWebMidi());
    showStartButton();
    return;
  }
  askingForMidi = true;
  midiProblem = '';
  page.setStatus(words.waitingForMidi());
  page.details.setDevice('waiting for Chrome');
  showStartButton();
  let asked;
  try {
    asked = Promise.resolve(nav.requestMIDIAccess({ sysex: false }));
  } catch (err) {
    asked = Promise.reject(err);
  }
  asked.then((granted) => {
    askingForMidi = false;
    access = granted;
    midi.useAccess(granted);
    page.setStatus(words.deviceStatus(midi.devices(), KEY_LABELS.stop));
    showStartButton();
  }, (err) => {
    askingForMidi = false;
    const failure = words.midiFailure(err);
    midiProblem = failure.device;
    page.details.setDevice(failure.device);
    page.setStatus(failure);
    showStartButton();
  });
}

// Not async on purpose: the audio context must be made inside the click
// itself, before any waiting, or Chrome keeps it silent.
function start() {
  if (!loaded.songs.length && !session) return;
  if (!audio || audio.state === 'closed') {
    const AudioCtx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    audio = /** @type {AudioContext} */ (new AudioCtx({ latencyHint: 'interactive' }));
    const context = audio;
    const engine = createEngine(context);
    makeSession(engine, () => context.currentTime);
    context.onstatechange = audioChanged;
    page.details.setAudio(context, engine.analyser);
  }
  // A context that went to sleep (a closed lid, another tab) wakes here, inside the click.
  audio.resume().catch(() => {});
  started = true;
  page.setStarted(true);
  if (!access && !askingForMidi) requestMidi();
  else page.setStatus(words.deviceStatus(midi.devices(), KEY_LABELS.stop));
  page.details.updateFacts();
  showStartButton();
}

// ---------- Keys, leaving and coming back ----------

window.addEventListener('keydown', (event) => page.keys.keyDown(event));
window.addEventListener('keyup', (event) => page.keys.keyUp(event));
window.addEventListener('blur', () => page.keys.letGo());

// Leaving the page lets go of the keyboard and the sound card.
window.addEventListener('pagehide', () => {
  if (session) session.panic();
  midi.stop();
  stopTicker();
  if (audio && audio.state !== 'closed') audio.close().catch(() => {});
});
// Coming back to a page the browser kept in memory starts it afresh.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

// ---------- Opening ----------

page.setStatus({ kind: 'info', lines: ['Loading the songs…'] });
page.setStartButton({ text: 'Start', disabled: true });

loadSongs().then((result) => {
  loaded = result;
  makeSession(createSilentEngine(), () => performance.now() / 1000);
  stopTicker = startTicker(tick, TICK_MS);
  if (!loaded.songs.length) {
    page.setStatus({ kind: 'bad', lines: ['No song could be loaded.', 'See the problems listed on the right.'] });
    return;
  }
  page.setStatus(words.beforeStart());
  page.setStartButton({ text: 'Start', disabled: false });
  const perms = /** @type {any} */ (navigator).permissions;
  if (perms && perms.query) {
    perms.query({ name: 'midi' }).then((permission) => {
      if (!started && permission.state === 'denied') page.setStatus(words.blockedBeforeStart());
    }, () => {});
  }
  document.body.dataset.ready = 'true';
}, (err) => {
  page.setStatus({ kind: 'bad', lines: ['The songs could not be loaded.', err && err.message ? String(err.message) : String(err)] });
});

// Which branch of the project this is, for telling several open copies apart.
const pageTitle = document.title;
askBranch().then((branch) => showBranch(document, page.parts.branchTag, branch, pageTitle));

// For looking around from the browser's console; nothing on the page uses it.
/** @type {any} */ (window).musicFun = { session: () => session, stage, kittens, page, audio: () => audio };
