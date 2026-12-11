// @ts-check
// The computer keyboard: number keys choose a group, and the same number
// pressed twice quickly plays or stops that group, as its play button does. Esc stops
// everything, and a few keys that are not letters work the buttons. With the
// "Drums on the computer keys" option on, seven letters play the drum group.
// Space presses Start, and only until the sound is on: after that the page
// leaves Space alone.
//
// Keys are matched by where they sit (event.code), so they stay in the same
// place whatever the keyboard's language.

import { DRUM_LETTERS } from './options.js';

/** @typedef {import('../session.js').Session} Session */

/** What each button's key is called on screen. */
export const KEY_LABELS = {
  start: 'Space',
  stop: 'Esc',
  preview: ',',
  repeat: '.',
  startOver: 'Backspace',
  previousSection: '[',
  nextSection: ']',
  previousGroup: '←',
  nextGroup: '→',
  stageOnly: '`'
};

/** event.code -> what it does. */
const ACTIONS = {
  Comma: 'preview',
  Period: 'repeat',
  Backspace: 'startOver',
  BracketLeft: 'previousSection',
  BracketRight: 'nextSection',
  ArrowLeft: 'previousGroup',
  ArrowRight: 'nextGroup',
  Backquote: 'stageOnly'
};

/** Actions that need the sound to be on. */
const NEEDS_SOUND = new Set(['preview', 'repeat']);

export const DRUM_INPUT = 'computer';

/** The same number key again within this long is a double press. */
export const DOUBLE_PRESS_MS = 300;
/** A slower second press is still measured, up to this long, so Details can show how fast the player is. */
const GAP_SHOWN_MS = 1500;

/**
 * @typedef {object} KeyEventLike
 * @property {string} code
 * @property {string} [key]
 * @property {boolean} [repeat]
 * @property {boolean} [ctrlKey]
 * @property {boolean} [altKey]
 * @property {boolean} [metaKey]
 * @property {number} [timeStamp]
 * @property {any} [target]
 * @property {() => void} [preventDefault]
 */

/** True when typing goes into this element, so the keys must be left alone. @param {any} target */
export function isTyping(target) {
  if (!target || typeof target !== 'object') return false;
  if (target.isContentEditable) return true;
  const tag = String(target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
}

/** The group number of a key, 1 to 9, or 0. @param {string} code */
function digitOf(code) {
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(code || '');
  return match ? Number(match[1]) : 0;
}

/**
 * @param {{
 *   run: (fn: (session: Session) => void) => void,
 *   started: () => boolean,
 *   drumsOn: () => boolean,
 *   drumGroup: () => string | null,
 *   toggleStageOnly: () => void,
 *   start?: () => boolean,
 *   stop?: () => void,
 *   pressGap?: (ms: number) => void
 * }} host
 *   drumsOn: the "Drums on the computer keys" option. drumGroup: the group the drum letters play.
 *   start: presses Start if it can be pressed, and says whether it did. Space calls it until the sound is on.
 *   stop: what Esc does; left out, Esc stops the session's sound.
 *   pressGap: told how far apart two presses of the same number were, whether or not they made a double press.
 */
export function createComputerKeys(host) {
  /** @type {Map<string, number>} drum letters down: code -> note */
  const drumsDown = new Map();
  /** @type {{ digit: number, at: number, before: string | null }} */
  const NO_DIGIT = { digit: 0, at: 0, before: null };
  /** The number key last pressed, when, and the group chosen before it, while a second press would still make a pair. */
  let lastDigit = NO_DIGIT;
  /** True while the press of Space that pressed Start is still down, so the rest of that press does nothing else. */
  let spaceDown = false;

  /**
   * A number key: the first press chooses the group at once. The same number
   * again, quickly, does what the group's play button does: it starts the
   * part repeating, or stops it. A third press starts a new pair.
   *
   * A double press that stops a group puts the keyboard back on the group
   * chosen before it, so a player can silence another group and stay where
   * they are. One that starts a group leaves that group chosen.
   * @param {number} digit @param {number} at
   */
  function pressDigit(digit, at) {
    const gap = lastDigit.digit === digit ? at - lastDigit.at : -1;
    const second = gap >= 0 && gap <= DOUBLE_PRESS_MS;
    const before = lastDigit.before;
    const first = { digit, at, before: /** @type {string | null} */ (null) };
    lastDigit = second ? NO_DIGIT : first;
    if (gap >= 0 && gap <= GAP_SHOWN_MS && host.pressGap) host.pressGap(gap);
    host.run((s) => {
      const snap = s.snapshot();
      const group = snap.groups[digit - 1];
      if (!group) return;
      if (!second) {
        first.before = snap.selected ? snap.selected.id : null;
        s.selectGroup(group.id);
        return;
      }
      if (!host.started()) return;
      s.loopButton(group.id);
      if (group.repeating && before && before !== group.id) s.selectGroup(before);
    });
  }

  /** @param {Session} s @param {number} by */
  function moveSection(s, by) {
    const sections = s.snapshot().sections;
    if (!sections.length) return;
    let index = sections.findIndex((item) => item.waiting);
    if (index < 0) index = sections.findIndex((item) => item.current);
    s.selectSection(sections[(Math.max(0, index) + by + sections.length) % sections.length].id);
  }

  /** @param {string} action */
  function act(action) {
    if (action === 'stageOnly') {
      host.toggleStageOnly();
      return;
    }
    host.run((s) => {
      if (action === 'preview') {
        if (s.snapshot().preview.playing) s.stopPreview();
        else s.preview();
      } else if (action === 'repeat') s.loopButton();
      else if (action === 'startOver') s.startOver();
      else if (action === 'previousSection') moveSection(s, -1);
      else if (action === 'nextSection') moveSection(s, 1);
      else if (action === 'previousGroup') s.previousGroup();
      else if (action === 'nextGroup') s.nextGroup();
    });
  }

  /**
   * A key went down. Returns true when the page used it.
   * @param {KeyEventLike} event
   */
  function keyDown(event) {
    if (!event || typeof event.code !== 'string') return false;
    const done = () => {
      if (event.preventDefault) event.preventDefault();
      return true;
    };
    // Esc is the way out of anything, so it works everywhere.
    if (event.code === 'Escape') {
      if (event.repeat) return done();
      if (host.stop) host.stop();
      else host.run((s) => s.panic());
      return done();
    }
    if (event.ctrlKey || event.altKey || event.metaKey || isTyping(event.target)) return false;

    // Space presses Start until the sound is on. After that it is the browser's again.
    if (event.code === 'Space') {
      if (spaceDown) return done();
      if (event.repeat || host.started() || !host.start || !host.start()) return false;
      spaceDown = true;
      return done();
    }

    const drum = DRUM_LETTERS.find((item) => item.code === event.code);
    if (drum) {
      if (event.repeat) return drumsDown.has(drum.code) ? done() : false;
      // Read from what the page last showed, so the sound starts before any other work.
      const groupId = host.started() && host.drumsOn() ? host.drumGroup() : null;
      if (!groupId) return false;
      drumsDown.set(drum.code, drum.note);
      host.run((s) => s.noteDown({ key: DRUM_INPUT + '|1|' + drum.note, note: drum.note, velocity: 100, timeMs: event.timeStamp, groupId }));
      return done();
    }

    const digit = digitOf(event.code);
    const action = /** @type {Record<string, string>} */ (ACTIONS)[event.code];
    if (!digit && !action) return false;
    if (event.repeat) return done();
    if (digit) {
      pressDigit(digit, typeof event.timeStamp === 'number' ? event.timeStamp : performance.now());
      return done();
    }
    lastDigit = NO_DIGIT; // another key in between: the next number starts afresh
    if (NEEDS_SOUND.has(action) && !host.started()) return done();
    act(action);
    return done();
  }

  /** @param {KeyEventLike} event */
  function keyUp(event) {
    if (event && event.code === 'Space' && spaceDown) {
      // The end of the press that pressed Start: kept from the button that has the keyboard.
      spaceDown = false;
      if (event.preventDefault) event.preventDefault();
      return true;
    }
    if (!event || !drumsDown.has(event.code)) return false;
    const note = /** @type {number} */ (drumsDown.get(event.code));
    drumsDown.delete(event.code);
    host.run((s) => s.noteUp({ key: DRUM_INPUT + '|1|' + note }));
    return true;
  }

  /** The window lost the keyboard: any drum letter still down is let go. */
  function letGo() {
    spaceDown = false;
    if (!drumsDown.size) return;
    drumsDown.clear();
    host.run((s) => s.inputGone(DRUM_INPUT));
  }

  return { keyDown, keyUp, letGo };
}
