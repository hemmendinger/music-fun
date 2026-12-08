// @ts-check
// Loading a song file, and the questions the rest of the app asks of a song.
// A song with mistakes still loads as far as it can: the bad bits are left out
// and each one is described in a plain sentence, so one typo never blanks the page.

/** @typedef {import('../types.js').Song} Song */
/** @typedef {import('../types.js').Part} Part */
/** @typedef {import('../types.js').PartNote} PartNote */
/** @typedef {import('../types.js').Section} Section */
/** @typedef {import('../types.js').Group} Group */

/**
 * A moment the player has to play: the keys that share one place in the part.
 * @typedef {{ at: number, notes: number[] }} Moment
 */

/**
 * A stretch of a part with a pause before and after it.
 * @typedef {object} Phrase
 * @property {number} from        Step of its first moment. Negative for lead-in notes taken from the end of the part.
 * @property {number} to          The step after its last moment.
 * @property {Moment[]} moments   What the player plays, in order.
 * @property {PartNote[]} notes   Every note from `from` up to `to`, ghost notes too, for a preview.
 */

const DEFAULT_TEMPO = 120;
const DEFAULT_COLOR = '#cccccc';

const isWhole = (value) => Number.isInteger(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const quoted = (value) => (value === undefined || value === null ? 'nothing' : '"' + String(value) + '"');

/**
 * Reads a song file's contents. Never changes `raw`.
 * @param {any} raw
 * @returns {{ song: Song, problems: string[] }}
 */
export function loadSong(raw) {
  /** @type {string[]} */
  const problems = [];
  const say = (text) => problems.push(text);

  if (!isObject(raw)) {
    say('The song file holds no song.');
    raw = {};
  }

  const id = isText(raw.id) ? raw.id.trim() : 'song';
  if (!isText(raw.id)) say('The song has no "id" (a short name with no spaces), so "' + id + '" is used.');
  const title = isText(raw.title) ? raw.title : id;
  if (!isText(raw.title)) say('The song has no title, so it is called "' + title + '".');

  let tempo = raw.tempo;
  if (typeof tempo !== 'number' || !Number.isFinite(tempo)) {
    if (tempo !== undefined) say('The tempo ' + quoted(tempo) + ' is not a number, so ' + DEFAULT_TEMPO + ' beats a minute is used.');
    else say('The song has no tempo, so ' + DEFAULT_TEMPO + ' beats a minute is used.');
    tempo = DEFAULT_TEMPO;
  } else if (tempo < 40 || tempo > 240) {
    const fixed = Math.min(240, Math.max(40, tempo));
    say('The tempo ' + tempo + ' is outside 40 to 240 beats a minute, so ' + fixed + ' is used.');
    tempo = fixed;
  }

  const beatsPerBar = wholeSetting(raw.beatsPerBar, 4, 1, 16, 'beats in a bar', say);
  const stepsPerBeat = wholeSetting(raw.stepsPerBeat, 4, 1, 16, 'steps in a beat', say);
  const barSteps = beatsPerBar * stepsPerBeat;

  const sections = readSections(raw.sections, say);
  const groups = readGroups(raw.groups, say);
  const parts = readParts(raw.parts, sections, groups, barSteps, say);

  /** @type {Song} */
  const song = { id, title, tempo, beatsPerBar, stepsPerBeat, sections, groups, parts };
  return { song, problems };
}

function wholeSetting(value, fallback, low, high, what, say) {
  if (value === undefined) return fallback;
  if (!isWhole(value) || value < low || value > high) {
    say('The number of ' + what + ' must be a whole number from ' + low + ' to ' + high +
      ', not ' + quoted(value) + ', so ' + fallback + ' is used.');
    return fallback;
  }
  return value;
}

/** @returns {Section[]} */
function readSections(list, say) {
  /** @type {Section[]} */
  const sections = [];
  if (!Array.isArray(list) || !list.length) {
    say('The song has no sections, so there is nothing to play.');
    return sections;
  }
  list.forEach((raw, index) => {
    if (!isObject(raw) || !isText(raw.id)) {
      say('Section number ' + (index + 1) + ' has no "id", so it is left out.');
      return;
    }
    const label = isText(raw.label) ? raw.label : raw.id;
    if (sections.some((section) => section.id === raw.id)) {
      say('Two sections are both called ' + quoted(raw.id) + ', so the second one is left out.');
      return;
    }
    let bars = raw.bars;
    if (bars === undefined) {
      say('The section ' + quoted(label) + ' has no length ("bars"), so 1 bar is used.');
      bars = 1;
    } else if (!isWhole(bars) || bars < 1) {
      say('The section ' + quoted(label) + ' needs a length of 1 bar or more, not ' + quoted(bars) + ', so 1 bar is used.');
      bars = 1;
    }
    sections.push({ id: raw.id, label, bars });
  });
  return sections;
}

/** @returns {Group[]} */
function readGroups(list, say) {
  /** @type {Group[]} */
  const groups = [];
  if (!Array.isArray(list) || !list.length) {
    say('The song has no groups of dancers, so nobody can dance.');
    return groups;
  }
  list.forEach((raw, index) => {
    if (!isObject(raw) || !isText(raw.id)) {
      say('Group number ' + (index + 1) + ' has no "id", so it is left out.');
      return;
    }
    const label = isText(raw.label) ? raw.label : raw.id;
    if (groups.some((group) => group.id === raw.id)) {
      say('Two groups are both called ' + quoted(raw.id) + ', so the second one is left out.');
      return;
    }
    if (!isText(raw.instrument)) say('The group ' + quoted(label) + ' has no instrument, so it plays no sound.');
    if (!isText(raw.figure)) say('The group ' + quoted(label) + ' has no figure, so it is drawn plainly.');
    let color = raw.color;
    if (typeof color !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) {
      say('The colour of ' + quoted(label) + ' should look like "#e0457b", not ' + quoted(color) + ', so grey is used.');
      color = DEFAULT_COLOR;
    }
    let size = raw.size === undefined ? 4 : raw.size;
    if (!isWhole(size) || size < 1 || size > 16) {
      say('The group ' + quoted(label) + ' should have 1 to 16 dancers, not ' + quoted(raw.size) + ', so it has 4.');
      size = 4;
    }
    groups.push({
      id: raw.id,
      label,
      instrument: isText(raw.instrument) ? raw.instrument : '',
      figure: isText(raw.figure) ? raw.figure : '',
      color,
      size
    });
  });
  return groups;
}

/**
 * @param {any} raw
 * @param {Section[]} sections
 * @param {Group[]} groups
 * @param {number} barSteps
 * @param {(text: string) => void} say
 */
function readParts(raw, sections, groups, barSteps, say) {
  /** @type {Record<string, Record<string, Part>>} */
  const parts = {};
  groups.forEach((group) => { parts[group.id] = {}; });
  if (raw === undefined) {
    say('The song has no parts, so there is nothing to play.');
    return parts;
  }
  if (!isObject(raw)) {
    say('The parts of the song could not be read, so there is nothing to play.');
    return parts;
  }

  for (const groupId of Object.keys(raw)) {
    const group = groups.find((item) => item.id === groupId);
    if (!group) {
      say('There are parts for a group called ' + quoted(groupId) + ', but the song has no such group.');
      continue;
    }
    const byGroup = raw[groupId];
    if (!isObject(byGroup)) {
      say('The parts of ' + quoted(group.label) + ' could not be read.');
      continue;
    }
    /** @type {Record<string, string>} section id -> the section whose part it reuses */
    const names = {};
    for (const sectionId of Object.keys(byGroup)) {
      const section = sections.find((item) => item.id === sectionId);
      if (!section) {
        say(quoted(group.label) + ' have a part for a section called ' + quoted(sectionId) + ', but the song has no such section.');
        continue;
      }
      const value = byGroup[sectionId];
      if (typeof value === 'string') {
        names[sectionId] = value;
        continue;
      }
      const part = readPart(value, group, section, barSteps, say);
      if (part) parts[groupId][sectionId] = part;
    }
    resolveNames(names, parts[groupId], group, sections, say);
  }
  return parts;
}

// Replaces "play the part of section x again" with that part. Names may point
// to names; a circle of names is reported instead of followed for ever.
function resolveNames(names, own, group, sections, say) {
  const labelOf = (id) => {
    const section = sections.find((item) => item.id === id);
    return section ? section.label : id;
  };
  for (const sectionId of Object.keys(names)) {
    const where = quoted(group.label) + ' in ' + quoted(labelOf(sectionId));
    const visited = [sectionId];
    let target = names[sectionId];
    let found = null;
    while (true) {
      if (visited.includes(target)) {
        say('The parts of ' + quoted(group.label) + ' point to each other in a circle (' +
          visited.concat(target).map((id) => quoted(labelOf(id))).join(' to ') +
          '), so ' + where + ' has nothing to play.');
        break;
      }
      if (!sections.some((item) => item.id === target)) {
        say(where + ' should repeat the part of a section called ' + quoted(target) + ', but the song has no such section.');
        break;
      }
      if (own[target]) {
        found = own[target];
        break;
      }
      if (typeof names[target] === 'string') {
        visited.push(target);
        target = names[target];
        continue;
      }
      say(where + ' should repeat the part from ' + quoted(labelOf(target)) + ', but there is no part there to repeat.');
      break;
    }
    if (found) own[sectionId] = found;
  }
}

/**
 * @param {any} raw
 * @param {Group} group
 * @param {Section} section
 * @param {number} barSteps
 * @param {(text: string) => void} say
 * @returns {Part | null}
 */
function readPart(raw, group, section, barSteps, say) {
  const where = quoted(group.label) + ' in ' + quoted(section.label);
  if (!isObject(raw)) {
    say('The part of ' + where + ' could not be read, so it is left out.');
    return null;
  }
  let bars = raw.bars;
  if (bars === undefined) {
    bars = section.bars;
  } else if (!isWhole(bars) || bars < 1) {
    say('The part of ' + where + ' needs a length of 1 bar or more, not ' + quoted(bars) +
      ', so the length of the section (' + section.bars + ') is used.');
    bars = section.bars;
  }
  const steps = bars * barSteps;
  if (!Array.isArray(raw.notes)) {
    say('The part of ' + where + ' has no list of notes, so it is left out.');
    return null;
  }

  /** @type {PartNote[]} */
  const notes = [];
  raw.notes.forEach((note, index) => {
    const which = 'Note number ' + (index + 1) + ' of ' + where;
    if (!isObject(note)) {
      say(which + ' could not be read, so it is left out.');
      return;
    }
    if (!isWhole(note.at)) {
      say(which + ' has a place ("at") of ' + quoted(note.at) + ', which is not a whole number, so it is left out.');
      return;
    }
    if (note.at < 0 || note.at >= steps) {
      say(which + ' is at step ' + note.at + ', outside the part, which runs from step 0 to step ' +
        (steps - 1) + ', so it is left out.');
      return;
    }
    if (!isWhole(note.note) || note.note < 0 || note.note > 127) {
      say(which + ' has the key ' + quoted(note.note) + ', but a key must be a whole number from 0 to 127, so it is left out.');
      return;
    }
    /** @type {PartNote} */
    const clean = { at: note.at, note: note.note, len: 1, vel: 100 };
    if (note.len !== undefined) {
      if (typeof note.len === 'number' && Number.isFinite(note.len) && note.len > 0) clean.len = note.len;
      else say(which + ' has a length of ' + quoted(note.len) + ', which is not more than 0, so 1 step is used.');
    }
    if (note.vel !== undefined) {
      if (isWhole(note.vel) && note.vel >= 1 && note.vel <= 127) clean.vel = note.vel;
      else say(which + ' has a strength of ' + quoted(note.vel) + ', but it must be a whole number from 1 to 127, so 100 is used.');
    }
    if (note.ghost) clean.ghost = true;
    if (note.slide) clean.slide = true;
    notes.push(clean);
  });

  notes.sort((a, b) => a.at - b.at || a.note - b.note);
  if (!notes.some((note) => !note.ghost)) {
    say('The part of ' + where + ' has nothing for the player to play, so it is left out.');
    return null;
  }
  return { bars, notes };
}

// ---------- Questions about a loaded song ----------

/** @param {Song} song */
export function stepsPerBar(song) {
  return (song.beatsPerBar || 4) * (song.stepsPerBeat || 4);
}

/** Seconds in one grid step. @param {Song} song */
export function stepSeconds(song) {
  return 60 / song.tempo / (song.stepsPerBeat || 4);
}

/** Length of a part in grid steps. @param {Song} song @param {Part} part */
export function partSteps(song, part) {
  return part.bars * stepsPerBar(song);
}

/**
 * The part a group plays in a section, or null when it rests there.
 * @param {Song} song
 * @param {string} groupId
 * @param {string} sectionId
 * @returns {Part | null}
 */
export function partOf(song, groupId, sectionId) {
  const byGroup = song.parts && song.parts[groupId];
  const part = byGroup ? byGroup[sectionId] : null;
  return part && typeof part === 'object' ? part : null;
}

/**
 * What the player has to play, in order: keys that share a place come
 * together, low to high. Ghost notes are left out.
 * @param {{ notes: PartNote[] }} part
 * @returns {Moment[]}
 */
export function momentsOf(part) {
  /** @type {Map<number, Set<number>>} */
  const byStep = new Map();
  for (const note of part.notes) {
    if (note.ghost) continue;
    if (!byStep.has(note.at)) byStep.set(note.at, new Set());
    /** @type {Set<number>} */ (byStep.get(note.at)).add(note.note);
  }
  return [...byStep.keys()]
    .sort((a, b) => a - b)
    .map((at) => ({ at, notes: [.../** @type {Set<number>} */ (byStep.get(at))].sort((a, b) => a - b) }));
}

// How long the player's notes at one place sound, in steps.
function momentLength(part, at) {
  let length = 1;
  for (const note of part.notes) {
    if (note.at === at && !note.ghost) length = Math.max(length, note.len || 1);
  }
  return length;
}

/**
 * Splits a part into phrases wherever the player's notes leave a silence of
 * `gapSteps` steps or more (a held note counts as playing). One or two lead-in
 * notes alone at the very end of the part, just before the loop comes round,
 * join the first phrase, which they lead into; they get places below 0.
 * @param {Part} part
 * @param {number} [gapSteps]
 * @param {number} [barSteps]  Steps in a bar (stepsPerBar of the song). Default 16.
 * @returns {Phrase[]}
 */
export function phrasesOf(part, gapSteps = 4, barSteps = 16) {
  const moments = momentsOf(part);
  /** @type {Moment[][]} */
  const groups = [];
  let end = -Infinity;
  for (const moment of moments) {
    if (!groups.length || moment.at - end >= gapSteps) groups.push([]);
    groups[groups.length - 1].push(moment);
    end = Math.max(end, moment.at + momentLength(part, moment.at));
  }

  const total = part.bars * barSteps;
  let lead = /** @type {Moment[]} */ ([]);
  if (groups.length > 1) {
    const last = groups[groups.length - 1];
    const first = groups[0];
    if (last.length <= 2 && last[0].at >= total - gapSteps && first[0].at === 0) {
      lead = /** @type {Moment[]} */ (groups.pop()).map((moment) => ({ at: moment.at - total, notes: moment.notes }));
    }
  }

  return groups.map((group, index) => {
    const own = index === 0 ? lead.concat(group) : group;
    const from = own[0].at;
    const lastAt = own[own.length - 1].at;
    const to = lastAt + momentLength(part, lastAt < 0 ? lastAt + total : lastAt);
    /** @type {PartNote[]} */
    const notes = [];
    for (const note of part.notes) {
      if (note.at >= from && note.at < to) notes.push(note);
      else if (index === 0 && lead.length && note.at - total >= from && note.at - total < 0) {
        notes.push(Object.assign({}, note, { at: note.at - total }));
      }
    }
    notes.sort((a, b) => a.at - b.at || a.note - b.note);
    return { from, to, moments: own, notes };
  });
}
