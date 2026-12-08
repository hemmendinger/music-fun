// @ts-check
// The kitten stage: drifting, bouncing, and lighting up for held keys. Run with
//   python tools/run_tests.py --only kitten --shots .shots/kittens

import { test, assert, shot } from '../harness.js';
import { createKittenStage } from '../../app/kittens/kittenStage.js';

const T0 = 10000;
const F4 = 65;
const G4 = 67;

function makeStage() {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const stage = createKittenStage(canvas);
  stage.setKeys({ low: 41, high: 72 });
  return { canvas, stage };
}

const byNote = (views, note) => views.find((v) => v.note === note);

test('one kitten for each of the 32 keys, all on the stage and apart', () => {
  const { stage } = makeStage();
  const views = stage.peek(T0);
  assert.equal(views.length, 32);
  assert.deepEqual(views.map((v) => v.note), [...Array(32).keys()].map((i) => 41 + i));
  for (const v of views) {
    assert.ok(v.x > 0 && v.x < 1280 && v.y > 0 && v.y < 720, 'kitten ' + v.note + ' starts on the stage');
  }
  for (let i = 0; i < views.length; i++) {
    for (let j = i + 1; j < views.length; j++) {
      const gap = Math.hypot(views[i].x - views[j].x, views[i].y - views[j].y);
      assert.ok(gap >= (views[i].size + views[j].size) * 0.9 - 0.01, 'kittens ' + views[i].note + ' and ' + views[j].note + ' start apart');
    }
  }
});

test('kittens vary in size, but only somewhat', () => {
  const { stage } = makeStage();
  const sizes = stage.peek(T0).map((v) => v.size);
  const smallest = Math.min(...sizes);
  const biggest = Math.max(...sizes);
  assert.ok(biggest / smallest > 1.2, 'some are clearly bigger: ' + smallest + ' to ' + biggest);
  assert.ok(biggest / smallest < 1.6, 'none dwarfs another: ' + smallest + ' to ' + biggest);
});

test('they drift slowly, in different directions, and stay on the stage', () => {
  const { stage } = makeStage();
  const before = stage.peek(T0);
  let bumps = 0;
  let last = before;
  for (let t = T0 + 500; t <= T0 + 60000; t += 500) {
    const now = stage.peek(t);
    now.forEach((v, i) => {
      assert.ok(v.x >= v.size * 0.9 - 0.01 && v.x <= 1280 - v.size * 0.9 + 0.01, 'kitten ' + v.note + ' is inside left and right');
      assert.ok(v.y >= v.size * 0.9 - 0.01 && v.y <= 720 - v.size * 0.9 + 0.01, 'kitten ' + v.note + ' is inside top and bottom');
      // Half a second at the top speed is 12 units; a bump can add a little.
      const moved = Math.hypot(v.x - last[i].x, v.y - last[i].y);
      assert.ok(moved < 30, 'kitten ' + v.note + ' moves slowly: ' + moved);
      if (v.speed > 24.5) bumps++;
    });
    for (let i = 0; i < now.length; i++) {
      for (let j = i + 1; j < now.length; j++) {
        const gap = Math.hypot(now[i].x - now[j].x, now[i].y - now[j].y);
        assert.ok(gap >= (now[i].size + now[j].size) * 0.9 - 0.5, 'kittens ' + now[i].note + ' and ' + now[j].note + ' do not pass through each other');
      }
    }
    last = now;
  }
  const after = stage.peek(T0 + 60000);
  const moved = after.filter((v, i) => Math.hypot(v.x - before[i].x, v.y - before[i].y) > 20).length;
  assert.ok(moved >= 28, 'nearly every kitten has gone somewhere in a minute: ' + moved);
  const headings = new Set(after.map((v, i) => Math.round(Math.atan2(v.y - before[i].y, v.x - before[i].x) * 4 / Math.PI)));
  assert.ok(headings.size >= 6, 'they went in many directions: ' + headings.size);
  assert.ok(bumps > 0, 'some kittens bumped and bounced');
});

test('the same calls at the same times give the same drifting', () => {
  const a = makeStage().stage;
  const b = makeStage().stage;
  a.peek(T0);
  b.peek(T0);
  // One is asked often, the other once: the result must not depend on that.
  for (let t = T0 + 16; t < T0 + 20000; t += 16) a.peek(t);
  const viewsA = a.peek(T0 + 20000);
  const viewsB = b.peek(T0 + 20000);
  viewsA.forEach((v, i) => {
    assert.near(v.x, viewsB[i].x, 1e-9, 'x of kitten ' + v.note);
    assert.near(v.y, viewsB[i].y, 1e-9, 'y of kitten ' + v.note);
  });
});

test('holding F4 and G4 lights exactly those two kittens, for as long as they are held', () => {
  const { canvas, stage } = makeStage();
  stage.draw(T0);
  shot('kitten-stage-rest', canvas);
  stage.press(F4, T0 + 100);
  stage.press(G4, T0 + 100);
  let views = stage.peek(T0 + 90);
  assert.ok(views.every((v) => v.glow === 0 && !v.held), 'nothing is lit before the keys go down');

  views = stage.peek(T0 + 600);
  for (const v of views) {
    if (v.note === F4 || v.note === G4) {
      assert.ok(v.held, 'kitten ' + v.note + ' is held');
      assert.ok(v.glow > 0.99, 'kitten ' + v.note + ' is fully lit: ' + v.glow);
    } else {
      assert.equal(v.glow, 0, 'kitten ' + v.note + ' stays unlit');
      assert.equal(v.tail, 0, 'the tail of kitten ' + v.note + ' stays curled');
    }
  }
  stage.draw(T0 + 600);
  shot('kitten-stage-f4-g4-held', canvas);

  // Still lit after a long hold.
  views = stage.peek(T0 + 8000);
  assert.ok(byNote(views, F4).glow > 0.99 && byNote(views, G4).glow > 0.99, 'still lit after eight seconds');

  stage.release(F4, T0 + 8000);
  views = stage.peek(T0 + 9500);
  assert.ok(byNote(views, F4).glow < 0.01, 'F4 has gone out: ' + byNote(views, F4).glow);
  assert.ok(byNote(views, F4).tail < 0.01, 'the tail of F4 has curled back');
  assert.ok(byNote(views, G4).glow > 0.99, 'G4 is still lit');
});

test('the tail jolts out past straight the moment the key goes down, then settles', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  stage.press(F4, T0);
  const at = (ms) => byNote(stage.peek(T0 + ms), F4).tail;
  assert.ok(at(50) > 0.9, 'nearly straight within a twentieth of a second: ' + at(50));
  assert.ok(at(95) > 1.15, 'it shoots past straight: ' + at(95));
  assert.near(at(1500), 1, 0.01, 'and settles straight out while the key is held');
});

test('a second press on a lit kitten jolts its tail again', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  stage.press(F4, T0);
  stage.press(F4 + 12, T0 + 2000);
  const tail = byNote(stage.peek(T0 + 2010), F4).tail;
  assert.ok(tail < 0.95, 'the tail starts a new jolt: ' + tail);
  assert.ok(byNote(stage.peek(T0 + 2095), F4).tail > 1.05, 'and shoots out again');
});

test('a key from outside the keyboard lights the kitten with the same note name', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  stage.press(F4 + 24, T0);       // F6, two octaves above the keyboard
  stage.press(G4 - 36, T0);       // G1, below the keyboard
  let views = stage.peek(T0 + 500);
  const lit = views.filter((v) => v.glow > 0.5).map((v) => v.note);
  assert.deepEqual(lit, [43, F4], 'F6 lights an F kitten and G1 a G kitten');
  // The kitten stays lit until every key that lit it is let go.
  stage.press(F4, T0 + 600);
  stage.release(F4 + 24, T0 + 700);
  views = stage.peek(T0 + 1500);
  assert.ok(byNote(views, F4).glow > 0.99, 'still held by F4 itself');
  stage.release(F4, T0 + 1600);
  assert.ok(byNote(stage.peek(T0 + 3000), F4).glow < 0.01, 'out once both are let go');
});

test('a note the page plays by itself lights its kitten for as long as it sounds', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  stage.autoNote('repeat', 'bass', F4, T0 + 1000, 400);
  const glow = (ms) => byNote(stage.peek(T0 + ms), F4).glow;
  assert.equal(glow(900), 0, 'not before it begins');
  assert.ok(glow(1300) > 0.99, 'lit while it sounds: ' + glow(1300));
  assert.ok(byNote(stage.peek(T0 + 1300), F4).tail > 0.9, 'and its tail is out');
  assert.ok(glow(2600) < 0.01, 'out after it ends: ' + glow(2600));
  assert.ok(stage.peek(T0 + 1300).every((v) => v.note === F4 || v.glow === 0), 'no other kitten lit');
});

test('a whole preview handed over at once lights each kitten at its own time', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  // Notes many seconds ahead keep their times.
  [60, 62, 64, 65].forEach((note, i) => stage.autoNote('preview', 'lead', note, T0 + 5000 + i * 3000, 1000));
  const lit = (ms) => stage.peek(T0 + ms).filter((v) => v.glow > 0.5).map((v) => v.note);
  assert.deepEqual(lit(4000), []);
  assert.deepEqual(lit(5500), [60]);
  assert.deepEqual(lit(8500), [62]);
  assert.deepEqual(lit(14500), [65]);
  assert.deepEqual(lit(17000), []);
});

test('a held key and a played note on the same kitten: it stays lit until both are over', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  stage.press(F4, T0);
  stage.autoNote('repeat', 'bass', F4, T0 + 100, 300);
  stage.autoNote('repeat', 'bass', F4, T0 + 200, 2000);
  assert.ok(byNote(stage.peek(T0 + 1000), F4).glow > 0.99, 'lit by all three');
  stage.release(F4, T0 + 1000);
  assert.ok(byNote(stage.peek(T0 + 2000), F4).glow > 0.99, 'the longer played note still lights it');
  assert.ok(byNote(stage.peek(T0 + 3500), F4).glow < 0.01, 'out when that ends too');
});

test('cut notes: those still to come never light, and those sounding stop only when asked', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  stage.autoNote('repeat', 'bass', 60, T0 + 100, 2000);     // sounding at the cut
  stage.autoNote('repeat', 'bass', 62, T0 + 1500, 500);     // still to come
  stage.autoNote('repeat', 'lead', 64, T0 + 1500, 500);     // another group
  stage.autoNote('preview', 'bass', 65, T0 + 1500, 500);    // another kind
  stage.press(67, T0 + 100);                                // a held key is nobody's to cut
  stage.peek(T0 + 1000);
  stage.autoCut('repeat', 'bass', T0 + 1000, false);
  const lit = (ms) => stage.peek(T0 + ms).filter((v) => v.glow > 0.5).map((v) => v.note);
  assert.deepEqual(lit(1700), [60, 64, 65, 67], 'the bass note still to come is gone; the sounding one rings on');
  assert.deepEqual(lit(3000), [67]);

  stage.autoNote('preview', 'bass', 60, T0 + 3000, 5000);
  stage.autoNote('repeat', 'lead', 62, T0 + 3000, 5000);
  stage.peek(T0 + 4000);
  stage.autoCut('preview', null, T0 + 4000, true);
  assert.deepEqual(lit(5000), [62, 67], 'the sounding preview note went out at the cut');
  stage.autoCut(null, null, T0 + 5000, true);
  assert.deepEqual(lit(6000), [67], 'cutting everything leaves only the held key');
});

test('letting go of everything puts every kitten out', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  for (let note = 41; note <= 72; note++) stage.press(note, T0);
  stage.autoNote('repeat', 'bass', F4, T0, 60000);
  stage.autoNote('repeat', 'bass', G4, T0 + 1000, 60000);
  assert.ok(stage.peek(T0 + 500).every((v) => v.glow > 0.99), 'all lit');
  stage.releaseAll(T0 + 500);
  const views = stage.peek(T0 + 2500);
  assert.ok(views.every((v) => !v.held && v.glow < 0.01), 'all out');
});

test('a release for a key that was never pressed changes nothing', () => {
  const { stage } = makeStage();
  stage.peek(T0);
  stage.release(F4, T0);
  assert.ok(stage.peek(T0 + 100).every((v) => v.glow === 0 && !v.held));
});

test('the kitten stage after a minute, with a chord held', () => {
  const { canvas, stage } = makeStage();
  stage.draw(T0);
  for (const note of [48, 52, 55, 60]) stage.press(note, T0 + 59000);
  stage.draw(T0 + 60000);
  shot('kitten-stage-after-a-minute', canvas);
});
