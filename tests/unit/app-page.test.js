// @ts-check
// The whole page: index.html in a frame, with a fake MIDI keyboard put in
// place of Chrome's before Start is clicked. Keys go in through the fake
// input, and the test reads what the page shows. It plays the example song,
// chosen in the song chooser, so it does not depend on any private song.

import { test, assert, shot } from '../harness.js';
import { createFakeAccess } from '../../app/core/fake-midi.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until `check` is true, or fails with `what`. */
async function until(check, what, ms = 3000) {
  const start = performance.now();
  while (!check()) {
    if (performance.now() - start > ms) throw new Error('waited ' + ms + ' ms for ' + what);
    await wait(20);
  }
}

async function openPage() {
  const frame = document.createElement('iframe');
  frame.style.width = '1600px';
  frame.style.height = '1000px';
  frame.style.position = 'absolute';
  frame.style.left = '-2000px';
  document.body.append(frame);
  await new Promise((resolve, reject) => {
    frame.addEventListener('load', resolve, { once: true });
    frame.addEventListener('error', reject, { once: true });
    frame.src = '/index.html';
  });
  const win = /** @type {Window & typeof globalThis} */ (frame.contentWindow);
  /** @type {string[]} */
  const errors = [];
  win.addEventListener('error', (event) => errors.push(event.message));
  win.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
  for (const level of /** @type {const} */ (['error', 'warn'])) {
    const original = win.console[level].bind(win.console);
    win.console[level] = (...args) => {
      errors.push(level + ': ' + args.join(' '));
      original(...args);
    };
  }
  await until(() => win.document.body.dataset.ready === 'true', 'the songs to load', 8000);
  return { frame, win, doc: win.document, errors };
}

test('the whole page: Start, keys from a fake keyboard, the prompts, the repeat, and Stop everything', async () => {
  const { frame, win, doc, errors } = await openPage();
  try {
    const $ = (selector) => /** @type {HTMLElement} */ (doc.querySelector(selector));
    const prompt = () => $('.prompt').textContent;
    const status = () => $('#status .status-main').textContent;
    const pressed = () => /** @type {HTMLElement} */ (doc.querySelector('button.group[aria-pressed="true"] .group-name')).textContent;
    const nextBox = () => [...doc.querySelectorAll('.box')].findIndex((box) => box.classList.contains('next'));
    const key = (code) => doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));

    // Before Start
    assert.equal(status(), 'Click Start to turn on the sound and listen for your keyboard.');
    assert.equal(prompt(), 'Click Start, at the top right, or press Space, to turn on the sound.');
    assert.ok(/** @type {HTMLButtonElement} */ ($('.act-preview')).disabled, 'Preview waits for Start');
    const canvas = /** @type {HTMLCanvasElement} */ ($('#stage'));
    assert.ok(Math.abs(canvas.width / canvas.height - 16 / 9) < 0.01, 'the stage is 16:9');

    // Choose the example song.
    const chooser = /** @type {HTMLSelectElement} */ ($('#song'));
    assert.ok([...chooser.options].some((option) => option.value === 'example'), 'the example song is offered');
    chooser.value = 'example';
    chooser.dispatchEvent(new win.Event('change'));
    await wait(300);
    assert.deepEqual([...doc.querySelectorAll('button.group .group-name')].map((n) => n.textContent),
      ['Giraffe athletes', 'Cat swimmers', 'Jackal mummies', 'Dino skeletons', 'Parrot robots']);
    assert.equal($('.part-heading').textContent, 'Giraffe athletes · Bass · Part A');

    // A fake keyboard in place of Chrome's MIDI, then Start.
    const fake = createFakeAccess();
    const keyboard = fake.addInput('akm', 'AKM322');
    Object.defineProperty(win.navigator, 'requestMIDIAccess', { configurable: true, value: () => Promise.resolve(fake.access) });
    $('#start').click();
    await until(() => status() === 'Ready. Play AKM322.', 'the ready status, got "' + status() + '"');
    assert.equal($('#start').textContent, 'Running');
    assert.ok(/** @type {HTMLButtonElement} */ ($('#start')).disabled);
    await until(() => prompt() === 'Press the lit key: A2.', 'the first prompt, got "' + prompt() + '"');
    assert.equal(win.musicFun.audio().state, 'running');

    const send = (bytes) => keyboard.send(bytes, win.performance.now());
    const play = async (note) => {
      send([0x90, note, 100]);
      await wait(15);
      send([0x80, note, 0]);
      await wait(60);
    };

    // A number key, then the keyboard's button (controller 105), change the group.
    key('Digit2');
    await until(() => pressed() === 'Cat swimmers', 'the number key to choose group 2');
    assert.equal(prompt(), 'Press the lit key: E4.');
    send([0xB0, 105, 127]);
    send([0xB0, 105, 0]);
    await until(() => pressed() === 'Jackal mummies', 'controller 105 to choose the next group');
    key('Digit1');
    await until(() => pressed() === 'Giraffe athletes', 'back to group 1');

    // The next key advances as the part is played.
    assert.equal(nextBox(), 0);
    assert.ok(doc.querySelector('.key.lit[data-note="45"]'), 'A2 is lit on the keyboard picture');
    await play(45);
    await until(() => nextBox() === 1, 'the second box to be next');
    await play(45);
    await until(() => prompt() === 'Press the lit key: C3.', 'the third prompt, got "' + prompt() + '"');
    assert.ok(doc.querySelector('.key.lit[data-note="48"]'));

    // A wrong key.
    await play(50);
    await until(() => prompt() === 'Not D3. Press the lit key: C3.', 'the wrong-key prompt, got "' + prompt() + '"');
    assert.equal($('.prompt').dataset.tone, 'wrong');
    assert.equal(nextBox(), 2, 'a wrong key does not move on');

    // The rest of the part: then it repeats by itself.
    for (const note of [48, 52, 43, 43, 47, 48]) await play(note);
    await until(() => prompt() === 'That was the whole part. It now repeats by itself. Play it through again to stop it.',
      'the repeat prompt, got "' + prompt() + '"');
    const first = /** @type {HTMLElement} */ (doc.querySelector('button.group[data-group="bass"]'));
    assert.ok(first.classList.contains('repeating'));
    assert.equal(first.querySelector('.group-state')?.textContent, 'Repeating');
    await until(() => /^Bar \d+ · Beat \d$/.test(String($('.clock-text').textContent)), 'the clock to run');
    await until(() => doc.querySelectorAll('.box.playing').length === 1, 'the box being repeated to be marked');
    await until(() => doc.querySelectorAll('.key.sounding').length === 1, 'the key being repeated to be outlined');
    await wait(400);
    shot('app-page-repeating', canvas);

    // Stop everything.
    $('#stop').click();
    await until(() => !first.classList.contains('repeating'), 'the repeat to stop');
    await until(() => $('.clock-text').textContent === 'Stopped: nothing is repeating', 'the clock to stop');
    assert.equal(prompt(), 'The repeat has stopped. Play the part through to start it again. Press the lit key: A2.');

    // A group with nothing to play.
    key('Digit4');
    await until(() => pressed() === 'Dino skeletons', 'group 4');
    key('BracketRight');
    await until(() => prompt() === 'This group has nothing to play in Part B. Any key moves the dancers.', 'the resting prompt, got "' + prompt() + '"');

    // The sound going to sleep, and Start waking it.
    await win.musicFun.audio().suspend();
    await until(() => status() === 'The sound went to sleep.', 'the asleep status, got "' + status() + '"');
    assert.equal($('#start').textContent, 'Start');
    $('#start').click();
    await until(() => win.musicFun.audio().state === 'running', 'the sound to wake');
    await until(() => status() === 'Ready. Play AKM322.', 'the ready status again');

    // Unplugging is noticed.
    keyboard.disconnect();
    await until(() => status() === 'Sound is on, but no MIDI device is connected.', 'the unplugged status');
    assert.equal(JSON.stringify(win.musicFun.session().faults()), '[]', 'the session had no faults');
    assert.deepEqual(errors, [], 'nothing went wrong on the page');
  } finally {
    frame.remove();
  }
});

test('the whole page: choosing Kittens shows the kitten stage, and held keys light their kittens', async () => {
  const { frame, win, doc, errors } = await openPage();
  try {
    const $ = (selector) => /** @type {HTMLElement} */ (doc.querySelector(selector));
    const status = () => $('#status .status-main').textContent;
    const lit = () => win.musicFun.kittens.peek(win.performance.now()).filter((v) => v.glow > 0.5).map((v) => v.note);
    const choice = /** @type {HTMLSelectElement} */ ($('#stageChoice'));

    // The dancers are on show first; the chooser sits right beside the status.
    assert.equal(choice.value, 'dancers');
    assert.equal($('#stage').hidden, false);
    assert.equal($('#kittenStage').hidden, true);
    assert.equal($('#status').nextElementSibling, choice.parentElement);
    assert.ok($('#status').getBoundingClientRect().right < choice.getBoundingClientRect().left, 'the status ends before the chooser');
    assert.ok($('#status').getBoundingClientRect().width < 700, 'the status is only as wide as its words');

    choice.value = 'kittens';
    choice.dispatchEvent(new win.Event('change'));
    assert.equal($('#stage').hidden, true);
    assert.equal($('#kittenStage').hidden, false);
    assert.ok($('#kittenStage').getBoundingClientRect().width > 300, 'the kitten stage takes the dancers\' place');
    assert.equal(win.musicFun.kittens.peek(win.performance.now()).length, 32, 'a kitten for each key');

    const fake = createFakeAccess();
    const keyboard = fake.addInput('akm', 'AKM322');
    Object.defineProperty(win.navigator, 'requestMIDIAccess', { configurable: true, value: () => Promise.resolve(fake.access) });
    $('#start').click();
    await until(() => status() === 'Ready. Play AKM322.', 'the ready status, got "' + status() + '"');

    // Free play: the page asks for no key, and calls none wrong.
    const prompt = () => $('.prompt').textContent;
    await until(() => prompt() === 'Free play. Press any keys you like: none is wrong.', 'the free play prompt, got "' + prompt() + '"');
    assert.equal(/** @type {HTMLElement} */ ($('.boxes')).hidden, true, 'the part, key by key, is put away');
    assert.equal(doc.querySelectorAll('.key.lit').length, 0, 'no key is lit as the one to press');

    // F4 and G4 held: exactly their two kittens glow, for as long as they are held.
    keyboard.send([0x90, 65, 90], win.performance.now());
    keyboard.send([0x90, 67, 90], win.performance.now());
    await until(() => lit().join() === '65,67', 'the F4 and G4 kittens to light, got ' + lit());
    await wait(400);
    assert.equal(lit().join(), '65,67', 'still lit while held');
    win.musicFun.kittens.draw(win.performance.now());
    shot('page-kitten-stage', /** @type {HTMLCanvasElement} */ ($('#kittenStage')));
    assert.equal(prompt(), 'Free play. Press any keys you like: none is wrong.', 'keys the part does not have are not called wrong');
    assert.equal(doc.querySelectorAll('.key.wrong').length, 0);
    keyboard.send([0x80, 65, 0], win.performance.now());
    await until(() => lit().join() === '67', 'the F4 kitten to go out, got ' + lit());

    // Esc stops everything, the kittens too.
    doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true }));
    await until(() => lit().length === 0, 'Esc to put the kittens out');
    keyboard.send([0x80, 67, 0], win.performance.now());

    // An unplugged keyboard cannot leave a kitten lit.
    keyboard.send([0x90, 60, 90], win.performance.now());
    await until(() => lit().join() === '60', 'the C4 kitten to light');
    keyboard.disconnect();
    await until(() => lit().length === 0, 'unplugging to put the kitten out');

    // A part set to repeat lights its kittens by itself, with no key held.
    const song = /** @type {HTMLSelectElement} */ ($('#song'));
    song.value = 'example';
    song.dispatchEvent(new win.Event('change'));
    await wait(300);
    /** @type {HTMLElement} */ ($('.act-repeat')).click();
    const seen = new Set();
    await until(() => {
      for (const note of lit()) seen.add(note);
      return seen.size >= 3;
    }, 'the repeating part to light several kittens in turn, saw ' + [...seen], 6000);
    $('#stop').click();
    await until(() => lit().length === 0, 'Stop everything to put the kittens out');
    await wait(700);
    assert.equal(lit().length, 0, 'and none lights again once the repeat has stopped');

    // Back to the dancers.
    choice.value = 'dancers';
    choice.dispatchEvent(new win.Event('change'));
    assert.equal($('#stage').hidden, false);
    assert.equal($('#kittenStage').hidden, true);
    assert.equal(JSON.stringify(win.musicFun.session().faults()), '[]', 'the session had no faults');
    assert.deepEqual(errors, [], 'nothing went wrong on the page');
  } finally {
    // The choice is kept between visits; the other tests expect the dancers.
    try { win.localStorage.removeItem('music-fun.stage'); } catch (err) { /* nothing was kept */ }
    frame.remove();
  }
});

test('the whole page: MIDI blocked by Chrome is explained, and sound still starts', async () => {
  const { frame, win, doc, errors } = await openPage();
  try {
    const err = new win.DOMException('denied', 'NotAllowedError');
    Object.defineProperty(win.navigator, 'requestMIDIAccess', { configurable: true, value: () => Promise.reject(err) });
    /** @type {HTMLElement} */ (doc.querySelector('#start')).click();
    await until(() => doc.querySelector('#status .status-main')?.textContent === 'Chrome is blocking MIDI for this page.', 'the blocked status');
    const help = /** @type {HTMLElement} */ (doc.querySelector('#help'));
    assert.equal(help.hidden, false);
    assert.ok(String(help.textContent).includes('set MIDI devices to Allow'));
    assert.equal(doc.querySelector('#start')?.textContent, 'Try MIDI again');
    assert.equal(win.musicFun.audio().state, 'running');
    await until(() => !/** @type {HTMLButtonElement} */ (doc.querySelector('.act-preview')).disabled, 'Preview to work without MIDI');
    assert.deepEqual(errors, []);

    // The same tab opening the page again starts afresh.
    win.location.reload();
    await wait(100);
    const again = /** @type {Window & typeof globalThis} */ (frame.contentWindow);
    await until(() => again.document.body && again.document.body.dataset.ready === 'true', 'the page to open again', 8000);
    assert.equal(again.document.querySelector('#status .status-main')?.textContent, 'Click Start to turn on the sound and listen for your keyboard.');
    assert.equal(again.document.querySelector('#start')?.textContent, 'Start');
  } finally {
    frame.remove();
  }
});
