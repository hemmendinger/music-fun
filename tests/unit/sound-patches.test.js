// @ts-check
// Checks the sound settings: their shape, the Reset copy and the tuning lists.

import { test, assert } from '../harness.js';
import { PATCHES, DEFAULT_PATCHES, settingsFor } from '../../app/sound/patches.js';

test('every sound has a label, a kind, a hint and a test key', () => {
  assert.deepEqual(Object.keys(PATCHES), ['bass', 'lead', 'guitar', 'voice', 'drums']);
  Object.entries(PATCHES).forEach(([id, patch]) => {
    assert.ok(typeof patch.label === 'string' && patch.label, id + ' label');
    assert.ok(['synth', 'voice', 'drums'].includes(patch.kind), id + ' kind');
    assert.ok(typeof patch.hint === 'string' && patch.hint.endsWith('.'), id + ' hint is one sentence');
    assert.ok(Number.isInteger(patch.testNote) && patch.testNote >= 41 && patch.testNote <= 72, id + ' test key');
  });
});

test('the reset copy is equal but separate, all the way down', () => {
  assert.deepEqual(DEFAULT_PATCHES, PATCHES);
  assert.ok(DEFAULT_PATCHES.voice !== PATCHES.voice);
  assert.ok(DEFAULT_PATCHES.voice.vowels !== PATCHES.voice.vowels);
  assert.ok(DEFAULT_PATCHES.voice.vowels[0] !== PATCHES.voice.vowels[0]);
});

test('every tuning setting points at a number or choice the sound has, inside its range', () => {
  Object.entries(PATCHES).forEach(([id, patch]) => {
    const settings = settingsFor(id);
    assert.ok(settings.length > 3, id + ' has settings');
    assert.equal(new Set(settings.map((s) => s.key)).size, settings.length, id + ' has no setting twice');
    settings.forEach((setting) => {
      const value = patch[setting.key];
      assert.ok(value !== undefined, id + ' has ' + setting.key);
      assert.ok(setting.label && !/envelope|cutoff|resonance|lfo|oscillator|filter|feedback|attack|decay|sustain/i.test(setting.label),
        id + ' plain label: ' + setting.label);
      if (setting.options) {
        assert.ok(setting.options.some(([option]) => option === value), id + '.' + setting.key + ' is one of its choices');
        return;
      }
      const shown = value * (setting.scale || 1);
      assert.ok(shown >= setting.min && shown <= setting.max, id + '.' + setting.key + ' = ' + value + ' is within its slider');
      assert.ok(setting.step > 0, id + '.' + setting.key + ' step');
      assert.ok(typeof setting.show === 'function' && typeof setting.show(value) === 'string', id + '.' + setting.key + ' can be shown');
    });
  });
  assert.deepEqual(settingsFor('nothing'), []);
});

test('the voice only uses vowel shapes the engine knows, and no words', () => {
  const known = ['ah', 'ee', 'oo', 'oh', 'eh', 'uh', 'ih'];
  PATCHES.voice.vowels.forEach((pair) => {
    assert.equal(pair.length, 2);
    pair.forEach((vowel) => assert.ok(known.includes(vowel), vowel));
  });
});
