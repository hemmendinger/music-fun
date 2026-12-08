// @ts-check
// Pictures of the kittens, to judge their look. Run with
//   python tools/run_tests.py --only kitten --shots .shots/kittens
// and look at the saved pictures.

import { test, assert, shot } from '../harness.js';
import { drawKitten, drawGlow } from '../../app/kittens/kitten.js';
import { makeLooks, COATS, POSES, PATTERNS } from '../../app/kittens/looks.js';

const BG = '#0f1115';

function sheet(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

/** How many pixels in a box are clearly not background. */
function inked(ctx, x, y, w, h) {
  const data = ctx.getImageData(x, y, w, h).data;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 140) count++;
  return count;
}

test('32 looks: every coat once in each pose', () => {
  const looks = makeLooks(32);
  assert.equal(looks.length, 32);
  const seen = new Set(looks.map((look) => look.coat + ' ' + look.pose));
  assert.equal(seen.size, COATS.length * POSES.length, 'no two kittens share a coat and a pose');
  for (const look of looks) {
    assert.ok(PATTERNS.includes(look.pattern), 'a known pattern');
    assert.ok(look.size >= 0.8 && look.size <= 1.2, 'size varies only somewhat: ' + look.size);
  }
});

test('the looks are the same every time', () => {
  assert.deepEqual(makeLooks(32), makeLooks(32));
});

test('all 32 kittens at rest, drawn large', () => {
  const looks = makeLooks(32);
  const { canvas, ctx } = sheet(1600, 800);
  looks.forEach((look, i) => {
    const frame = { x: 100 + (i % 8) * 200, y: 100 + Math.floor(i / 8) * 200, size: 78 * look.size, tilt: 0, glow: 0, tail: 0, t: 0 };
    drawKitten(ctx, look, frame);
    assert.ok(inked(ctx, frame.x - 60, frame.y - 60, 120, 120) > 3000, 'kitten ' + i + ' is drawn');
  });
  shot('kittens-all-rest', canvas);
});

test('all 32 kittens lit, tails jolted out', () => {
  const looks = makeLooks(32);
  const { canvas, ctx } = sheet(1600, 800);
  const frames = looks.map((look, i) => ({
    x: 100 + (i % 8) * 200, y: 100 + Math.floor(i / 8) * 200, size: 60 * look.size, tilt: 0, glow: 1, tail: 1, t: 0
  }));
  looks.forEach((look, i) => drawGlow(ctx, look, frames[i]));
  looks.forEach((look, i) => drawKitten(ctx, look, frames[i]));
  shot('kittens-all-lit', canvas);
});

test('close up: both poses, at rest and lit', () => {
  const looks = makeLooks(32);
  const belly = /** @type {import('../../app/kittens/looks.js').KittenLook} */ (looks.find((look) => look.pose === 'belly' && look.pattern === 'stripes'));
  const paws = /** @type {import('../../app/kittens/looks.js').KittenLook} */ (looks.find((look) => look.pose === 'paws' && look.pattern === 'socks'));
  const { canvas, ctx } = sheet(1400, 420);
  const frames = [
    { look: belly, glow: 0, tail: 0 }, { look: belly, glow: 1, tail: 1 },
    { look: paws, glow: 0, tail: 0 }, { look: paws, glow: 1, tail: 1 }
  ].map((entry, i) => ({ ...entry, frame: { x: 175 + i * 350, y: 200, size: 130, tilt: 0, glow: entry.glow, tail: entry.tail, t: 0 } }));
  for (const { look, frame } of frames) drawGlow(ctx, look, frame);
  for (const { look, frame } of frames) drawKitten(ctx, look, frame);
  shot('kittens-close-up', canvas);
});

test('a jolted tail reaches further out than a resting one', () => {
  const look = { ...makeLooks(32)[0], pose: /** @type {'paws'} */ ('paws'), flip: 1 };
  const reach = (tail) => {
    const { ctx } = sheet(400, 300);
    drawKitten(ctx, look, { x: 150, y: 150, size: 50, tilt: 0, glow: 0, tail, t: 0 });
    // The strip to the right of the kitten's circle: only a jolted tail gets there.
    return inked(ctx, 205, 100, 195, 200);
  };
  assert.equal(reach(0), 0, 'the resting tail stays close to the body');
  assert.ok(reach(1) > 100, 'the jolted tail sticks out past the kitten');
});
