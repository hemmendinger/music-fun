// @ts-check
// What the session needs to know about a part's notes when the page plays
// them: which key a sliding note glides from, and which key leads each moment.

/** @typedef {import('../types.js').Part} Part */
/** @typedef {import('../types.js').PartNote} PartNote */
/** @typedef {import('../core/song.js').Moment} Moment */

/**
 * For each note that slides, the key of the note before it. Notes must be
 * sorted by place. With `wrap`, the pattern repeats, so the first note's note
 * before is the last one.
 * @param {PartNote[]} notes
 * @param {boolean} wrap
 * @returns {Map<PartNote, number>}
 */
export function slideSources(notes, wrap) {
  /** @type {Map<PartNote, number>} */
  const sources = new Map();
  notes.forEach((note, index) => {
    if (!note.slide) return;
    for (let back = 1; back < notes.length; back++) {
      let other = index - back;
      if (other < 0) {
        if (!wrap) break;
        other += notes.length;
      }
      // Notes are sorted low to high within a place, so the first one met
      // going back is the highest key of the place before.
      if (notes[other].at !== note.at) {
        sources.set(note, notes[other].note);
        break;
      }
    }
  });
  return sources;
}

/** @type {WeakMap<Part, { loop: { notes: PartNote[], steps: number } }>} */
const loops = new WeakMap();
/** @type {WeakMap<PartNote, { slideFrom?: number, top: number }>} */
const noteInfo = new WeakMap();

/**
 * The scheduler's loop for a part, the same object every time, so the
 * scheduler's own index of it is kept.
 * @param {Part} part
 * @param {number} steps  partSteps of the song.
 */
export function loopOf(part, steps) {
  let found = loops.get(part);
  if (!found || found.loop.steps !== steps) {
    found = { loop: { notes: part.notes, steps } };
    loops.set(part, found);
    describeNotes(part.notes);
  }
  return found.loop;
}

/** @param {PartNote[]} notes */
function describeNotes(notes) {
  const slides = slideSources(notes, true);
  /** @type {Map<number, number>} */
  const tops = new Map();
  for (const note of notes) {
    if (!note.ghost) tops.set(note.at, Math.max(tops.has(note.at) ? /** @type {number} */ (tops.get(note.at)) : -Infinity, note.note));
  }
  for (const note of notes) {
    const top = tops.has(note.at) ? /** @type {number} */ (tops.get(note.at)) : note.note;
    noteInfo.set(note, { slideFrom: slides.get(note), top });
  }
}

/**
 * Facts about a note of a part handed to loopOf.
 * @param {PartNote} note
 * @returns {{ slideFrom?: number, top: number }}
 */
export function infoOf(note) {
  return noteInfo.get(note) || { top: note.note };
}

/**
 * The moment at or just before `place`. With `wrap`, a place before the first
 * moment belongs to the last one (it is still sounding from the round before).
 * @param {Moment[]} moments
 * @param {number} place
 * @param {boolean} wrap
 */
export function momentAt(moments, place, wrap) {
  let found = -1;
  for (let i = 0; i < moments.length; i++) {
    if (moments[i].at <= place + 1e-6) found = i;
    else break;
  }
  return found === -1 && wrap ? moments.length - 1 : found;
}
