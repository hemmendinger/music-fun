// @ts-check
import { test, assert } from '../harness.js';
import {
  DEFAULTS, PRESETS, PRESET_LABELS, OPTION_INFO, resolveConfig, loadSavedOptions, saveOptions
} from '../../app/core/config.js';
import { MOVEMENT_RULES } from '../../app/core/movement.js';
import { LOOP_RULES } from '../../app/core/loop-rules.js';
import { REACTIONS, ROUTINES } from '../../app/names.js';

function fakeStorage(start = {}) {
  const data = Object.assign({}, start);
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); }
  };
}

test('the defaults are as agreed', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(DEFAULTS)), {
    movementRule: 'pitch', loopRule: 'finishToggles', loopEntry: 'nextBar', sectionCarry: 'always', wrongNote: 'random',
    celebrate: 'cheer', hints: true, keyNames: true, camera: 'wide', qwertyDrums: false, anyOctave: false,
    mergeMs: 30, quickMs: 150, wrongGraceMs: 30, keyboard: { low: 41, high: 72 }, selectorControllers: [105, 106, 107]
  });
});

test('presets: practice is the defaults, teach is gentle with hints, show follows the group', () => {
  assert.deepEqual(resolveConfig('practice'), resolveConfig());
  const teach = resolveConfig('teach');
  assert.equal(teach.hints, true);
  assert.ok(REACTIONS.includes(teach.wrongNote));
  const show = resolveConfig('show');
  assert.equal(show.hints, false);
  assert.equal(show.camera, 'follow');
  assert.deepEqual(Object.keys(PRESET_LABELS), Object.keys(PRESETS));
});

test('overrides win, unless their values are not allowed', () => {
  const config = resolveConfig('show', { hints: true, camera: 'sideways', mergeMs: 20, wrongGraceMs: -5, madeUp: 1 });
  assert.equal(config.hints, true);
  assert.equal(config.camera, 'follow');
  assert.equal(config.mergeMs, 20);
  assert.equal(config.wrongGraceMs, 30);
  assert.ok(!('madeUp' in config));
  config.keyboard.low = 0;
  assert.equal(DEFAULTS.keyboard.low, 41, 'changing a resolved config leaves the defaults alone');
});

test('every changeable option is described, with choices that match the app', () => {
  for (const [name, info] of Object.entries(OPTION_INFO)) {
    assert.ok(name in DEFAULTS, name + ' has a default');
    assert.ok(info.label && info.help && info.help.endsWith('.'), name + ' has a label and a sentence');
    if (info.kind === 'choice') {
      const values = /** @type {any[]} */ (info.choices).map((choice) => choice.value);
      assert.ok(values.includes(DEFAULTS[name]), name + ' default is one of its choices');
      for (const choice of /** @type {any[]} */ (info.choices)) assert.ok(choice.label, name + ' choice label');
    }
  }
  const values = (name) => /** @type {any[]} */ (OPTION_INFO[name].choices).map((choice) => choice.value);
  assert.deepEqual(values('movementRule'), Object.keys(MOVEMENT_RULES));
  assert.deepEqual(values('loopRule'), Object.keys(LOOP_RULES));
  assert.deepEqual(values('wrongNote'), ['random', ...REACTIONS, 'none']);
  assert.deepEqual(values('celebrate'), [...ROUTINES, 'none']);
});

test('saved options come back, and only good ones', () => {
  const storage = fakeStorage();
  assert.equal(saveOptions(storage, { hints: false, camera: 'follow', nonsense: 3, mergeMs: 1000 }), true);
  assert.deepEqual(loadSavedOptions(storage), { hints: false, camera: 'follow' });
});

test('broken or missing saved data is ignored, never an error', () => {
  assert.deepEqual(loadSavedOptions(fakeStorage()), {});
  assert.deepEqual(loadSavedOptions(fakeStorage({ 'music-fun.options': '{not json' })), {});
  assert.deepEqual(loadSavedOptions(fakeStorage({ 'music-fun.options': '[1,2]' })), {});
  assert.deepEqual(loadSavedOptions(fakeStorage({ 'music-fun.options': 'null' })), {});
  assert.deepEqual(loadSavedOptions(null), {});
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  assert.deepEqual(loadSavedOptions(throwing), {});
  assert.equal(saveOptions(throwing, { hints: false }), false);
});
