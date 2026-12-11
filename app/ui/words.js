// @ts-check
// Every sentence the page says that depends on what is happening: the prompt
// line under the stage, and the status line at the top. Plain functions of
// the session's snapshot, so each one can be tested on its own.

import { noteName } from '../core/notes.js';

/** @typedef {import('../session/snapshot.js').Snapshot} Snapshot */

/**
 * @typedef {object} Prompt
 * @property {string} text
 * @property {'start' | 'play' | 'listen' | 'repeat' | 'free' | 'wrong' | 'none'} tone
 */

/**
 * @typedef {object} PromptInfo
 * @property {boolean} started       Start has been clicked and the sound is on.
 * @property {Record<string, string>} keys  The computer key shown for each button: repeat, preview, ...
 * @property {boolean} [characters]  False on a stage that does not show the groups' dancers (the kittens).
 */

/** "A3", "A3 and E4", "A3, C4 and E4". @param {number[]} notes */
export function keyList(notes) {
  const names = notes.map(noteName);
  if (names.length <= 1) return names.join('');
  return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
}

/** "in the Chorus", but "in Part B" and "in A". @param {string} label */
export function inSection(label) {
  const text = String(label || 'this section');
  return /^[A-Za-z]{3,}$/.test(text) && !/^(part|section|this)$/i.test(text) ? 'in the ' + text : 'in ' + text;
}

/**
 * What to press next, as part of a sentence.
 * @param {NonNullable<Snapshot['selected']>} sel
 * @param {boolean} hints
 */
function keyPart(sel, hints) {
  const moment = sel.moments[sel.next];
  if (!moment) return '';
  if (!hints) return 'Play box ' + (sel.next + 1) + ' of ' + sel.moments.length + '.';
  const wanted = sel.wanted.length ? sel.wanted : moment.notes;
  if (wanted.length > 1) return 'Press the lit keys together: ' + keyList(wanted) + '.';
  if (moment.notes.length > 1) return 'Now also press the lit key: ' + keyList(wanted) + '.';
  return 'Press the lit key: ' + keyList(wanted) + '.';
}

/** @param {NonNullable<Snapshot['selected']>} sel */
function wrongPart(sel) {
  return sel.verdict && sel.verdict.type === 'wrong' ? 'Not ' + noteName(sel.verdict.note) + '. ' : '';
}

/**
 * The one line that says what to do next.
 * @param {Snapshot} snap
 * @param {PromptInfo} info
 * @returns {Prompt}
 */
export function promptFor(snap, info) {
  const keys = info.keys || {};
  if (!info.started) {
    return { tone: 'start', text: 'Click Start, at the top right' + (keys.start ? ', or press ' + keys.start + ',' : '') + ' to turn on the sound.' };
  }
  if (!snap.songId) return { tone: 'none', text: 'There is no song to play.' };
  const sel = snap.selected;
  const group = sel ? snap.groups.find((g) => g.id === sel.id) : null;
  if (!sel || !group) return { tone: 'none', text: 'Choose a group with its number key.' };
  const hints = snap.options.hints !== false;
  const section = snap.sections.find((item) => item.current);
  const lesson = snap.lesson && snap.lesson.groupId === sel.id ? snap.lesson : null;
  const previewing = snap.preview.playing && snap.preview.groupId === sel.id;
  const repeatKey = keys.repeat ? ' (' + keys.repeat + ')' : '';

  if (snap.freePlay) {
    if (previewing) return { tone: 'listen', text: 'Listen. This is the part as it is written.' };
    if (group.repeating) {
      return { tone: 'repeat', text: 'This part repeats by itself. Play anything you like over it. Press Repeat' + repeatKey + ' to stop it.' };
    }
    return { tone: 'free', text: 'Free play. Press any keys you like: none is wrong.' };
  }

  if (group.resting) {
    return {
      tone: 'free',
      text: 'This group has nothing to play ' + inSection(section ? section.label : '') +
        (info.characters === false ? '. Any key lights its kitten.' : '. Any key moves the dancers.')
    };
  }

  if (lesson) {
    const piece = lesson.kind === 'whole' ? 'the whole part' : 'phrase ' + lesson.phrase + ' of ' + lesson.count;
    if (lesson.stage === 'listen' || sel.listening) return { tone: 'listen', text: 'Listen to ' + piece + '. Your turn comes next.' };
    if (previewing) return { tone: 'listen', text: 'Listen to ' + piece + ' once more.' };
    const wrong = wrongPart(sel);
    return { tone: wrong ? 'wrong' : 'play', text: wrong + 'Your turn: play ' + piece + '. ' + keyPart(sel, hints) };
  }

  if (previewing) return { tone: 'listen', text: 'Listen. This is the part you will play.' };
  if (!sel.moments.length) return { tone: 'none', text: 'This part has no keys for you to play.' };

  const atTop = group.progress.index === 0 && sel.wanted.length === sel.moments[0].notes.length;
  const wrong = wrongPart(sel);
  const rule = snap.options.loopRule;

  if (group.repeating) {
    if (rule === 'finishToggles') {
      if (!atTop) return { tone: wrong ? 'wrong' : 'repeat', text: wrong + 'Keep going to stop the repeat. ' + keyPart(sel, hints) };
      if (group.progress.rounds > 0) {
        return { tone: 'repeat', text: 'That was the whole part. It now repeats by itself. Play it through again to stop it.' };
      }
      return { tone: 'repeat', text: 'The part repeats by itself. Play it through to stop it, or press Repeat' + repeatKey + '.' };
    }
    if (rule === 'finishStarts' && group.progress.rounds > 0 && atTop) {
      return { tone: 'repeat', text: 'That was the whole part. It now repeats by itself. Press Repeat' + repeatKey + ' to stop it.' };
    }
    return { tone: 'repeat', text: 'The part repeats by itself. Press Repeat' + repeatKey + ' to stop it, or choose another group.' };
  }

  if (atTop && group.progress.rounds > 0 && !wrong) {
    if (rule === 'manual') {
      return { tone: 'play', text: 'That was the whole part. Press Repeat' + repeatKey + ' to make it repeat by itself, or play it again.' };
    }
    return { tone: 'play', text: 'The repeat has stopped. Play the part through to start it again. ' + keyPart(sel, hints) };
  }
  return { tone: wrong ? 'wrong' : 'play', text: wrong + keyPart(sel, hints) };
}

// ---------- The status line ----------

/** @typedef {{ kind: 'info' | 'good' | 'warn' | 'bad', lines: string[] }} Status */

export const DENIED_HELP = [
  'Chrome is blocking MIDI for this page.',
  'Click the icon at the left of the address bar, open Site settings, set MIDI devices to Allow, then reload this page.',
  'If this page is showing inside a preview pane, open it in a normal Chrome tab instead.'
];

/** @returns {Status} */
export function beforeStart() {
  return { kind: 'info', lines: ['Click Start to turn on the sound and listen for your keyboard.'] };
}

/** @returns {Status} */
export function blockedBeforeStart() {
  return { kind: 'bad', lines: DENIED_HELP.concat('You can still click Start and hear the parts.') };
}

/** @returns {Status} */
export function waitingForMidi() {
  return { kind: 'info', lines: ['Sound is on. Waiting for Chrome’s answer about MIDI devices…'] };
}

/** @returns {Status} */
export function noWebMidi() {
  return { kind: 'bad', lines: ['This browser has no Web MIDI.', 'Open this page in Chrome or Edge. Preview still works here.'] };
}

/** @returns {Status} */
export function asleep() {
  return { kind: 'warn', lines: ['The sound went to sleep.', 'Click Start to wake it up.'] };
}

/**
 * Why asking for MIDI failed, in plain words.
 * @param {any} err
 * @returns {Status & { device: string }}
 */
export function midiFailure(err) {
  const name = err && err.name ? String(err.name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return { kind: 'bad', device: 'blocked by Chrome', lines: DENIED_HELP.concat('Sound is on, so Preview still works.') };
  }
  if (name === 'NotSupportedError') {
    return { kind: 'bad', device: 'not available on this computer', lines: ['This computer reports that MIDI is not available to the browser.'] };
  }
  const detail = err && err.message ? String(err.message) : 'no details given';
  return { kind: 'bad', device: 'could not be reached', lines: ['Could not get MIDI access.', (name || 'Error') + ': ' + detail] };
}

/**
 * What the connected devices mean for the player.
 * @param {{ name: string, connected: boolean, error?: string }[]} devices
 * @param {string} stopKey  The key that stops everything, for example "Esc".
 * @returns {Status}
 */
export function deviceStatus(devices, stopKey) {
  const connected = devices.filter((device) => device.connected);
  const failed = connected.filter((device) => device.error);
  if (!connected.length) {
    return { kind: 'warn', lines: ['Sound is on, but no MIDI device is connected.', 'Plug in the keyboard. It will appear here by itself.'] };
  }
  if (failed.length) {
    return {
      kind: 'bad',
      lines: [failed[0].name + ' is listed but could not be opened.',
        'Another program may be holding it. Close other music software, then unplug the keyboard and plug it back in.']
    };
  }
  return { kind: 'good', lines: ['Ready. Play ' + connected.map((device) => device.name).join(', ') + '.', 'Press ' + stopKey + ' to stop all sound.'] };
}
