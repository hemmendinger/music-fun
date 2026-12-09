// @ts-check
// The session's state as one plain object, ready for a page to draw its
// controls from without working anything out itself.

import { nextKeys, progress } from '../core/follower.js';
import { lessonPiece } from '../core/lesson.js';
import { partSteps } from '../core/song.js';
import { momentAt } from './patterns.js';

const mod = (a, n) => ((a % n) + n) % n;
const copyMoments = (moments) => moments.map((moment) => ({ at: moment.at, notes: moment.notes.slice() }));

/**
 * @typedef {object} Snapshot
 * @property {{ id: string, title: string }[]} songs
 * @property {string | null} songId
 * @property {string[]} problems
 * @property {{ id: string, label: string, bars: number, current: boolean, waiting: boolean, waitBars: number }[]} sections
 *   waiting: chosen, and waiting for the section playing now to end.
 *   waitBars: while waiting, the bars until it starts, counting the one playing now; else 0.
 * @property {{ id: string, label: string, color: string, instrument: string, selected: boolean,
 *   repeating: boolean, resting: boolean, earned: boolean, inLesson: boolean,
 *   progress: { index: number, total: number, rounds: number } }[]} groups
 * @property {null | {
 *   id: string, label: string, moments: { at: number, notes: number[] }[], next: number, wanted: number[],
 *   held: number[], verdict: null | { type: 'hit' | 'wrong', note: number, timeMs: number },
 *   repeatMoment: number | null, repeatRound: number | null, listening: boolean
 * }} selected
 *   moments: of its part, or of the lesson's piece. next: index of the moment wanted next, -1 when none.
 *   wanted: the keys still wanted for it. held: every key down right now, low to high.
 *   repeatMoment: while its part repeats, the index of the moment the repeat is on.
 *   repeatRound: which time round the part that moment belongs to, so with repeatMoment it names one
 *   playing of one moment, even in a part with a single moment.
 *   listening: its lesson is playing a piece for the player to hear, so keys are not followed.
 * @property {{ running: boolean, bar: number, beat: number }} clock  bar and beat from 1, or 0 when stopped.
 * @property {null | { groupId: string, stage: string, kind: 'phrase' | 'whole', phrase: number, count: number }} lesson
 *   phrase from 1; for the whole part it is the number of phrases.
 * @property {{ playing: boolean, groupId: string | null, moment: number }} preview  moment: -1 before the first.
 * @property {Record<string, any>} options
 * @property {string | null} preset
 * @property {boolean} finale
 * @property {boolean} freePlay  No part is followed: nothing is asked for and no key is wrong.
 *   Then `earned` is false for every group, and the chosen group's `next` is -1 and its `wanted` empty.
 */

/**
 * @param {any} s  The session's state.
 * @returns {Snapshot}
 */
export function buildSnapshot(s) {
  const song = s.song;
  const sections = song && Array.isArray(song.sections) ? song.sections : [];
  const running = !!s.transport.running;
  const nowStep = running ? s.transport.position(s.now.audio).step : 0;

  return {
    songs: s.songs.map((item) => ({ id: item.id, title: item.title })),
    songId: song ? song.id : null,
    problems: s.problems.slice(),
    sections: sections.map((section) => ({
      id: section.id,
      label: section.label,
      bars: section.bars,
      current: section.id === s.sectionId,
      waiting: !!s.pending && s.pending.sectionId === section.id,
      waitBars: !!s.pending && s.pending.sectionId === section.id ? waitBars(s, running) : 0
    })),
    groups: s.groups.map((g) => ({
      id: g.id,
      label: g.group.label,
      color: g.group.color,
      instrument: g.group.instrument,
      selected: g.id === s.selectedId,
      repeating: g.repeating,
      resting: !g.part,
      earned: !s.freePlay && !!g.part && g.earned.has(g.part),
      inLesson: !!s.lesson && s.lesson.groupId === g.id,
      progress: progress(g.follow)
    })),
    selected: selectedView(s, running, nowStep),
    clock: running ? clockView(s) : { running: false, bar: 0, beat: 0 },
    lesson: lessonView(s),
    preview: previewView(s),
    options: JSON.parse(JSON.stringify(s.options)),
    preset: s.preset,
    finale: s.finale,
    freePlay: !!s.freePlay
  };
}

function selectedView(s, running, nowStep) {
  const g = s.groups.find((item) => item.id === s.selectedId);
  if (!g) return null;
  const moments = g.follow.moments;
  let repeatMoment = null;
  let repeatRound = null;
  if (g.repeating && running && g.part && nowStep >= 0 && s.scheduler.isPlaying(g.id, nowStep)) {
    const length = partSteps(s.song, g.part);
    const since = nowStep - (s.sectionStart || 0);
    const place = mod(since, length);
    repeatMoment = momentAt(moments, place, true);
    // A place before the first moment still belongs to the round before.
    const early = moments.length > 0 && place + 1e-6 < moments[0].at;
    repeatRound = Math.floor(since / length + 1e-9) - (early ? 1 : 0);
  }
  const inLesson = !!s.lesson && s.lesson.groupId === g.id;
  return {
    id: g.id,
    label: g.group.label,
    moments: copyMoments(moments),
    next: moments.length && !s.freePlay ? g.follow.index : -1,
    wanted: s.freePlay ? [] : nextKeys(g.follow),
    held: [...new Set(s.heldNotes.values())].sort((a, b) => a - b),
    verdict: g.verdict ? Object.assign({}, g.verdict) : null,
    repeatMoment,
    repeatRound,
    listening: inLesson && s.lesson.lesson.stage === 'listen'
  };
}

/** The bars until the waiting section starts, counting the bar playing now. */
function waitBars(s, running) {
  if (!running) return 1;
  const left = (s.pending.step - s.transport.stepAt(s.now.audio)) / s.transport.barSteps;
  return Math.max(1, Math.ceil(left - 1e-6));
}

function clockView(s) {
  const { bar, beat } = s.transport.position(s.now.audio);
  // Before the first bar line (a repeat about to start) the clock shows bar 1.
  return bar < 1 ? { running: true, bar: 1, beat: 1 } : { running: true, bar, beat };
}

function lessonView(s) {
  if (!s.lesson) return null;
  const piece = lessonPiece(s.lesson.lesson);
  if (!piece) return null;
  return {
    groupId: s.lesson.groupId,
    stage: s.lesson.lesson.stage,
    kind: piece.kind,
    phrase: piece.kind === 'whole' ? piece.count : piece.index + 1,
    count: piece.count
  };
}

function previewView(s) {
  const p = s.preview;
  if (!p) return { playing: false, groupId: null, moment: -1 };
  const step = p.from + (s.now.audio - p.start) / p.stepSeconds;
  return { playing: true, groupId: p.groupId, moment: s.now.audio < p.start ? -1 : momentAt(p.moments, step, false) };
}
