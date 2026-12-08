// @ts-check
import { test, assert } from '../harness.js';
import { startTicker } from '../../app/ui/ticker.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('the ticker calls at a steady pace and stops when told', async () => {
  let calls = 0;
  const stop = startTicker(() => { calls++; }, 10);
  await wait(200);
  assert.ok(calls >= 8, 'called about every 10 thousandths of a second, got ' + calls + ' calls in 200');
  stop();
  await wait(30);
  const after = calls;
  await wait(80);
  assert.equal(calls, after, 'no calls after stopping');
  stop();
});

test('without workers the ticker falls back to the page\u2019s own timer', async () => {
  const RealWorker = window.Worker;
  /** @type {any} */ (window).Worker = function () { throw new Error('no workers here'); };
  let calls = 0;
  let stop = () => {};
  try {
    stop = startTicker(() => { calls++; }, 10);
  } finally {
    window.Worker = RealWorker;
  }
  await wait(120);
  stop();
  assert.ok(calls >= 4, 'still called, got ' + calls);
});
