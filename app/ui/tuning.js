// @ts-check
// "Tune this sound": sliders for the chosen group's sound, made from
// settingsFor(id). They change the numbers in PATCHES in place, as the palette
// page does, so a change applies from the next note. Tuned numbers are kept
// between visits.

import { h, setText, foldPanel } from './dom.js';
import { PATCHES, DEFAULT_PATCHES, settingsFor } from '../sound/patches.js';

/** @typedef {import('../sound/patches.js').Setting} Setting */

const STORAGE_KEY = 'music-fun.sounds';

/** @param {Setting} setting @param {number} value */
export function toSlider(setting, value) {
  return setting.log ? Math.log(value) : value * (setting.scale || 1);
}

/** @param {Setting} setting @param {number} raw */
export function fromSlider(setting, raw) {
  const value = setting.log ? Math.exp(raw) : raw / (setting.scale || 1);
  const digits = setting.digits === undefined ? 5 : setting.digits;
  return Number(value.toFixed(digits));
}

/** True when a value is one the setting's control could give. @param {Setting} setting @param {any} value */
function allowed(setting, value) {
  if (setting.options) return setting.options.some(([option]) => option === value);
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  const shown = value * (setting.log ? 1 : setting.scale || 1);
  return shown >= /** @type {number} */ (setting.min) - 1e-9 && shown <= /** @type {number} */ (setting.max) + 1e-9;
}

/** The tunable numbers of every sound. */
function tunedNumbers() {
  /** @type {Record<string, Record<string, any>>} */
  const out = {};
  for (const id of Object.keys(PATCHES)) {
    out[id] = {};
    for (const setting of settingsFor(id)) out[id][setting.key] = /** @type {any} */ (PATCHES)[id][setting.key];
  }
  return out;
}

/** Keeps the tuned numbers. Returns false when the storage refused. @param {Storage | null} storage */
export function saveTuning(storage) {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(tunedNumbers()));
    return true;
  } catch (err) {
    return false;
  }
}

/**
 * Puts back numbers tuned on an earlier visit. Anything unknown or out of
 * range is left at its starting value. Returns how many numbers were put back.
 * @param {Storage | null} storage
 */
export function restoreTuning(storage) {
  let saved;
  try {
    const text = storage ? storage.getItem(STORAGE_KEY) : null;
    saved = text ? JSON.parse(text) : null;
  } catch (err) {
    return 0;
  }
  if (!saved || typeof saved !== 'object') return 0;
  let count = 0;
  for (const id of Object.keys(PATCHES)) {
    const values = saved[id];
    if (!values || typeof values !== 'object') continue;
    for (const setting of settingsFor(id)) {
      if (!Object.prototype.hasOwnProperty.call(values, setting.key) || !allowed(setting, values[setting.key])) continue;
      /** @type {any} */ (PATCHES)[id][setting.key] = values[setting.key];
      count++;
    }
  }
  return count;
}

/** The text that Copy settings puts on the clipboard: every sound. */
export function settingsText() {
  return 'music-fun sound settings\n' + JSON.stringify(PATCHES, null, 2);
}

/**
 * @param {{ storage: Storage | null, clipboard?: { writeText(text: string): Promise<void> } | null }} host
 */
export function createTuningPanel(host) {
  const { details, body } = foldPanel('Tune this sound', 'tuning');
  details.classList.add('panel');
  const title = h('p', { className: 'tuning-title' });
  const list = h('div', { className: 'settings-list' });
  const note = h('p', { className: 'note', attrs: { role: 'status' }, text: 'Changes apply from the next note you play.' });
  const text = h('textarea', { className: 'settings-text', readOnly: true, hidden: true, attrs: { 'aria-label': 'Settings to copy' } });
  const copy = h('button', { type: 'button', text: 'Copy settings', on: { click: copySettings } });
  const reset = h('button', { type: 'button', text: 'Reset this sound', on: { click: resetSound } });
  body.append(title, list, h('div', { className: 'actions' }, [copy, reset]), note, text);

  let soundId = '';
  /** @type {Map<string, { setting: Setting, input: HTMLInputElement | HTMLSelectElement, output: HTMLElement }>} */
  let controls = new Map();

  /** @param {Setting} setting @param {HTMLElement} output @param {any} value */
  function show(setting, output, value) {
    setText(output, setting.show && typeof value === 'number' ? setting.show(value) : '');
  }

  function refresh() {
    const patch = /** @type {any} */ (PATCHES)[soundId];
    if (!patch) return;
    for (const { setting, input, output } of controls.values()) {
      const value = patch[setting.key];
      input.value = setting.options ? String(value) : String(toSlider(setting, value));
      show(setting, output, value);
    }
  }

  /** @param {Setting} setting @param {string} raw */
  function change(setting, raw) {
    const patch = /** @type {any} */ (PATCHES)[soundId];
    if (!patch) return;
    patch[setting.key] = setting.options ? raw : fromSlider(setting, Number(raw));
    const control = controls.get(setting.key);
    if (control) show(setting, control.output, patch[setting.key]);
    saveTuning(host.storage);
  }

  function build() {
    controls = new Map();
    const patch = /** @type {any} */ (PATCHES)[soundId];
    setText(title, patch ? patch.label + (patch.hint ? ': ' + patch.hint : '') : 'This group has no sound to tune.');
    list.replaceChildren(...settingsFor(soundId).map((setting) => {
      const id = 'tune-' + setting.key;
      /** @type {HTMLInputElement | HTMLSelectElement} */
      let input;
      if (setting.options) {
        const select = h('select', { id }, setting.options.map(([value, label]) => h('option', { value, text: label })));
        select.addEventListener('change', () => change(setting, select.value));
        input = select;
      } else {
        const range = h('input', {
          id, type: 'range',
          min: String(setting.log ? Math.log(/** @type {number} */ (setting.min)) : setting.min),
          max: String(setting.log ? Math.log(/** @type {number} */ (setting.max)) : setting.max),
          step: String(setting.step)
        });
        range.addEventListener('input', () => change(setting, range.value));
        input = range;
      }
      const output = h('output', { htmlFor: id });
      controls.set(setting.key, { setting, input, output });
      return h('div', { className: 'setting', dataset: { setting: setting.key } }, [h('label', { htmlFor: id, text: setting.label }), input, output]);
    }));
    refresh();
  }

  function copySettings() {
    const value = settingsText();
    const byHand = () => {
      text.value = value;
      text.hidden = false;
      text.select();
      setText(note, 'Could not copy automatically. The settings are shown below: select them and copy them by hand.');
    };
    const clipboard = host.clipboard;
    if (!clipboard || !clipboard.writeText) {
      byHand();
      return;
    }
    clipboard.writeText(value).then(() => {
      text.hidden = true;
      setText(note, 'Settings copied. Paste them into your message.');
    }, byHand);
  }

  function resetSound() {
    const start = /** @type {any} */ (DEFAULT_PATCHES)[soundId];
    if (!start) return;
    Object.assign(/** @type {any} */ (PATCHES)[soundId], JSON.parse(JSON.stringify(start)));
    refresh();
    saveTuning(host.storage);
    setText(note, 'This sound is back to its starting settings.');
  }

  /** Shows the sliders of this sound; rebuilt only when the sound changes. @param {string} id */
  function showSound(id) {
    if (id === soundId) return;
    soundId = id;
    build();
  }

  return { element: details, showSound, controls: () => controls, copy, reset, text, note };
}
