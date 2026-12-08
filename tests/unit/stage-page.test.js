// @ts-check
// Loads tools/stage-check.html in a frame, presses every button, and checks
// that the page runs without errors and draws the stage.

import { test, assert, shot } from '../harness.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function openPage() {
  const frame = document.createElement('iframe');
  frame.style.width = '1300px';
  frame.style.height = '900px';
  frame.style.position = 'absolute';
  frame.style.left = '-2000px';
  document.body.append(frame);
  await new Promise((resolve, reject) => {
    frame.addEventListener('load', resolve, { once: true });
    frame.addEventListener('error', reject, { once: true });
    frame.src = '/tools/stage-check.html';
  });
  const win = /** @type {Window & typeof globalThis} */ (frame.contentWindow);
  const errors = [];
  win.addEventListener('error', (event) => errors.push(event.message));
  win.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
  // Let the module script run and draw a few frames
  for (let i = 0; i < 40 && !win.document.getElementById('chosenName')?.textContent; i++) await wait(25);
  await wait(200);
  return { frame, win, doc: win.document, errors };
}

test('the stage check page runs and every button works', async () => {
  const { frame, doc, errors } = await openPage();
  try {
    assert.equal(doc.getElementById('chosenName')?.textContent, 'Cat swimmers', 'the page script ran');
    const buttons = [...doc.querySelectorAll('button')];
    assert.ok(buttons.length >= 30, 'buttons on the page: ' + buttons.length);
    for (const b of buttons) {
      if (b.id === 'reset') continue;
      /** @type {HTMLButtonElement} */ (b).click();
      await wait(30);
    }
    await wait(400);
    const canvas = /** @type {HTMLCanvasElement} */ (doc.getElementById('stage'));
    assert.ok(canvas.width > 0 && Math.abs(canvas.width / canvas.height - 16 / 9) < 0.01, 'canvas fitted to 16:9, ' + canvas.width + ' by ' + canvas.height);
    shot('stage-page-after-buttons', canvas);
    // The finale button was pressed once; press it again and start over
    /** @type {HTMLButtonElement} */ (doc.getElementById('finale')).click();
    /** @type {HTMLButtonElement} */ (doc.getElementById('beat')).click();
    /** @type {HTMLButtonElement} */ (doc.getElementById('auto')).click();
    /** @type {HTMLButtonElement} */ (doc.getElementById('reset')).click();
    await wait(100);
    assert.deepEqual(errors, [], 'errors on the page');
  } finally {
    frame.remove();
  }
});
