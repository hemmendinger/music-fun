// @ts-check
// The computer keys, the drum letters, and the page put together in a
// container that is not on the page.

import { test, assert } from '../harness.js';
import { makeRig, bassRows } from './session-fakes.test.js';
import { createComputerKeys, isTyping, KEY_LABELS, DOUBLE_PRESS_MS } from '../../app/ui/keys.js';
import { createPage } from '../../app/ui/page.js';
import { instrumentsFromPatches, createSilentEngine } from '../../app/ui/silent-engine.js';

/** A key event as the page would get it. */
function key(code, extra = {}) {
  let prevented = false;
  return Object.assign({
    code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, timeStamp: undefined, target: document.body,
    preventDefault: () => { prevented = true; },
    prevented: () => prevented
  }, extra);
}

function keysRig(setup = {}, started = true) {
  const rig = makeRig(setup);
  let stageOnly = false;
  /** @type {number[]} */
  const gaps = [];
  const keys = createComputerKeys({
    run: (fn) => fn(rig.session),
    started: () => started,
    drumsOn: () => rig.snap().options.qwertyDrums,
    drumGroup: () => rig.session.drumGroupId(),
    toggleStageOnly: () => { stageOnly = !stageOnly; },
    pressGap: (ms) => gaps.push(ms)
  });
  return { rig, keys, stageOnly: () => stageOnly, gaps };
}

test('computer keys: numbers choose a group, arrows the next or previous, brackets the section', () => {
  const { rig, keys } = keysRig();
  const event = key('Digit3');
  assert.equal(keys.keyDown(event), true);
  assert.equal(event.prevented(), true);
  assert.equal(rig.snap().selected?.id, 'drums');
  keys.keyDown(key('Numpad2'));
  assert.equal(rig.snap().selected?.id, 'lead');
  keys.keyDown(key('Digit9'));
  assert.equal(rig.snap().selected?.id, 'lead', 'a number with no group does nothing');
  keys.keyDown(key('ArrowRight'));
  assert.equal(rig.snap().selected?.id, 'drums');
  keys.keyDown(key('ArrowLeft'));
  keys.keyDown(key('ArrowLeft'));
  assert.equal(rig.snap().selected?.id, 'bass');
  keys.keyDown(key('ArrowLeft'));
  assert.equal(rig.snap().selected?.id, 'pad', 'it goes round');

  keys.keyDown(key('BracketRight'));
  assert.equal(rig.snap().sections.find((s) => s.current)?.id, 'b');
  keys.keyDown(key('BracketLeft'));
  keys.keyDown(key('BracketLeft'));
  assert.equal(rig.snap().sections.find((s) => s.current)?.id, 'c');
  assert.equal(keys.keyDown(key('KeyQ')), false, 'other keys are left alone');
});

test('computer keys: Space presses Start until the sound is on, and is left alone after that', () => {
  const rig = makeRig();
  let started = false;
  let canStart = false;
  let presses = 0;
  const keys = createComputerKeys({
    run: (fn) => fn(rig.session),
    started: () => started,
    drumsOn: () => false,
    drumGroup: () => null,
    toggleStageOnly: () => {},
    start: () => {
      if (!canStart) return false;
      presses++;
      started = true;
      return true;
    }
  });

  // Start cannot be pressed yet (the songs are still loading): Space is left alone.
  let event = key('Space');
  assert.equal(keys.keyDown(event), false);
  assert.equal(event.prevented(), false);
  canStart = true;

  // In a chooser Space belongs to the chooser.
  assert.equal(keys.keyDown(key('Space', { target: document.createElement('select') })), false);
  assert.equal(presses, 0);

  event = key('Space');
  assert.equal(keys.keyDown(event), true);
  assert.equal(event.prevented(), true, 'so it does not also press the button that has the keyboard');
  assert.equal(presses, 1);

  // The rest of that press does nothing else, however long Space is held.
  const held = key('Space', { repeat: true });
  assert.equal(keys.keyDown(held), true);
  assert.equal(held.prevented(), true);
  const up = key('Space');
  assert.equal(keys.keyUp(up), true);
  assert.equal(up.prevented(), true);
  assert.equal(presses, 1);

  // With the sound on, Space is the browser's again: the page neither uses it nor stops it.
  event = key('Space');
  assert.equal(keys.keyDown(event), false);
  assert.equal(event.prevented(), false);
  const later = key('Space');
  assert.equal(keys.keyUp(later), false);
  assert.equal(later.prevented(), false);
  assert.equal(presses, 1);
});

test('computer keys: a number pressed twice quickly plays that group, and stops it the same way', () => {
  const { rig, keys } = keysRig();
  keys.keyDown(key('Digit2', { timeStamp: 1000 }));
  assert.equal(rig.snap().selected?.id, 'lead', 'the first press chooses at once');
  assert.equal(rig.group('lead').repeating, false, 'one press only chooses');
  keys.keyDown(key('Digit2', { timeStamp: 1250 }));
  assert.equal(rig.group('lead').repeating, true, 'the second press plays it');
  assert.equal(rig.snap().selected?.id, 'lead');
  keys.keyDown(key('Digit2', { timeStamp: 1400 }));
  assert.equal(rig.group('lead').repeating, true, 'a third press starts a new pair');
  keys.keyDown(key('Numpad2', { timeStamp: 1600 }));
  assert.equal(rig.group('lead').repeating, false, 'twice again stops it');

  keys.keyDown(key('Digit1', { timeStamp: 3000 }));
  keys.keyDown(key('Digit1', { timeStamp: 3000 + DOUBLE_PRESS_MS + 1 }));
  assert.equal(rig.group('bass').repeating, false, 'too slow is two single presses');
  keys.keyDown(key('Digit1', { timeStamp: 3000 + DOUBLE_PRESS_MS + 150 }));
  assert.equal(rig.group('bass').repeating, true, 'but the next one pairs with the last');
  keys.keyDown(key('Digit1', { timeStamp: 4000 }));
  keys.keyDown(key('Digit1', { timeStamp: 4000 + DOUBLE_PRESS_MS }));
  assert.equal(rig.group('bass').repeating, false, 'exactly on the limit still counts');

  keys.keyDown(key('Digit3', { timeStamp: 5000 }));
  keys.keyDown(key('Digit1', { timeStamp: 5100 }));
  assert.equal(rig.snap().selected?.id, 'bass');
  assert.ok(!rig.group('drums').repeating && !rig.group('bass').repeating, 'two different numbers only choose');

  keys.keyDown(key('Digit3', { timeStamp: 6000 }));
  keys.keyDown(key('Digit3', { timeStamp: 6100, repeat: true }));
  assert.equal(rig.group('drums').repeating, false, 'a held number is not a second press');
  keys.keyDown(key('ArrowRight', { timeStamp: 6150 }));
  keys.keyDown(key('Digit3', { timeStamp: 6200 }));
  assert.equal(rig.group('drums').repeating, false, 'nor is one with another key in between');
  assert.equal(rig.snap().selected?.id, 'drums');

  const before = keysRig({}, false);
  before.keys.keyDown(key('Digit2', { timeStamp: 1000 }));
  before.keys.keyDown(key('Digit2', { timeStamp: 1100 }));
  assert.equal(before.rig.snap().selected?.id, 'lead');
  assert.equal(before.rig.group('lead').repeating, false, 'nothing plays before Start');
});

test('computer keys: a double press that stops a group puts the keyboard back on the group chosen before', () => {
  const { rig, keys } = keysRig();
  keys.keyDown(key('Digit3', { timeStamp: 1000 }));
  keys.keyDown(key('Digit3', { timeStamp: 1200 }));
  assert.equal(rig.group('drums').repeating, true);
  assert.equal(rig.snap().selected?.id, 'drums', 'starting a group leaves it chosen');

  keys.keyDown(key('Digit1', { timeStamp: 2000 }));
  assert.equal(rig.snap().selected?.id, 'bass');
  keys.keyDown(key('Digit3', { timeStamp: 3000 }));
  assert.equal(rig.snap().selected?.id, 'drums', 'the first press still chooses at once');
  keys.keyDown(key('Digit3', { timeStamp: 3200 }));
  assert.equal(rig.group('drums').repeating, false, 'the drums stop');
  assert.equal(rig.snap().selected?.id, 'bass', 'and the bass is chosen again');

  // Stopping the group already chosen leaves it chosen.
  keys.keyDown(key('Digit1', { timeStamp: 4000 }));
  keys.keyDown(key('Digit1', { timeStamp: 4200 }));
  assert.equal(rig.group('bass').repeating, true);
  keys.keyDown(key('Digit1', { timeStamp: 5000 }));
  keys.keyDown(key('Digit1', { timeStamp: 5200 }));
  assert.equal(rig.group('bass').repeating, false);
  assert.equal(rig.snap().selected?.id, 'bass');
});

test('computer keys: how far apart two presses of a number were is passed on, counted or not', () => {
  const { keys, gaps } = keysRig();
  keys.keyDown(key('Digit2', { timeStamp: 1000 }));
  assert.deepEqual(gaps, [], 'one press has no gap');
  keys.keyDown(key('Digit2', { timeStamp: 1180 }));
  keys.keyDown(key('Digit2', { timeStamp: 2000 }));
  keys.keyDown(key('Digit2', { timeStamp: 2000 + DOUBLE_PRESS_MS + 50 }));
  keys.keyDown(key('Digit2', { timeStamp: 9000 }));
  keys.keyDown(key('Digit3', { timeStamp: 9100 }));
  assert.deepEqual(gaps, [180, DOUBLE_PRESS_MS + 50], 'a long wait or another number is not a try');

  const page = createPage(document.createElement('div'), { storage: null });
  const rig = makeRig();
  page.setSession(rig.session, instrumentsFromPatches());
  page.keys.keyDown(key('Digit2', { timeStamp: 1000 }));
  page.keys.keyDown(key('Digit2', { timeStamp: 1212 }));
  assert.ok(String(page.parts.details.gapText()).startsWith('212 ms apart: a double press. Up to ' + DOUBLE_PRESS_MS + ' ms counts.'), 'Details shows it');
  page.keys.keyDown(key('Digit2', { timeStamp: 2000 }));
  page.keys.keyDown(key('Digit2', { timeStamp: 2000 + DOUBLE_PRESS_MS + 40 }));
  const text = String(page.parts.details.gapText());
  assert.ok(text.startsWith((DOUBLE_PRESS_MS + 40) + ' ms apart: too slow to count.'), text);
  assert.ok(text.endsWith('Last 2, newest last: 212, ' + (DOUBLE_PRESS_MS + 40) + ' ms.'), text);
});

test('computer keys: Preview, Repeat, Start over, Stage only and Esc', () => {
  const { rig, keys, stageOnly } = keysRig();
  keys.keyDown(key('Comma'));
  assert.equal(rig.snap().preview.playing, true);
  keys.keyDown(key('Comma'));
  assert.equal(rig.snap().preview.playing, false, 'the same key stops it');
  keys.keyDown(key('Period'));
  assert.equal(rig.group('bass').repeating, true);
  keys.keyDown(key('Period'));
  assert.equal(rig.group('bass').repeating, false);
  rig.playRows([[10, 45]]);
  keys.keyDown(key('Backspace'));
  assert.equal(rig.snap().selected?.next, 0);
  keys.keyDown(key('Backquote'));
  assert.equal(stageOnly(), true);
  keys.keyDown(key('Backquote'));
  assert.equal(stageOnly(), false);

  rig.playRows(bassRows(11));
  assert.equal(rig.group('bass').repeating, true);
  const before = rig.engineCalls('allOff').length;
  keys.keyDown(key('Escape', { target: document.createElement('input') }));
  assert.equal(rig.engineCalls('allOff').length, before + 1, 'Esc stops everything, even from a form control');
  assert.equal(rig.group('bass').repeating, false);
});

test('computer keys: Esc runs the page\'s own stop when it is given one', () => {
  const rig = makeRig();
  let stops = 0;
  const keys = createComputerKeys({
    run: (fn) => fn(rig.session),
    started: () => true,
    drumsOn: () => false,
    drumGroup: () => null,
    toggleStageOnly: () => {},
    stop: () => stops++
  });
  assert.equal(keys.keyDown(key('Escape')), true);
  assert.equal(stops, 1);
  assert.equal(keys.keyDown(key('Escape', { repeat: true })), true);
  assert.equal(stops, 1, 'a held Esc stops only once');
});

test('the page in a container: the stage chooser sits beside the status and swaps the two stages', () => {
  const root = document.createElement('div');
  /** @type {string[]} */
  const shown = [];
  let stops = 0;
  const kept = new Map();
  const storage = /** @type {any} */ ({ getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)) });
  const page = createPage(root, { storage, onStage: (id) => shown.push(id), onStop: () => stops++ });
  const select = page.parts.stageSelect;
  assert.deepEqual([...select.options].map((o) => [o.value, o.textContent]), [['dancers', 'Dancers'], ['kittens', 'Kittens']]);
  assert.equal(page.parts.status.nextElementSibling, select.parentElement, 'the chooser comes right after the status');
  assert.equal(page.stage(), 'dancers');
  assert.equal(page.canvas.hidden, false);
  assert.equal(page.kittenCanvas.hidden, true);

  select.value = 'kittens';
  select.dispatchEvent(new Event('change'));
  assert.equal(page.stage(), 'kittens');
  assert.equal(page.canvas.hidden, true);
  assert.equal(page.kittenCanvas.hidden, false);
  assert.deepEqual(shown, ['kittens']);
  assert.equal(kept.get('music-fun.stage'), 'kittens', 'the choice is kept');

  // The next visit opens on the kittens.
  const again = createPage(document.createElement('div'), { storage });
  assert.equal(again.stage(), 'kittens');
  assert.equal(again.parts.stageSelect.value, 'kittens');
  assert.equal(again.kittenCanvas.hidden, false);
  assert.equal(again.canvas.hidden, true);

  page.setStage('nonsense');
  assert.equal(page.stage(), 'dancers', 'an unknown stage falls back to the dancers');
  assert.equal(select.value, 'dancers');

  page.parts.stopButton.disabled = false;
  page.parts.stopButton.click();
  assert.equal(stops, 1, 'Stop everything also tells main.js');
});

test('computer keys: nothing fires from a form control, with Ctrl, Alt or the Windows key, or on key repeat', () => {
  const { rig, keys } = keysRig({ options: { qwertyDrums: true } });
  for (const tag of ['input', 'select', 'textarea']) {
    assert.equal(keys.keyDown(key('Digit2', { target: document.createElement(tag) })), false, tag);
    assert.equal(keys.keyDown(key('KeyA', { target: document.createElement(tag) })), false, tag);
  }
  const editable = document.createElement('div');
  editable.contentEditable = 'true';
  document.body.append(editable);
  assert.ok(isTyping(editable));
  editable.remove();
  assert.equal(keys.keyDown(key('Digit2', { ctrlKey: true })), false);
  assert.equal(keys.keyDown(key('Digit2', { altKey: true })), false);
  assert.equal(keys.keyDown(key('Digit2', { metaKey: true })), false);
  assert.equal(keys.keyDown(key('Period', { repeat: true })), true, 'a held key is swallowed');
  assert.equal(rig.snap().selected?.id, 'bass');
  assert.equal(rig.group('bass').repeating, false);
  assert.equal(rig.engineCalls('noteOn').length, 0);
});

test('drum letters: only with the option on, played on the drum group with their own key names', () => {
  const { rig, keys } = keysRig();
  assert.equal(keys.keyDown(key('KeyA')), false, 'off by default');
  assert.equal(rig.engineCalls('noteOn').length, 0);

  rig.session.setOption('qwertyDrums', true);
  const expected = [['KeyA', 60], ['KeyS', 62], ['KeyD', 63], ['KeyF', 65], ['KeyJ', 66], ['KeyK', 70], ['KeyL', 69]];
  for (const [code, note] of expected) {
    assert.equal(keys.keyDown(key(code)), true, code);
    assert.equal(keys.keyDown(key(code, { repeat: true })), true, code + ' held');
    keys.keyUp(key(code));
  }
  const ons = rig.engineCalls('noteOn');
  assert.deepEqual(ons.map((call) => [call.args[0], call.args[1]]), expected.map(([, note]) => ['drums', note]), 'one sound each, on the drums, though the bass is chosen');
  assert.equal(rig.engineCalls('noteOff').length, 7);
  assert.equal(rig.snap().selected?.id, 'bass');
  assert.equal(rig.group('drums').progress.index, 1, 'the kick was the first drum the part wanted');

  // A MIDI key of the same note is a different key.
  keys.keyDown(key('KeyA'));
  rig.press(60);
  rig.release(60);
  assert.deepEqual(rig.snap().selected?.held, [60], 'the computer kick is still held');
  keys.letGo();
  assert.deepEqual(rig.snap().selected?.held, [], 'losing the window lets it go');

  const before = keysRig({ options: { qwertyDrums: true } }, false);
  assert.equal(before.keys.keyDown(key('KeyA')), false, 'nothing before Start');
});

test('the page in a container: on the kitten stage a group goes by its sound, not by dancers that are not there', () => {
  const rig = makeRig();
  const root = document.createElement('div');
  const page = createPage(root, { storage: null });
  const list = instrumentsFromPatches();
  page.setSession(rig.session, list);
  page.setStarted(true);
  page.render();
  // A sound with no name of its own goes by its id, as the "pad" of the test song does.
  const soundOf = (id) => (list.find((item) => item.id === id) || { label: id }).label;
  const names = () => [...root.querySelectorAll('button.group .group-name')].map((node) => node.textContent);
  const sounds = () => [...root.querySelectorAll('button.group .group-sound')].map((node) => node.textContent);
  const heading = () => page.parts.part.parts.heading.textContent;
  const playWords = () => /** @type {HTMLButtonElement} */ (page.parts.groups.playButtonOf('bass')).getAttribute('aria-label');

  assert.deepEqual(names(), ['Bass people', 'Lead people', 'Drum people', 'Pad people']);
  assert.equal(sounds()[0], soundOf('bass'));
  assert.equal(heading(), 'Bass people · ' + soundOf('bass') + ' · A');
  assert.equal(playWords(), 'Play Bass people');

  page.setStage('kittens');
  assert.deepEqual(names(), ['bass', 'lead', 'drums', 'pad'].map(soundOf), 'each group is named by its sound');
  assert.deepEqual(sounds(), [], 'the sound is not written twice');
  assert.equal(heading(), soundOf('bass') + ' · A');
  assert.equal(playWords(), 'Play ' + soundOf('bass'));
  assert.ok(!String(root.textContent).includes('people'), 'no dancer name is left anywhere on the page');
  assert.equal(/** @type {HTMLButtonElement} */ (page.parts.groups.buttonOf('bass')).getAttribute('aria-pressed'), 'true', 'the chosen group is still marked');

  page.setStage('dancers');
  assert.deepEqual(names(), ['Bass people', 'Lead people', 'Drum people', 'Pad people'], 'and back again with the dancers');
  assert.equal(heading(), 'Bass people · ' + soundOf('bass') + ' · A');
});

test('the page in a container: the kitten stage is free play, with the lesson controls and options put away', () => {
  const rig = makeRig();
  const root = document.createElement('div');
  const page = createPage(root, { storage: null });
  page.setSession(rig.session, instrumentsFromPatches());
  page.setStarted(true);
  page.render();
  const part = page.parts.part.parts;
  const options = page.parts.options;
  /** @type {HTMLDetailsElement} */ (options.element).open = true;
  page.render();
  const shownOptions = () => [...options.rowOf].filter(([, row]) => !row.hidden).map(([name]) => name);

  // With the dancers: a lesson page.
  assert.equal(rig.snap().freePlay, false);
  assert.equal(part.prompt.textContent, 'Press the lit key: A2.');
  assert.equal(part.boxes.hidden, false);
  assert.equal(part.startOver.hidden, false);
  assert.equal(part.teach.hidden, false);
  assert.ok(/** @type {any} */ (part.keyboardOf()).keyOf(45).classList.contains('lit'), 'the next key is lit');
  assert.equal(shownOptions().length, options.rowOf.size, 'every option is offered');
  assert.equal(options.freeNote.hidden, true);

  page.setStage('kittens');
  assert.equal(rig.snap().freePlay, true, 'choosing Kittens puts the session in free play');
  assert.equal(part.prompt.textContent, 'Free play. Press any keys you like: none is wrong.');
  assert.equal(part.boxes.hidden, true, 'the part, key by key, is put away');
  assert.equal(part.startOver.hidden, true);
  assert.equal(part.teach.hidden, true);
  assert.equal(part.preview.hidden, false, 'Preview stays');
  assert.equal(part.repeat.hidden, false, 'Repeat stays');
  assert.equal(root.querySelectorAll('.key.lit').length, 0, 'no key is lit as the one to press');
  assert.deepEqual(shownOptions(), ['loopEntry', 'keyNames', 'qwertyDrums'], 'only the options that still do something');
  assert.equal(options.freeNote.hidden, false);
  assert.equal(options.finale.closest('.option-row').hidden, true, 'the finale is for the dancers');
  assert.equal(options.stageOnly.hidden, false, 'Stage only stays');
  assert.ok(!/dancers move|wrong note/i.test(String([...options.element.querySelectorAll('.option-row:not([hidden]) label')].map((n) => n.textContent))));

  // A key the part does not have: held on the keyboard picture, not marked wrong.
  rig.press(61);
  page.render();
  assert.ok(/** @type {any} */ (part.keyboardOf()).keyOf(61).classList.contains('held'));
  assert.equal(root.querySelectorAll('.key.wrong').length, 0);
  assert.equal(part.prompt.textContent, 'Free play. Press any keys you like: none is wrong.');
  rig.release(61);

  // A session made later (as Start makes one) is put in free play too.
  const later = makeRig();
  page.setSession(later.session, instrumentsFromPatches());
  assert.equal(later.snap().freePlay, true);

  page.setStage('dancers');
  assert.equal(later.snap().freePlay, false);
  assert.equal(part.boxes.hidden, false);
  assert.equal(part.teach.hidden, false);
  assert.equal(shownOptions().length, options.rowOf.size);
});

test('the page in a container: it builds, shows the session, and goes to Stage only and back', async () => {
  const rig = makeRig();
  const root = document.createElement('div');
  let starts = 0;
  const page = createPage(root, { storage: null, onStart: () => starts++ });
  page.setSession(rig.session, instrumentsFromPatches());
  page.setStatus({ kind: 'info', lines: ['Click Start to turn on the sound and listen for your keyboard.'] });
  assert.equal(root.querySelectorAll('button.group').length, 4);
  assert.equal(page.parts.songChooser.hidden, true, 'one song: no chooser');
  assert.equal(page.parts.status.textContent, 'Click Start to turn on the sound and listen for your keyboard.');
  assert.ok(page.parts.stopButton.disabled, 'nothing to stop before Start');
  page.parts.startButton.click();
  assert.equal(starts, 1);

  // Space presses Start too, unless Start cannot be pressed, and no longer once the sound is on.
  assert.equal(page.keys.keyDown(key('Space')), true);
  page.keys.keyUp(key('Space'));
  assert.equal(starts, 2);
  page.setStartButton({ text: 'Start', disabled: true });
  assert.equal(page.keys.keyDown(key('Space')), false);
  page.setStartButton({ text: 'Start', disabled: false });
  page.setStarted(true);
  assert.equal(page.keys.keyDown(key('Space')), false);
  assert.equal(starts, 2);

  page.setStarted(true);
  rig.session.selectGroup('lead');
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(/** @type {HTMLButtonElement} */ (page.parts.groups.buttonOf('lead')).getAttribute('aria-pressed'), 'true', 'a change is drawn on the next frame');
  assert.equal(page.parts.part.parts.prompt.textContent, 'Press the lit key: E4.');

  page.keys.keyDown(key('Backquote'));
  assert.ok(root.classList.contains('stage-only'));
  /** @type {HTMLButtonElement} */ (root.querySelector('#showControls')).click();
  assert.ok(!root.classList.contains('stage-only'));

  page.setStatus({ kind: 'bad', lines: ['Chrome is blocking MIDI for this page.', 'Click the icon.'] });
  assert.equal(page.parts.help.hidden, false, 'a problem shows its help under the top line');
  assert.equal(page.parts.help.textContent, 'Click the icon.');

  const silent = createSilentEngine();
  assert.deepEqual(silent.instruments().map((i) => i.id), ['bass', 'lead', 'guitar', 'voice', 'drums']);
  assert.equal(silent.noteOn('bass', 60, 100).silent, true);
});
