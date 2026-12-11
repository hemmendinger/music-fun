// @ts-check
// The whole page, built into one element: the top line, the stage (dancers or
// kittens, chosen beside the top line), the chosen group's part, the groups,
// the sections and clock, and the folded panels.
// It knows nothing of audio or MIDI: app/main.js hands it a session and tells
// it what happened. It draws from the session's snapshot on the next frame
// after a change, so a key press never waits for the page.

import { h, setText, setAttr, setHidden, setDisabled, keyButton } from './dom.js';
import { createGroupButtons } from './groups.js';
import { createPartPanel } from './part.js';
import { createSections } from './sections.js';
import { createOptionsPanel } from './options.js';
import { createTuningPanel } from './tuning.js';
import { createDetailsPanel } from './details.js';
import { createComputerKeys, KEY_LABELS, DOUBLE_PRESS_MS } from './keys.js';

/** @typedef {import('../session.js').Session} Session */
/** @typedef {import('../session/snapshot.js').Snapshot} Snapshot */
/** @typedef {import('../types.js').InstrumentInfo} InstrumentInfo */
/** @typedef {import('./words.js').Status} Status */

const SONG_KEY = 'music-fun.song';
const STAGE_KEY = 'music-fun.stage';

/**
 * The stages to choose from. The first is shown until another is chosen.
 * characters: the stage shows each group's dancers. Where it does not, the
 * page calls a group by its sound ("Keyboard riff"), not by dancers that are
 * nowhere to be seen ("Cat swimmers").
 * freePlay: the stage is for playing whatever you like. The session then
 * follows no part: nothing is asked for and no key is wrong.
 */
export const STAGES = [
  { id: 'dancers', label: 'Dancers', characters: true, freePlay: false },
  { id: 'kittens', label: 'Kittens', characters: false, freePlay: true }
];

/** The stage chosen on an earlier visit, or the first one. @param {Storage | null} storage */
export function savedStage(storage) {
  try {
    const id = storage ? storage.getItem(STAGE_KEY) : null;
    return STAGES.some((stage) => stage.id === id) ? /** @type {string} */ (id) : STAGES[0].id;
  } catch (err) {
    return STAGES[0].id;
  }
}

/** The song chosen on an earlier visit, or null. @param {Storage | null} storage */
export function savedSong(storage) {
  try {
    const id = storage ? storage.getItem(SONG_KEY) : null;
    return typeof id === 'string' && id ? id : null;
  } catch (err) {
    return null;
  }
}

/** @param {Storage | null} storage @param {string} id */
export function saveSong(storage, id) {
  try {
    if (storage) storage.setItem(SONG_KEY, id);
  } catch (err) {
    // The choice is simply not kept.
  }
}

/**
 * @param {HTMLElement} root
 * @param {{
 *   storage?: Storage | null,
 *   clipboard?: { writeText(text: string): Promise<void> } | null,
 *   onStart?: () => void,
 *   onStage?: (id: string) => void,
 *   onStop?: () => void
 * }} [options]
 */
export function createPage(root, options = {}) {
  const storage = options.storage || null;
  /** @type {Session | null} */
  let session = null;
  /** @type {Map<string, string>} */
  let sounds = new Map();
  /** @type {InstrumentInfo[]} */
  let instruments = [];
  let started = false;
  let stageOnly = false;
  let stageId = savedStage(storage);
  /** @type {Snapshot | null} */
  let last = null;
  /** @type {string | null | undefined} */
  let drumGroup;
  let drumSongId = '';
  let unsubscribe = () => {};

  /** @param {(session: Session) => void} fn */
  const run = (fn) => {
    if (session) fn(session);
  };
  const snapshot = () => /** @type {Session} */ (session).snapshot();
  /** What the stage on show is like. */
  const stageNow = () => STAGES.find((stage) => stage.id === stageId) || STAGES[0];
  /** Stop everything: the sound, and whatever else main.js wants let go. */
  const stopAll = () => {
    run((s) => s.panic());
    if (options.onStop) options.onStop();
  };
  const host = { run, keys: KEY_LABELS };

  // ---------- Top line ----------
  const songSelect = h('select', { id: 'song', attrs: { 'aria-label': 'Song' } });
  songSelect.addEventListener('change', () => {
    const id = songSelect.value;
    run((s) => s.selectSong(id));
    saveSong(storage, id);
  });
  const songChooser = h('label', { className: 'song-chooser', hidden: true }, [h('span', { text: 'Song' }), songSelect]);
  const statusText = h('span', { className: 'status-main' });
  const statusMore = h('span', { className: 'status-more' });
  const status = h('div', { className: 'status', id: 'status', attrs: { role: 'status', 'aria-live': 'polite' } }, [statusText, statusMore]);
  const help = h('div', { className: 'help', id: 'help', hidden: true });
  const startButton = h('button', { type: 'button', id: 'start', className: 'primary', text: 'Start', on: { click: () => options.onStart && options.onStart() } });
  const stop = keyButton('Stop everything', KEY_LABELS.stop, stopAll, { id: 'stop', className: 'stop' });
  const stageSelect = h('select', { id: 'stageChoice', attrs: { 'aria-label': 'Stage' } },
    STAGES.map((stage) => h('option', { value: stage.id, text: stage.label })));
  stageSelect.value = stageId;
  stageSelect.addEventListener('change', () => {
    setStage(stageSelect.value);
    // The computer keys are left alone while a chooser has them, so it lets go at once.
    stageSelect.blur();
  });
  const stageChooser = h('label', { className: 'stage-chooser' }, [h('span', { text: 'Stage' }), stageSelect]);
  // The status is only as wide as its words, so the stage chooser sits right beside it.
  // Empty and hidden until main.js learns which branch of the project this is.
  const branchTag = h('span', { className: 'branch-tag', hidden: true });
  const header = h('header', { className: 'top' }, [
    h('h1', { text: 'music-fun' }), branchTag, songChooser, status, stageChooser, h('span', { className: 'top-space' }), startButton, stop.button
  ]);

  // ---------- Stage and the part ----------
  const canvas = h('canvas', {
    id: 'stage', width: 1280, height: 720,
    hidden: stageId !== 'dancers',
    attrs: { role: 'img', 'aria-label': 'The stage: a lane of dancers for each group, in front of a wall of lamps' }
  });
  const kittenCanvas = h('canvas', {
    id: 'kittenStage', width: 1280, height: 720,
    hidden: stageId !== 'kittens',
    attrs: { role: 'img', 'aria-label': 'The kitten stage: a kitten for each key, floating slowly; the kittens of held keys glow' }
  });
  const showControls = h('button', {
    type: 'button', className: 'show-controls', id: 'showControls',
    on: { click: () => setStageOnly(false) }
  }, [h('span', { text: 'Show controls' }), h('kbd', { text: KEY_LABELS.stageOnly })]);
  const stageBox = h('div', { className: 'stage-box' }, [canvas, kittenCanvas, showControls]);
  const part = createPartPanel(host);

  // ---------- The side ----------
  const groups = createGroupButtons(host);
  const sections = createSections(host);
  const problems = h('section', { className: 'panel problems', id: 'problems', hidden: true });
  const optionsPanel = createOptionsPanel({ run, snapshot, storage, keys: KEY_LABELS, setStageOnly });
  optionsPanel.element.addEventListener('toggle', () => render());
  const tuning = createTuningPanel({ storage, clipboard: options.clipboard || null });
  const details = createDetailsPanel();
  const keyRows = [
    ['1 to 9', 'choose a group; twice quickly plays or stops it'], [KEY_LABELS.previousGroup + ' ' + KEY_LABELS.nextGroup, 'group before or after'],
    [KEY_LABELS.preview, 'Preview'], [KEY_LABELS.previousSection + ' ' + KEY_LABELS.nextSection, 'section before or after'],
    [KEY_LABELS.repeat, 'Repeat'], [KEY_LABELS.startOver, 'Start over'],
    [KEY_LABELS.stageOnly, 'Stage only'], [KEY_LABELS.stop, 'Stop everything'],
    [KEY_LABELS.start, 'Start, until the sound is on']
  ];
  const keyHelp = h('section', { className: 'panel key-help' }, [
    h('h2', { text: 'Computer keys' }),
    h('dl', { className: 'key-list' }, keyRows.map(([key, what]) => h('div', {}, [h('dt', {}, [h('kbd', { text: key })]), h('dd', { text: what })])))
  ]);

  const main = h('main', { className: 'layout' }, [
    h('div', { className: 'stage-column' }, [stageBox, part.element]),
    h('div', { className: 'side-column' }, [
      groups.element, sections.element, problems, optionsPanel.element, tuning.element, details.element, keyHelp
    ])
  ]);
  root.append(header, help, main);

  const keys = createComputerKeys({
    run,
    started: () => started,
    drumsOn: () => !!(last && last.options.qwertyDrums),
    drumGroup: () => {
      if (!session || !last) return null;
      if (drumGroup === undefined || drumSongId !== last.songId) {
        drumGroup = session.drumGroupId();
        drumSongId = String(last.songId);
      }
      return drumGroup;
    },
    toggleStageOnly: () => setStageOnly(!stageOnly),
    start: () => {
      if (started || startButton.disabled || !options.onStart) return false;
      options.onStart();
      return true;
    },
    stop: stopAll,
    pressGap: (ms) => details.pressGap(ms, DOUBLE_PRESS_MS)
  });

  // ---------- Drawing from the snapshot ----------

  let pending = false;
  let rafId = 0;
  /** @type {any} */
  let timerId = 0;

  function schedule() {
    if (pending) return;
    pending = true;
    rafId = requestAnimationFrame(render);
    // A page in the background gets no frames; it still catches up.
    timerId = setTimeout(render, 250);
  }

  /** Brings every control up to date with the session now. */
  function render() {
    cancelAnimationFrame(rafId);
    clearTimeout(timerId);
    pending = false;
    if (!session) return;
    const snap = session.snapshot();
    last = snap;

    if (songSelect.options.length !== snap.songs.length || [...songSelect.options].some((o, i) => o.value !== snap.songs[i].id)) {
      songSelect.replaceChildren(...snap.songs.map((song) => h('option', { value: song.id, text: song.title })));
    }
    if (snap.songId && songSelect.value !== snap.songId) songSelect.value = snap.songId;
    setHidden(songChooser, snap.songs.length < 2);

    const characters = stageNow().characters;
    groups.update(snap, sounds, started, characters);
    part.update(snap, { started, sounds, characters });
    sections.update(snap);
    // Folded away, the options wait until they are opened.
    if (/** @type {HTMLDetailsElement} */ (optionsPanel.element).open) optionsPanel.update(snap);
    const chosen = snap.selected ? snap.groups.find((g) => g.id === snap.selected?.id) : null;
    tuning.showSound(chosen ? chosen.instrument : '');

    const problemText = snap.problems.join('\n');
    if (problems.dataset.text !== problemText) {
      problems.dataset.text = problemText;
      problems.replaceChildren(
        h('h2', { text: 'Problems in the song files' }),
        h('ul', {}, snap.problems.map((text) => h('li', { text })))
      );
    }
    setHidden(problems, !snap.problems.length);
    setDisabled(stop.button, !started);
  }

  // ---------- What main.js calls ----------

  /**
   * Shows this session from now on.
   * @param {Session} next
   * @param {InstrumentInfo[]} list  engine.instruments()
   */
  function setSession(next, list) {
    unsubscribe();
    session = next;
    instruments = Array.isArray(list) ? list : [];
    sounds = new Map(instruments.map((item) => [item.id, item.label]));
    drumGroup = undefined;
    next.setFreePlay(stageNow().freePlay);
    unsubscribe = next.subscribe(schedule);
    render();
  }

  /** @param {boolean} on */
  function setStarted(on) {
    started = on;
    schedule();
  }

  /** @param {Status} value */
  function setStatus(value) {
    const lines = value.lines.length ? value.lines : [''];
    setAttr(status, 'data-kind', value.kind);
    setText(statusText, lines[0]);
    const problem = value.kind === 'bad' || value.kind === 'warn';
    setText(statusMore, problem ? '' : lines.slice(1).join(' '));
    setAttr(status, 'title', lines.join('\n'));
    help.replaceChildren(...(problem ? lines.slice(1) : []).map((text) => h('p', { text })));
    setAttr(help, 'data-kind', value.kind);
    setHidden(help, !problem || lines.length < 2);
  }

  /** @param {{ text: string, disabled: boolean }} state */
  function setStartButton(state) {
    setText(startButton, state.text);
    setDisabled(startButton, state.disabled);
  }

  /** @param {boolean} on */
  function setStageOnly(on) {
    stageOnly = on;
    root.classList.toggle('stage-only', on);
    if (on && optionsPanel.stageOnly.ownerDocument.activeElement instanceof HTMLElement) {
      optionsPanel.stageOnly.ownerDocument.activeElement.blur();
    }
  }

  /**
   * Shows the dancers or the kittens. The choice is kept for the next visit.
   * @param {string} id
   */
  function setStage(id) {
    stageId = STAGES.some((stage) => stage.id === id) ? id : STAGES[0].id;
    if (stageSelect.value !== stageId) stageSelect.value = stageId;
    setHidden(canvas, stageId !== 'dancers');
    setHidden(kittenCanvas, stageId !== 'kittens');
    try {
      if (storage) storage.setItem(STAGE_KEY, stageId);
    } catch (err) {
      // The choice is simply not kept.
    }
    if (options.onStage) options.onStage(stageId);
    run((s) => s.setFreePlay(stageNow().freePlay));
    // The groups are named differently from stage to stage.
    render();
  }

  return {
    canvas,
    kittenCanvas,
    keys,
    details,
    setSession,
    setStarted,
    setStatus,
    setStartButton,
    setStageOnly,
    setStage,
    render,
    isStageOnly: () => stageOnly,
    /** 'dancers' or 'kittens'. */
    stage: () => stageId,
    /** For tests and main.js. */
    parts: { header, branchTag, status, help, startButton, stopButton: stop.button, songSelect, songChooser, stageSelect, problems, groups, part, sections, options: optionsPanel, tuning, details: details }
  };
}
