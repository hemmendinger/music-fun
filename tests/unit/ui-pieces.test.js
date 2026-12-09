// @ts-check
// The page's pieces, each built in a container that is not on the page and
// driven by a session over the recording fakes: the group buttons, the part's
// boxes, the keyboard picture, the part's buttons, the sections and the clock.

import { test, assert } from '../harness.js';
import { makeRig, bassRows } from './session-fakes.test.js';
import { createGroupButtons, groupState } from '../../app/ui/groups.js';
import { createPartPanel } from '../../app/ui/part.js';
import { createSections } from '../../app/ui/sections.js';
import { createKeyboard } from '../../app/ui/keyboard.js';
import { KEY_LABELS } from '../../app/ui/keys.js';

const SOUNDS = new Map([['bass', 'Bass'], ['lead', 'Keyboard riff'], ['drums', 'Drum machine'], ['pad', 'Pad']]);

function hostFor(rig) {
  return { run: (fn) => fn(rig.session), keys: KEY_LABELS };
}

function partRig(setup = {}, started = true) {
  const rig = makeRig(setup);
  const panel = createPartPanel(hostFor(rig));
  const update = () => panel.update(rig.snap(), { started, sounds: SOUNDS });
  update();
  return { rig, panel, update };
}

const boxTexts = (panel) => [...panel.parts.boxes.children].map((box) => box.textContent);
const marked = (panel, name) => [...panel.parts.boxes.children].map((box, i) => (box.classList.contains(name) ? i : -1)).filter((i) => i >= 0);
const lit = (panel) => {
  const kb = panel.parts.keyboardOf();
  return [...kb.element.querySelectorAll('.key.lit')].map((key) => Number(key.dataset.note));
};
const outlined = (panel) => {
  const kb = panel.parts.keyboardOf();
  return [...kb.element.querySelectorAll('.key.sounding')].map((key) => Number(key.dataset.note)).sort((a, b) => a - b);
};

test('group buttons: number, colour, name, sound, and each state at a glance', () => {
  const rig = makeRig();
  const groups = createGroupButtons(hostFor(rig));
  const update = () => groups.update(rig.snap(), SOUNDS);
  update();
  const bass = /** @type {HTMLButtonElement} */ (groups.buttonOf('bass'));
  assert.equal(groups.element.querySelectorAll('button.group').length, 4);
  assert.equal(bass.querySelector('kbd')?.textContent, '1');
  assert.equal(bass.querySelector('.group-name')?.textContent, 'Bass people');
  assert.equal(bass.querySelector('.group-sound')?.textContent, 'Bass');
  assert.equal(bass.style.getPropertyValue('--group'), '#112233');
  assert.equal(bass.getAttribute('aria-pressed'), 'true', 'chosen');

  const pad = /** @type {HTMLButtonElement} */ (groups.buttonOf('pad'));
  assert.ok(pad.classList.contains('resting'));
  assert.equal(pad.querySelector('.group-state')?.textContent, 'Nothing to play here');

  rig.playRows(bassRows(10));
  update();
  assert.ok(bass.classList.contains('repeating') && bass.classList.contains('earned'));
  assert.equal(bass.querySelector('.group-state')?.textContent, 'Repeating');

  /** @type {HTMLButtonElement} */ (groups.buttonOf('lead')).click();
  update();
  assert.equal(rig.snap().selected?.id, 'lead', 'a click chooses the group');
  assert.equal(bass.getAttribute('aria-pressed'), 'false');
  assert.equal(/** @type {HTMLButtonElement} */ (groups.buttonOf('lead')).getAttribute('aria-pressed'), 'true');

  rig.session.stopLoops();
  update();
  assert.ok(!bass.classList.contains('repeating'));
  assert.equal(bass.querySelector('.group-state')?.textContent, 'Played through');
  assert.equal(groupState(/** @type {any} */ ({ resting: false, repeating: false, inLesson: false, earned: false, progress: { index: 2, total: 4 } })), 'Key 3 of 4');
});

test('group play buttons: a click starts that group repeating, another stops it, and the chosen group stays', () => {
  const rig = makeRig();
  const groups = createGroupButtons(hostFor(rig));
  const update = (started = true) => groups.update(rig.snap(), SOUNDS, started);
  update();
  const play = /** @type {HTMLButtonElement} */ (groups.playButtonOf('lead'));
  assert.equal(groups.element.querySelectorAll('button.group-play').length, 4, 'one for every group');
  assert.equal(play.getAttribute('aria-label'), 'Play Lead people');
  assert.equal(play.disabled, false);
  assert.equal(/** @type {HTMLButtonElement} */ (groups.playButtonOf('pad')).disabled, true, 'nothing to play here');

  play.click();
  update();
  assert.equal(rig.group('lead').repeating, true, 'the click starts its repeat');
  assert.equal(rig.snap().selected?.id, 'bass', 'the chosen group is still chosen');
  assert.equal(play.getAttribute('aria-label'), 'Stop Lead people');
  assert.ok(play.classList.contains('playing'));
  assert.equal(/** @type {HTMLButtonElement} */ (groups.playButtonOf('bass')).getAttribute('aria-label'), 'Play Bass people', 'the others are untouched');

  /** @type {HTMLButtonElement} */ (groups.playButtonOf('drums')).click();
  update();
  assert.ok(rig.group('lead').repeating && rig.group('drums').repeating, 'two groups play together');

  play.click();
  update();
  assert.equal(rig.group('lead').repeating, false, 'a second click stops it');
  assert.equal(rig.group('drums').repeating, true);
  assert.equal(play.getAttribute('aria-label'), 'Play Lead people');

  update(false);
  assert.equal(play.disabled, true, 'before Start nothing can be played');
});

test('play all: one click starts every group with something to play on the same step, and then stops them all', () => {
  const rig = makeRig();
  const groups = createGroupButtons(hostFor(rig));
  const update = (started = true) => groups.update(rig.snap(), SOUNDS, started);
  update(false);
  const all = groups.playAll;
  assert.equal(all.disabled, true, 'before Start nothing can be played');
  update();
  assert.equal(all.disabled, false);
  assert.equal(all.getAttribute('aria-label'), 'Play all groups');

  all.click();
  update();
  assert.deepEqual(['bass', 'lead', 'drums', 'pad'].map((id) => rig.group(id).repeating), [true, true, true, false],
    'every group but the one with nothing to play here');
  assert.equal(rig.snap().selected?.id, 'bass', 'the chosen group is still chosen');
  assert.equal(all.getAttribute('aria-label'), 'Stop all groups');
  assert.ok(all.classList.contains('playing'));
  rig.runTo(10.4);
  const firsts = ['bass', 'lead', 'drums'].map((name) => rig.plays(name)[0].when);
  assert.ok(firsts.every((when) => Math.abs(when - firsts[0]) < 1e-9), 'their first notes sound at the same moment');

  // One group stopped by its own button: Play all starts it again, on a bar line.
  /** @type {HTMLButtonElement} */ (groups.playButtonOf('lead')).click();
  update();
  assert.equal(all.getAttribute('aria-label'), 'Play all groups');
  const before = rig.plays('lead').length;
  all.click();
  update();
  assert.equal(rig.group('lead').repeating, true);
  rig.runTo(13);
  const again = rig.plays('lead')[before].when;
  const bars = (again - firsts[0]) / 2;
  assert.ok(Math.abs(bars - Math.round(bars)) < 1e-9, 'it joins the others on a bar line');

  all.click();
  update();
  assert.deepEqual(['bass', 'lead', 'drums'].map((id) => rig.group(id).repeating), [false, false, false], 'a click while all play stops them all');
  assert.equal(rig.snap().clock.running, false);
  assert.equal(all.getAttribute('aria-label'), 'Play all groups');
});

test('the part: a heading, numbered boxes with key names, and the next one marked as keys are played', () => {
  const { rig, panel, update } = partRig();
  assert.equal(panel.parts.heading.textContent, 'Bass people · Bass · A');
  assert.deepEqual(boxTexts(panel), ['1A2', '2C3', '3D3', '4E3']);
  assert.deepEqual(marked(panel, 'next'), [0]);
  const first = panel.parts.boxes.children[0];

  rig.playRows([[10, 45]]);
  update();
  assert.deepEqual(marked(panel, 'next'), [1]);
  assert.deepEqual(marked(panel, 'done'), [0]);
  assert.ok(first.classList.contains('hit'), 'the box just played flashes');
  assert.ok(panel.parts.boxes.children[0] === first, 'the boxes were not rebuilt');

  rig.runTo(10.3);
  rig.press(47);
  rig.runTo(10.4);
  update();
  assert.ok(panel.parts.boxes.children[1].classList.contains('wrong'), 'a wrong key flashes the box wanted');
  assert.equal(panel.parts.prompt.textContent, 'Not B2. Press the lit key: C3.');
  assert.equal(panel.parts.prompt.dataset.tone, 'wrong');
});

test('the part: while it repeats or is previewed, the box being played is marked and its keys are outlined', () => {
  const { rig, panel, update } = partRig();
  const keysOf = (box) => rig.snap().selected.moments[box].notes;
  assert.deepEqual(outlined(panel), [], 'nothing is outlined while the page plays nothing');
  rig.session.preview();
  rig.runTo(10.7);
  update();
  assert.deepEqual(marked(panel, 'playing'), [1]);
  assert.deepEqual(outlined(panel), keysOf(1), 'the keys of the box being previewed are outlined');
  assert.deepEqual(lit(panel), keysOf(0), 'and the lit key is still the one to press next');
  assert.equal(panel.parts.preview.textContent, 'Stop,');
  panel.parts.preview.click();
  update();
  assert.equal(rig.snap().preview.playing, false, 'Stop stops the preview');
  assert.deepEqual(marked(panel, 'playing'), []);
  assert.deepEqual(outlined(panel), [], 'the outline goes when the preview stops');

  rig.playRows(bassRows(11));
  rig.runTo(14.1);
  update();
  assert.deepEqual(marked(panel, 'playing'), [2], 'the repeat is on the third box at 14.1 s');
  assert.deepEqual(outlined(panel), keysOf(2), 'and the outline is on the keys of that box');
  assert.deepEqual(lit(panel), keysOf(0), 'while the lit key stays on the key to press next');
  assert.equal(panel.parts.repeat.getAttribute('aria-pressed'), 'true');
  assert.equal(panel.parts.repeat.querySelector('.words')?.textContent, 'Repeat: on');
});

test('the keyboard picture: F2 to C5, black keys, C names, a dot on C4, and only shows', () => {
  const kb = createKeyboard({ low: 41, high: 72 });
  assert.equal(kb.element.querySelectorAll('.key').length, 32);
  assert.equal(kb.element.querySelectorAll('.key.black').length, 13);
  assert.deepEqual([...kb.element.querySelectorAll('text.c-name')].map((t) => t.textContent), ['C3', 'C4', 'C5']);
  assert.equal(kb.element.querySelectorAll('.middle-c').length, 1);
  assert.ok(kb.keyOf(41)?.classList.contains('white') && kb.keyOf(42)?.classList.contains('black'));
  assert.equal(kb.keyOf(40), undefined);
  kb.update({ wanted: [57, 64], held: [57], wrong: { note: 50, timeMs: 1 } });
  assert.ok(kb.keyOf(57)?.classList.contains('lit') && kb.keyOf(57)?.classList.contains('held'));
  assert.ok(kb.keyOf(50)?.classList.contains('wrong'));
  kb.update({ wanted: [60], held: [], wrong: { note: 50, timeMs: 1 } });
  assert.ok(!kb.keyOf(57)?.classList.contains('lit') && !kb.keyOf(57)?.classList.contains('held'));
  assert.ok(kb.keyOf(60)?.classList.contains('lit'));

  // A key the page plays by itself is outlined, whatever else the key shows.
  kb.update({ wanted: [60], held: [], wrong: null, sounding: [60, 61] });
  assert.ok(kb.keyOf(60)?.classList.contains('sounding') && kb.keyOf(60)?.classList.contains('lit'));
  assert.ok(kb.keyOf(61)?.classList.contains('sounding'));
  assert.equal(kb.element.getAttribute('data-sounding'), '60 61');
  assert.ok(kb.keyOf(61)?.parentNode === kb.keyOf(42)?.parentNode, 'a black key stays among the black keys');
  kb.update({ wanted: [60], held: [], wrong: null });
  assert.equal(kb.element.querySelectorAll('.key.sounding').length, 0, 'left out, no key is outlined');
  assert.equal(kb.element.getAttribute('data-sounding'), null);
  assert.equal(kb.element.querySelectorAll('.key').length, 32, 'and every key is still there');

  // A key played again pulses again: each new playing swaps one pulse for the other, which starts it afresh.
  const pulseOf = (note) => ['strike-a', 'strike-b'].filter((name) => kb.keyOf(note)?.classList.contains(name)).join();
  kb.update({ wanted: [], held: [], wrong: null, sounding: [45], strike: 'first' });
  const first = pulseOf(45);
  assert.ok(first === 'strike-a' || first === 'strike-b', 'a key that starts to sound pulses');
  kb.update({ wanted: [], held: [], wrong: null, sounding: [45], strike: 'first' });
  assert.equal(pulseOf(45), first, 'the same playing does not pulse twice');
  kb.update({ wanted: [], held: [], wrong: null, sounding: [45], strike: 'second' });
  const second = pulseOf(45);
  assert.ok(second && second !== first, 'the same key played again pulses again');
  kb.update({ wanted: [], held: [], wrong: null, sounding: [48], strike: 'third' });
  assert.equal(pulseOf(45), '', 'a key that stops sounding stops pulsing');
  assert.equal(pulseOf(48), first);
  kb.update({ wanted: [], held: [], wrong: null, sounding: [48] });
  assert.equal(pulseOf(48), '', 'left out, nothing pulses');
});

test('the part: a box played again by the repeat pulses its key again', () => {
  const { rig, panel, update } = partRig();
  const kb = panel.parts.keyboardOf();
  const pulseOf = (note) => ['strike-a', 'strike-b'].filter((name) => kb.keyOf(note)?.classList.contains(name)).join();
  rig.playRows(bassRows(11));
  rig.runTo(14.1);
  update();
  const [key] = rig.snap().selected.moments[2].notes;
  const first = pulseOf(key);
  assert.ok(first, 'the key of the box being played pulses');
  rig.runTo(14.2);
  update();
  assert.equal(pulseOf(key), first, 'and not again while the same note goes on');
  const round = rig.snap().selected.repeatRound;
  rig.runTo(16.1);
  update();
  assert.equal(rig.snap().selected.repeatMoment, 2, 'one time round later the repeat is on the same box');
  assert.equal(rig.snap().selected.repeatRound, round + 1);
  assert.ok(pulseOf(key) && pulseOf(key) !== first, 'and its key pulses again');
});

test('the keyboard picture can name every key, and the option switches the names on and off', () => {
  const kb = createKeyboard({ low: 41, high: 72 });
  const whites = [...kb.element.querySelectorAll('text.other-name:not(.on-black)')].map((t) => t.textContent);
  assert.deepEqual(whites, ['F2', 'G2', 'A2', 'B2', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4']);
  const blacks = [...kb.element.querySelectorAll('text.on-black')].map((t) => t.textContent);
  assert.deepEqual(blacks, ['F#', 'G#', 'A#', 'C#', 'D#', 'F#', 'G#', 'A#', 'C#', 'D#', 'F#', 'G#', 'A#']);
  assert.ok(!kb.element.classList.contains('named'), 'names are off until asked for');
  kb.update({ wanted: [], held: [], wrong: null, names: true });
  assert.ok(kb.element.classList.contains('named'));
  kb.update({ wanted: [], held: [], wrong: null });
  assert.ok(kb.element.classList.contains('named'), 'left out, nothing changes');
  kb.update({ wanted: [], held: [], wrong: null, names: false });
  assert.ok(!kb.element.classList.contains('named'));

  // On the page the names follow the option, which is on to begin with.
  const { rig, panel, update } = partRig();
  assert.ok(panel.parts.keyboardOf().element.classList.contains('named'));
  rig.session.setOption('keyNames', false);
  update();
  assert.ok(!panel.parts.keyboardOf().element.classList.contains('named'));
  rig.session.setOption('keyNames', true);
  update();
  assert.ok(panel.parts.keyboardOf().element.classList.contains('named'));
});

test('the keyboard picture lights the keys to press next, and not with the hints off', () => {
  const { rig, panel, update } = partRig();
  assert.deepEqual(lit(panel), [45]);
  rig.playRows([[10, 45]]);
  update();
  assert.deepEqual(lit(panel), [48]);
  rig.runTo(10.3);
  rig.press(52);
  update();
  const kb = panel.parts.keyboardOf();
  assert.ok(kb.keyOf(52)?.classList.contains('held'), 'a key held down is shown');
  rig.release(52);

  const off = partRig({ options: { hints: false } });
  assert.deepEqual(lit(off.panel), []);
  off.rig.session.setOption('hints', true);
  off.update();
  assert.deepEqual(lit(off.panel), [45]);
  off.rig.session.selectGroup('pad');
  off.update();
  assert.deepEqual(lit(off.panel), [], 'nothing is lit for a group with nothing to play');
  assert.deepEqual(boxTexts(off.panel), []);
});

test('the part\'s buttons: disabled before Start, and the lesson buttons during a lesson', () => {
  const before = partRig({}, false);
  assert.ok(before.panel.parts.preview.disabled && before.panel.parts.repeat.disabled && before.panel.parts.teach.disabled);
  assert.ok(!before.panel.parts.startOver.disabled, 'starting over needs no sound');

  const { rig, panel, update } = partRig();
  assert.ok(panel.parts.again.hidden && panel.parts.skip.hidden && panel.parts.stopLesson.hidden);
  panel.parts.teach.click();
  update();
  assert.equal(rig.snap().lesson?.groupId, 'bass');
  assert.ok(panel.parts.teach.hidden);
  assert.ok(!panel.parts.again.hidden && !panel.parts.skip.hidden && !panel.parts.stopLesson.hidden);
  assert.equal(panel.parts.heading.textContent, 'Bass people · Bass · A · Lesson');
  panel.parts.stopLesson.click();
  update();
  assert.equal(rig.snap().lesson, null);
  panel.parts.repeat.click();
  update();
  assert.equal(rig.group('bass').repeating, true, 'Repeat starts the repeat');
  rig.playRows([[10.5, 45]]);
  panel.parts.startOver.click();
  update();
  assert.equal(rig.snap().selected?.next, 0, 'Start over goes back to the first box');
});

test('sections: one button each, the current one marked, a waiting one says when it starts; the clock', () => {
  const rig = makeRig();
  const sections = createSections(hostFor(rig));
  const update = () => sections.update(rig.snap());
  update();
  const a = /** @type {HTMLButtonElement} */ (sections.buttonOf('a'));
  const b = /** @type {HTMLButtonElement} */ (sections.buttonOf('b'));
  assert.equal(a.getAttribute('aria-pressed'), 'true');
  assert.equal(sections.clockText.textContent, 'Stopped: nothing is repeating');
  assert.ok(sections.stopRepeats.disabled);

  rig.playRows(bassRows(10));
  rig.runTo(12.6);
  update();
  assert.equal(sections.clockText.textContent, 'Bar 2 · Beat 2');
  assert.ok(!sections.stopRepeats.disabled);
  b.click();
  update();
  assert.equal(b.dataset.waiting, 'true');
  assert.equal(b.querySelector('.section-note')?.textContent, 'starts at the next bar');
  const far = rig.snap();
  far.sections[1].waitBars = 3;
  sections.update(far);
  assert.equal(b.querySelector('.section-note')?.textContent, 'starts in 3 bars', 'a longer section counts its bars down');
  rig.runTo(14.1);
  update();
  assert.equal(b.getAttribute('aria-pressed'), 'true', 'at the bar line it is the current one');
  assert.equal(b.dataset.waiting, undefined);
  sections.stopRepeats.click();
  update();
  assert.equal(rig.snap().clock.running, false);
  assert.equal(sections.clockText.textContent, 'Stopped: nothing is repeating');
});
