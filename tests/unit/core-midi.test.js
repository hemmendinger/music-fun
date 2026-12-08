// @ts-check
import { test, assert } from '../harness.js';
import { decodeMessage, createMidiInput } from '../../app/core/midi.js';
import { createFakeAccess } from '../../app/core/fake-midi.js';
import { createHeldNotes } from '../../app/core/held-notes.js';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('decodes notes, note-on at strength 0 as note-off, and channels', () => {
  assert.deepEqual(decodeMessage([0x90, 60, 100]), { type: 'noteOn', channel: 1, note: 60, velocity: 100 });
  assert.deepEqual(decodeMessage([0x90, 60, 0]), { type: 'noteOff', channel: 1, note: 60, velocity: 0 });
  assert.deepEqual(decodeMessage([0x80, 60, 64]), { type: 'noteOff', channel: 1, note: 60, velocity: 64 });
  assert.deepEqual(decodeMessage([0x9F, 41, 1]), { type: 'noteOn', channel: 16, note: 41, velocity: 1 });
});

test('decodes controllers and pitch bend from -1 to 1', () => {
  assert.deepEqual(decodeMessage([0xB0, 1, 110]), { type: 'control', channel: 1, controller: 1, value: 110 });
  assert.equal(decodeMessage([0xE0, 0, 0]).value, -1);
  assert.equal(decodeMessage([0xE0, 0, 64]).value, 0);
  assert.equal(decodeMessage([0xE0, 127, 127]).value, 1);
  assert.equal(decodeMessage([0xE3, 0, 64]).channel, 4);
});

test('short and unknown messages are other', () => {
  assert.equal(decodeMessage([0x90, 60]).type, 'other');
  assert.equal(decodeMessage([]).type, 'other');
  assert.equal(decodeMessage(null).type, 'other');
  assert.equal(decodeMessage([0xF8]).type, 'other');
  assert.equal(decodeMessage([0xC0, 5, 0]).type, 'other');
  assert.equal(decodeMessage([0xF8]).channel, 1);
});

test('notes arrive with key, device, time and up or down', () => {
  const fake = createFakeAccess();
  const keyboard = fake.addInput('in-1', 'AKM322');
  const notes = [];
  const midi = createMidiInput({ onNote: (note) => notes.push(note) });
  midi.useAccess(fake.access);
  keyboard.send([0x90, 60, 90], 1000);
  keyboard.send([0x80, 60, 0], 1100);
  assert.deepEqual(notes[0], {
    key: 'in-1|1|60', inputId: 'in-1', deviceName: 'AKM322', channel: 1, note: 60, velocity: 90, down: true, timeMs: 1000
  });
  assert.equal(notes[1].down, false);
  assert.equal(notes[1].key, 'in-1|1|60');
});

test('controllers and pitch bend reach their handlers', () => {
  const fake = createFakeAccess();
  const keyboard = fake.addInput('in-1', 'AKM322');
  const seen = [];
  const midi = createMidiInput({
    onControl: (control) => seen.push(['control', control.controller, control.value, control.timeMs]),
    onPitchBend: (bend) => seen.push(['bend', bend.value])
  });
  midi.useAccess(fake.access);
  keyboard.send([0xB0, 105, 127], 5);
  keyboard.send([0xE0, 0, 64], 6);
  assert.deepEqual(seen, [['control', 105, 127, 5], ['bend', 0]]);
});

test('each input gets exactly one listener, however often the list changes', () => {
  const fake = createFakeAccess();
  const keyboard = fake.addInput('in-1', 'AKM322');
  const notes = [];
  const midi = createMidiInput({ onNote: (note) => notes.push(note) });
  midi.useAccess(fake.access);
  fake.access.onstatechange({});
  fake.access.onstatechange({});
  fake.addInput('in-2', 'Other');
  keyboard.send([0x90, 60, 90], 1);
  assert.equal(notes.length, 1);
});

test('unplugging tells the app so it can let go of held keys, and plugging back works', () => {
  const fake = createFakeAccess();
  const keyboard = fake.addInput('in-1', 'AKM322');
  const held = createHeldNotes();
  const gone = [];
  const lists = [];
  const midi = createMidiInput({
    onNote: (note) => (note.down ? held.press(note.key, note) : held.release(note.key)),
    onInputGone: (id) => { gone.push(id); held.releaseInput(id); },
    onDevices: (devices) => lists.push(devices)
  });
  midi.useAccess(fake.access);
  keyboard.send([0x90, 60, 90], 1);
  keyboard.send([0x90, 64, 90], 2);
  assert.equal(held.size, 2);
  keyboard.disconnect();
  assert.deepEqual(gone, ['in-1']);
  assert.equal(held.size, 0);
  assert.deepEqual(midi.devices(), [{ id: 'in-1', name: 'AKM322', connected: false }]);
  keyboard.send([0x90, 60, 90], 3);
  assert.equal(held.size, 0, 'nothing arrives while unplugged');
  keyboard.reconnect();
  keyboard.send([0x90, 62, 90], 4);
  assert.equal(held.size, 1);
  assert.equal(lists[lists.length - 1][0].connected, true);
  keyboard.remove();
  assert.deepEqual(gone, ['in-1', 'in-1']);
  assert.deepEqual(midi.devices(), []);
});

test('an input that will not open is remembered and reported', async () => {
  const fake = createFakeAccess();
  fake.addInput('in-1', 'AKM322', { openError: 'busy' });
  const lists = [];
  const midi = createMidiInput({ onDevices: (devices) => lists.push(devices) });
  midi.useAccess(fake.access);
  await settle();
  await settle();
  assert.deepEqual(midi.devices(), [{ id: 'in-1', name: 'AKM322', connected: true, error: 'busy' }]);
  assert.deepEqual(lists[lists.length - 1], midi.devices());
});

test('the device list is only reported when it changes', () => {
  const fake = createFakeAccess();
  fake.addInput('in-1', 'AKM322');
  const lists = [];
  const midi = createMidiInput({ onDevices: (devices) => lists.push(devices) });
  midi.useAccess(fake.access);
  fake.access.onstatechange({});
  assert.equal(lists.length, 1);
  fake.addInput('in-2', 'Other');
  assert.equal(lists.length, 2);
  assert.equal(lists[1].length, 2);
});

test('stop lets go of every input', () => {
  const fake = createFakeAccess();
  const keyboard = fake.addInput('in-1', 'AKM322');
  const notes = [];
  const gone = [];
  const midi = createMidiInput({ onNote: (note) => notes.push(note), onInputGone: (id) => gone.push(id) });
  midi.useAccess(fake.access);
  midi.stop();
  keyboard.send([0x90, 60, 90], 1);
  assert.equal(notes.length, 0);
  assert.deepEqual(gone, ['in-1']);
  assert.equal(fake.access.onstatechange, null);
  assert.equal(keyboard.input.onmidimessage, null);
});

test('held notes: pressing twice hands back the earlier info', () => {
  const held = createHeldNotes();
  assert.equal(held.press('a|1|60', 'first'), null);
  assert.equal(held.press('a|1|60', 'second'), 'first');
  assert.equal(held.size, 1);
  assert.equal(held.release('a|1|60'), 'second');
  assert.equal(held.release('a|1|60'), null);
  assert.equal(held.size, 0);
});

test('held notes: one input is let go without touching another', () => {
  const held = createHeldNotes();
  held.press('a|1|60', 1);
  held.press('a|2|61', 2);
  held.press('a|b|1|62', 3);  // an input id holding a '|'
  held.press('ab|1|63', 4);
  assert.deepEqual(held.releaseInput('a'), [1, 2]);
  assert.deepEqual(held.keys(), ['a|b|1|62', 'ab|1|63']);
  assert.deepEqual(held.releaseInput('a|b'), [3]);
  assert.deepEqual(held.releaseAll(), [4]);
  assert.equal(held.size, 0);
});
