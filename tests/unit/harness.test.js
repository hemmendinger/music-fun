// @ts-check
// Checks the test runner's own checks, so a broken runner cannot hide broken code.

import { test, assert, shot, takenShots } from '../harness.js';

function fails(fn) {
  try {
    fn();
  } catch (err) {
    return true;
  }
  return false;
}

test('equal accepts the same value and rejects a different one', () => {
  assert.equal(2, 2);
  assert.equal(NaN, NaN);
  assert.equal(0, -0);
  assert.ok(fails(() => assert.equal(2, 3)));
  assert.ok(fails(() => assert.equal('2', 2)));
});

test('deepEqual compares contents all the way down', () => {
  assert.deepEqual({ a: [1, { b: 2 }], c: 'x' }, { c: 'x', a: [1, { b: 2 }] });
  assert.deepEqual(new Map([[1, { a: 2 }]]), new Map([[1, { a: 2 }]]));
  assert.deepEqual(new Set([1, 2]), new Set([2, 1]));
  assert.deepEqual(new Float32Array([1, 2]), new Float32Array([1, 2]));
  assert.ok(fails(() => assert.deepEqual({ a: 1 }, { a: 1, b: undefined })));
  assert.ok(fails(() => assert.deepEqual([1, 2], [1, 2, 3])));
  assert.ok(fails(() => assert.deepEqual([1, 2], { 0: 1, 1: 2 })));
  assert.ok(fails(() => assert.deepEqual(new Float32Array([1, 2]), new Float32Array([1, 3]))));
});

test('near allows a tolerance and no more', () => {
  assert.near(1.004, 1, 0.01);
  assert.ok(fails(() => assert.near(1.02, 1, 0.01)));
  assert.ok(fails(() => assert.near(NaN, 1, 0.01)));
});

test('ok and throws', () => {
  assert.ok(1);
  assert.ok(fails(() => assert.ok(0)));
  assert.throws(() => { throw new Error('boom'); });
  assert.ok(fails(() => assert.throws(() => {})));
});

test('a test may be async', async () => {
  const value = await new Promise((resolve) => setTimeout(() => resolve(7), 5));
  assert.equal(value, 7);
});

test('a picture of a canvas is kept as it was when taken', () => {
  const canvas = document.createElement('canvas');
  canvas.width = 40;
  canvas.height = 20;
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  context.fillStyle = '#6fdc8c';
  context.fillRect(0, 0, 40, 20);
  shot('harness-green-box', canvas);
  context.clearRect(0, 0, 40, 20);

  const kept = takenShots().find((picture) => picture.name === 'harness-green-box');
  assert.ok(kept, 'the picture was kept');
  const pixel = /** @type {CanvasRenderingContext2D} */ (kept.canvas.getContext('2d')).getImageData(5, 5, 1, 1).data;
  assert.deepEqual([pixel[0], pixel[1], pixel[2], pixel[3]], [0x6f, 0xdc, 0x8c, 255]);
  assert.ok(fails(() => shot('Not A Good Name', canvas)));
});
