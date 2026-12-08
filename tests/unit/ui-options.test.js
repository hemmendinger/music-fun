// @ts-check
// The options panel and the sound-tuning panel: they change the session's
// options and the sounds' numbers, and keep them in a (fake) storage.

import { test, assert } from '../harness.js';
import { makeRig } from './session-fakes.test.js';
import { createOptionsPanel } from '../../app/ui/options.js';
import { createTuningPanel, restoreTuning, saveTuning, settingsText, toSlider } from '../../app/ui/tuning.js';
import { loadSavedOptions, OPTION_INFO, PRESET_LABELS } from '../../app/core/config.js';
import { PATCHES, DEFAULT_PATCHES, settingsFor } from '../../app/sound/patches.js';
import { KEY_LABELS } from '../../app/ui/keys.js';

function fakeStorage() {
  /** @type {Map<string, string>} */
  const items = new Map();
  return {
    items,
    getItem: (key) => (items.has(key) ? /** @type {string} */ (items.get(key)) : null),
    setItem: (key, value) => { items.set(key, String(value)); },
    removeItem: (key) => { items.delete(key); }
  };
}

/** Puts every sound back to its starting numbers. */
function resetPatches() {
  for (const id of Object.keys(PATCHES)) Object.assign(/** @type {any} */ (PATCHES)[id], JSON.parse(JSON.stringify(/** @type {any} */ (DEFAULT_PATCHES)[id])));
}

/** @param {HTMLInputElement | HTMLSelectElement} input @param {string} type @param {any} value */
function change(input, type, value) {
  if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = value;
  else input.value = String(value);
  input.dispatchEvent(new Event(type, { bubbles: true }));
}

function optionsRig() {
  const rig = makeRig();
  const storage = fakeStorage();
  let stageOnly = false;
  const panel = createOptionsPanel({
    run: (fn) => fn(rig.session), snapshot: () => rig.session.snapshot(), storage: /** @type {any} */ (storage),
    setStageOnly: (on) => { stageOnly = on; }, keys: KEY_LABELS
  });
  const update = () => panel.update(rig.snap());
  update();
  return { rig, storage, panel, update, stageOnly: () => stageOnly };
}

test('options: one control for every option, and the ready-made sets', () => {
  const { panel } = optionsRig();
  assert.deepEqual([...panel.controls.keys()], Object.keys(OPTION_INFO));
  assert.deepEqual([...panel.presetButtons.keys()], Object.keys(PRESET_LABELS));
  assert.equal(/** @type {HTMLButtonElement} */ (panel.presetButtons.get('show')).textContent, 'Live show');
  assert.equal(panel.element.tagName, 'DETAILS');
  assert.equal(/** @type {HTMLDetailsElement} */ (panel.element).open, false, 'folded away');
  const choice = /** @type {HTMLSelectElement} */ (panel.controls.get('loopRule')?.input);
  assert.equal(choice.options.length, 3);
  assert.equal(choice.value, 'finishToggles');
  const drums = panel.element.querySelector('[data-option="qwertyDrums"] .drum-letters');
  assert.equal(drums?.textContent, 'Letters for the drums: A kick, S snare, D clap, F low tom, J closed hi-hat, K open hi-hat, L high tom.');
});

test('options: changing one changes the session and is saved', () => {
  const { rig, storage, panel, update } = optionsRig();
  change(/** @type {any} */ (panel.controls.get('loopRule')?.input), 'change', 'manual');
  assert.equal(rig.snap().options.loopRule, 'manual');
  assert.equal(loadSavedOptions(/** @type {any} */ (storage)).loopRule, 'manual');

  change(/** @type {any} */ (panel.controls.get('hints')?.input), 'change', false);
  assert.equal(rig.snap().options.hints, false);
  change(/** @type {any} */ (panel.controls.get('mergeMs')?.input), 'input', 45);
  assert.equal(rig.snap().options.mergeMs, 45);
  update();
  assert.equal(panel.controls.get('mergeMs')?.output?.textContent, '45 thousandths of a second');
  assert.deepEqual(loadSavedOptions(/** @type {any} */ (storage)), Object.assign({}, loadSavedOptions(/** @type {any} */ (storage)), { loopRule: 'manual', hints: false, mergeMs: 45 }));

  /** @type {HTMLButtonElement} */ (panel.presetButtons.get('show')).click();
  update();
  assert.equal(rig.snap().preset, 'show');
  assert.equal(/** @type {HTMLButtonElement} */ (panel.presetButtons.get('show')).getAttribute('aria-pressed'), 'true');
  assert.equal(/** @type {HTMLInputElement} */ (panel.controls.get('hints')?.input).checked, false);
  assert.equal(/** @type {HTMLSelectElement} */ (panel.controls.get('camera')?.input).value, 'follow', 'the controls follow the set');
  assert.equal(loadSavedOptions(/** @type {any} */ (storage)).camera, 'follow');
});

test('options: the finale and Stage only', () => {
  const { rig, panel, update, stageOnly } = optionsRig();
  change(panel.finale, 'change', true);
  assert.equal(rig.snap().finale, true);
  rig.session.setFinale(false);
  update();
  assert.equal(panel.finale.checked, false);
  panel.stageOnly.click();
  assert.equal(stageOnly(), true);
});

test('tuning: sliders for the chosen sound change its numbers in place, and are kept', () => {
  resetPatches();
  const storage = fakeStorage();
  try {
    const panel = createTuningPanel({ storage: /** @type {any} */ (storage), clipboard: null });
    panel.showSound('bass');
    assert.deepEqual([...panel.controls().keys()], settingsFor('bass').map((s) => s.key));
    const cutoff = /** @type {HTMLInputElement} */ (panel.controls().get('cutoff')?.input);
    assert.near(Number(cutoff.value), Math.log(450), 0.001, 'a log slider starts at the sound\'s number');
    change(cutoff, 'input', Math.log(900));
    assert.equal(PATCHES.bass.cutoff, 900);
    assert.equal(panel.controls().get('cutoff')?.output.textContent, '900 Hz');
    const release = /** @type {HTMLInputElement} */ (panel.controls().get('ampRelease')?.input);
    change(release, 'input', 120);
    assert.equal(PATCHES.bass.ampRelease, 0.12, 'milliseconds on the slider, seconds in the sound');
    const wave = /** @type {HTMLSelectElement} */ (panel.controls().get('wave')?.input);
    change(wave, 'change', 'square');
    assert.equal(PATCHES.bass.wave, 'square');

    // Kept, and put back on the next visit.
    resetPatches();
    assert.equal(PATCHES.bass.cutoff, 450);
    assert.equal(restoreTuning(/** @type {any} */ (storage)) > 0, true);
    assert.equal(PATCHES.bass.cutoff, 900);
    assert.equal(PATCHES.bass.wave, 'square');

    panel.showSound('drums');
    assert.ok(panel.controls().has('kickTune'));
    panel.showSound('bass');
    panel.reset.click();
    assert.equal(PATCHES.bass.cutoff, 450, 'Reset this sound');
    assert.equal(Number(/** @type {HTMLInputElement} */ (panel.controls().get('cutoff')?.input).value).toFixed(4), toSlider(settingsFor('bass')[3], 450).toFixed(4));
    assert.equal(panel.note.textContent, 'This sound is back to its starting settings.');
  } finally {
    resetPatches();
  }
});

test('tuning: bad saved numbers are left out, and Copy settings covers every sound', async () => {
  resetPatches();
  const storage = fakeStorage();
  try {
    storage.setItem('music-fun.sounds', JSON.stringify({ bass: { cutoff: 99999, resonance: 'loud', volume: 1.2 }, nothing: { x: 1 } }));
    assert.equal(restoreTuning(/** @type {any} */ (storage)), 1);
    assert.equal(PATCHES.bass.cutoff, 450);
    assert.equal(PATCHES.bass.volume, 1.2);
    storage.setItem('music-fun.sounds', '{broken');
    assert.equal(restoreTuning(/** @type {any} */ (storage)), 0);
    assert.equal(saveTuning(null), false);

    const text = settingsText();
    assert.ok(text.startsWith('music-fun sound settings\n'));
    assert.deepEqual(Object.keys(JSON.parse(text.slice(text.indexOf('\n') + 1))), ['bass', 'lead', 'guitar', 'voice', 'drums']);

    let copied = '';
    const panel = createTuningPanel({ storage: null, clipboard: { writeText: (value) => { copied = value; return Promise.resolve(); } } });
    panel.showSound('lead');
    panel.copy.click();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(copied, settingsText());
    assert.equal(panel.note.textContent, 'Settings copied. Paste them into your message.');

    const byHand = createTuningPanel({ storage: null, clipboard: null });
    byHand.showSound('lead');
    byHand.copy.click();
    assert.equal(byHand.text.hidden, false, 'without a clipboard the text is shown to copy by hand');
    assert.equal(byHand.text.value, settingsText());
  } finally {
    resetPatches();
  }
});
