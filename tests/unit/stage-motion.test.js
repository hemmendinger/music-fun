// @ts-check
// The stage's arithmetic: where dancers stand, the limits, hops, wraps, calls
// dated in the future, the finale path, and that the same calls give the same picture.

import { test, assert } from '../harness.js';
import { createStage } from '../../app/stage/stage.js';
import {
  laneLimits, makeLayout, laneSpot, STEP_COUNT, STEP_W, CLEARANCE, STAGE_W, STAGE_H
} from '../../app/stage/layout.js';
import {
  createGroupMotion, HOP_MS, WRAP_MS, IDLE_MS, ACTION_MS, BOB_MS, BOB_GAP_MS, actionLength
} from '../../app/stage/motion.js';
import { drawDancer } from '../../app/stage/dancer.js';
import { FIGURES, findFigure } from '../../app/stage/figures/index.js';
import { REACTIONS, ROUTINES } from '../../app/names.js';

const SAMPLE = [
  { id: 'bass',   label: 'Giraffe athletes', instrument: 'bass',   figure: 'giraffeAthlete', color: '#f2a03d' },
  { id: 'keys',   label: 'Cat swimmers',     instrument: 'lead',   figure: 'catSwimmer',     color: '#e0457b' },
  { id: 'drums',  label: 'Jackal mummies',   instrument: 'drums',  figure: 'jackalMummy',    color: '#d8c9a8' },
  { id: 'guitar', label: 'Dino skeletons',   instrument: 'guitar', figure: 'dinoSkeleton',   color: '#9fb4d9' },
  { id: 'voice',  label: 'Parrot robots',    instrument: 'voice',  figure: 'parrotRobot',    color: '#39c5a0' }
];

const T0 = 10000;

function makeStage(groups = SAMPLE) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  // A canvas drawn in software: Chrome's GPU drawing can differ by a few edge
  // pixels between two canvases, which would hide what this file checks.
  canvas.getContext('2d', { willReadFrequently: true });
  const stage = createStage(canvas);
  stage.setGroups(groups);
  return { canvas, stage };
}

function pixels(canvas) {
  return /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).getImageData(0, 0, canvas.width, canvas.height).data;
}

// ---------- Limits and places ----------

test('limits on a lane follow the group size', () => {
  assert.deepEqual(laneLimits(4), { count: 12, min: 3, max: 11, home: 6 });
  assert.deepEqual(laneLimits(1), { count: 12, min: 0, max: 11, home: 4 });
  assert.deepEqual(laneLimits(6), { count: 12, min: 5, max: 11, home: 7 });
  const { stage } = makeStage();
  assert.deepEqual(stage.limits('keys'), { count: 12, min: 3, max: 11, home: 6 });
  const small = makeStage([{ ...SAMPLE[0], size: 2 }]).stage;
  assert.deepEqual(small.limits('bass'), { count: 12, min: 1, max: 11, home: 5 });
  assert.throws(() => stage.limits('nobody'));
});

test('a group stands on consecutive steps, leader on its home step', () => {
  const { stage } = makeStage();
  const layout = makeLayout([4, 4, 4, 4, 4]);
  for (const [lane, g] of SAMPLE.entries()) {
    const frames = stage.peek(g.id, T0);
    assert.equal(frames.length, 4);
    frames.forEach((f, k) => {
      const spot = laneSpot(layout, lane, 6 - k);
      assert.near(f.x, spot.x, 0.001, g.id + ' dancer ' + k + ' x');
      assert.near(f.y, spot.y, 0.001, g.id + ' dancer ' + k + ' y');
      assert.equal(f.lift, 0);
    });
  }
});

test('lanes are parallel staircases, the first group at the bottom, all inside the frame', () => {
  for (let n = 1; n <= 6; n++) {
    const layout = makeLayout(new Array(n).fill(4));
    const a = laneSpot(layout, 0, 0);
    const b = laneSpot(layout, 0, 1);
    assert.near(b.x - a.x, STEP_W, 0.001);
    assert.ok(b.y < a.y, 'steps rise to the right');
    if (n > 1) {
      const above = laneSpot(layout, 1, 0);
      assert.ok(above.y < a.y, 'second lane is above the first');
      // The top step of a lane is still below the bottom step of the lane above it
      assert.ok(laneSpot(layout, 0, STEP_COUNT - 1).y > above.y, 'lanes do not cross, ' + n + ' lanes');
    }
    const topLane = laneSpot(layout, n - 1, STEP_COUNT - 1);
    assert.ok(topLane.y - layout.gap >= 0, 'room above the top lane with ' + n + ' lanes');
    assert.ok(a.y + layout.thick <= STAGE_H, 'front lane inside the frame with ' + n + ' lanes');
  }
  assert.equal(makeLayout([4, 4, 4, 4, 4]).scale, 1);
});

// ---------- Hops ----------

test('a hop starts at the old step, rises, and lands on the new one', () => {
  const { stage } = makeStage();
  const layout = makeLayout([4, 4, 4, 4, 4]);
  stage.step('keys', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0);
  const start = stage.peek('keys', T0);
  assert.near(start[0].x, laneSpot(layout, 1, 6).x, 0.001);
  assert.equal(start[0].lift, 0);
  const mid = stage.peek('keys', T0 + HOP_MS / 2);
  assert.ok(mid[0].x > laneSpot(layout, 1, 6).x && mid[0].x < laneSpot(layout, 1, 7).x, 'between the steps');
  assert.ok(mid[0].lift > 10, 'in the air, got ' + mid[0].lift);
  assert.equal(mid[0].facing, 1);
  const end = stage.peek('keys', T0 + HOP_MS);
  end.forEach((f, k) => {
    assert.near(f.x, laneSpot(layout, 1, 7 - k).x, 0.001);
    assert.near(f.y, laneSpot(layout, 1, 7 - k).y, 0.001);
    assert.equal(f.lift, 0);
  });
});

test('a quick hop is lower, a step down faces left, a hop in place stays put', () => {
  const { stage } = makeStage();
  stage.step('keys', { fromStep: 6, toStep: 5, kind: 'down', quick: true }, T0);
  const mid = stage.peek('keys', T0 + HOP_MS / 2);
  assert.equal(mid[0].facing, -1);
  assert.ok(mid[0].lift > 3 && mid[0].lift < 9, 'quick hop is low, got ' + mid[0].lift);
  stage.step('keys', { fromStep: 5, toStep: 5, kind: 'same', quick: false }, T0 + 500);
  const before = stage.peek('keys', T0 + 499)[0];
  const hop = stage.peek('keys', T0 + 500 + HOP_MS / 2)[0];
  assert.near(hop.x, before.x, 0.001);
  assert.ok(hop.lift > 10);
  assert.equal(hop.facing, -1, 'a hop in place keeps the facing');
});

test('each dancer wraps by itself, off the top step and onto the bottom one', () => {
  const { stage } = makeStage();
  const layout = makeLayout([4, 4, 4, 4, 4]);
  stage.place('keys', 11);
  stage.step('keys', { fromStep: 11, toStep: 3, kind: 'wrap', quick: false }, T0);
  const early = stage.peek('keys', T0 + WRAP_MS * 0.4);
  assert.ok(early[0].x > laneSpot(layout, 1, 11).x, 'leader heading off past the top step');
  assert.ok(early[3].x > laneSpot(layout, 1, 8).x, 'last dancer heading off too');
  const late = stage.peek('keys', T0 + WRAP_MS * 0.6);
  assert.ok(late[0].x < laneSpot(layout, 1, 3).x, 'leader coming on from below the bottom step');
  assert.ok(late[3].x < laneSpot(layout, 1, 0).x, 'last dancer coming on below the bottom step');
  assert.ok(late[0].alpha < 1, 'fading back in');
  const end = stage.peek('keys', T0 + WRAP_MS);
  end.forEach((f, k) => assert.near(f.x, laneSpot(layout, 1, 3 - k).x, 0.001));
  // Walking the loop one step: only the leader goes round
  stage.place('voice', 11);
  stage.step('voice', { fromStep: 11, toStep: 0, kind: 'wrap', quick: false }, T0);
  const ring = stage.peek('voice', T0 + WRAP_MS * 0.4);
  assert.ok(ring[0].x > laneSpot(layout, 4, 11).x, 'leader wraps');
  assert.ok(ring[1].x < laneSpot(layout, 4, 11).x, 'second dancer only moves on to step 11');
  const ringEnd = stage.peek('voice', T0 + WRAP_MS);
  assert.near(ringEnd[0].x, laneSpot(layout, 4, 0).x, 0.001);
  assert.near(ringEnd[1].x, laneSpot(layout, 4, 11).x, 0.001);
});

test('place stands a group on a step at once and forgets its pending calls', () => {
  const { stage } = makeStage();
  const layout = makeLayout([4, 4, 4, 4, 4]);
  stage.step('bass', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0 + 100);
  stage.place('bass', 9);
  const frames = stage.peek('bass', T0 + 500);
  assert.near(frames[0].x, laneSpot(layout, 0, 9).x, 0.001);
  assert.equal(frames[0].lift, 0);
});

test('the group settles into its idle pose after a while without moving', () => {
  const { stage } = makeStage();
  stage.step('voice', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0);
  const posed = stage.peek('voice', T0 + 400)[0].pose;
  const idle = stage.peek('voice', T0 + IDLE_MS + 600)[0].pose;
  assert.near(posed.a1, 90, 1, 'first step pose');
  assert.near(idle.a1, 0, 5, 'idle pose');
});

test('cat swimmers bob their heads on the beat between moves, tails swinging along', () => {
  const cat = FIGURES.catSwimmer;
  const tilt = /** @type {number} */ (cat.bob && cat.bob.head);
  const swing = /** @type {number} */ (cat.bob && cat.bob.tail);
  const spots = [0, 1, 2, 3].map((k) => ({ x: -40 * k, y: 0 }));
  const motion = createGroupMotion(cat, 4);
  motion.place(spots);
  const head = (t, k = 0) => motion.sample(k, t).pose.head;
  /** The furthest the head goes over in a stretch of time. */
  const furthest = (from, to) => {
    let most = 0;
    for (let t = from; t <= to; t += 5) most = Math.max(most, head(t));
    return most;
  };

  assert.equal(furthest(T0, T0 + 3000), 0, 'no beat, no bob');

  // A beat while they stand: over to one side and back, all four together
  const beat = T0 + 3000;
  motion.beat(beat);
  assert.equal(head(beat), 0, 'the bob starts from upright');
  assert.near(furthest(beat, beat + BOB_MS), tilt, 0.2, 'head tipped right over');
  assert.equal(head(beat + BOB_MS), 0, 'and upright again');
  for (let dt = 0; dt <= BOB_MS; dt += 10) {
    const poses = [0, 1, 2, 3].map((k) => motion.sample(k, beat + dt).pose);
    assert.ok(poses[0].head >= 0, 'only ever to the one side, got ' + poses[0].head + ' at ' + dt);
    assert.near(poses[0].tail * tilt, poses[0].head * swing, 0.001, 'tail keeps time with the head');
    for (const pose of poses) assert.equal(pose.head, poses[0].head, 'the whole line together');
  }

  // A run of moves: the beats in it, and the one just after it, do not bob
  const run = beat + 1000;
  motion.beat(run);
  motion.move(spots, run, { quick: false, facing: 1 });
  motion.move(spots, run + 250, { quick: false, facing: 1 });
  motion.beat(run + 500);
  assert.ok(250 < BOB_GAP_MS, 'the beat after the run comes too soon for a bob');
  assert.equal(furthest(run, run + 999), 0, 'no bob while moving or just after');

  // The next beat finds them standing, so it bobs
  motion.beat(run + 1000);
  assert.near(furthest(run + 1000, run + 1000 + BOB_MS), tilt, 0.2, 'bob on the first beat in the gap');

  // A move in the middle of a bob takes the head back up quickly, without a jump
  motion.beat(run + 1500);
  const during = head(run + 1600);
  assert.ok(during > tilt / 2, 'in mid-bob, got ' + during);
  motion.move(spots, run + 1600, { quick: false, facing: 1 });
  assert.near(head(run + 1601), during, 1, 'no jump when the move comes');
  assert.equal(head(run + 1600 + 150), 0, 'upright soon after');

  // A fast beat gets a shorter bob, over before the next beat
  const fast = createGroupMotion(cat, 1);
  fast.place([{ x: 0, y: 0 }]);
  fast.beat(T0);
  fast.beat(T0 + 200);
  assert.ok(fast.sample(0, T0 + 260).pose.head > tilt / 2, 'still bobs');
  assert.equal(fast.sample(0, T0 + 399).pose.head, 0, 'upright before the next beat');

  // A figure without a bob is not moved by the beat
  const plain = createGroupMotion(FIGURES.giraffeAthlete, 1);
  plain.place([{ x: 0, y: 0 }]);
  const before = plain.sample(0, T0 + 100).pose;
  plain.beat(T0);
  assert.deepEqual(plain.sample(0, T0 + 100).pose, before);
});

test('the stage passes its beats on to the dancers', () => {
  const { stage } = makeStage();
  assert.equal(stage.peek('keys', T0 + 100)[0].pose.head, 0, 'upright before any beat');
  stage.beat(T0 + 200, true);
  assert.equal(stage.peek('keys', T0 + 150)[0].pose.head, 0, 'the beat has not come yet');
  assert.ok(stage.peek('keys', T0 + 320)[0].pose.head > 5, 'the cat swimmers bob on it');
});

// ---------- Time ----------

test('calls dated in the future wait for their time', () => {
  const { stage } = makeStage();
  const layout = makeLayout([4, 4, 4, 4, 4]);
  stage.step('drums', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0 + 400);
  const before = stage.peek('drums', T0 + 100);
  assert.near(before[0].x, laneSpot(layout, 2, 6).x, 0.001, 'not moved yet');
  const after = stage.peek('drums', T0 + 400 + HOP_MS);
  assert.near(after[0].x, laneSpot(layout, 2, 7).x, 0.001, 'moved when its time came');
});

test('calls that arrive out of time order are applied in time order', () => {
  const { stage } = makeStage();
  const layout = makeLayout([4, 4, 4, 4, 4]);
  stage.step('drums', { fromStep: 7, toStep: 8, kind: 'up', quick: false }, T0 + 300);
  stage.step('drums', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0 + 100);
  const mid = stage.peek('drums', T0 + 200);
  assert.near(mid[0].x, laneSpot(layout, 2, 7).x, 0.001, 'first move done');
  const end = stage.peek('drums', T0 + 300 + HOP_MS);
  assert.near(end[0].x, laneSpot(layout, 2, 8).x, 0.001, 'second move done');
});

test('a reaction keeps the step and ends', () => {
  const { stage } = makeStage();
  const before = stage.peek('guitar', T0)[0];
  stage.react('guitar', 'fall', T0);
  const down = stage.peek('guitar', T0 + ACTION_MS.fall * 0.4)[0];
  assert.near(down.x, before.x, 0.001);
  assert.ok(down.pose.l1 > 90, 'knees up while sitting');
  const after = stage.peek('guitar', T0 + ACTION_MS.fall + 50)[0];
  assert.near(after.pose.l1, before.pose.l1, 0.5, 'back on its feet');
});

test('a move takes over from a reaction still in progress, without a jump', () => {
  const { stage } = makeStage();
  stage.react('keys', 'fall', T0);
  stage.step('keys', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0 + 300);
  const a = stage.peek('keys', T0 + 299)[0].pose;
  const b = stage.peek('keys', T0 + 301)[0].pose;
  assert.ok(Math.abs(a.l1 - b.l1) < 15, 'no jump in the legs: ' + a.l1 + ' then ' + b.l1);
  const later = stage.peek('keys', T0 + 500)[0].pose;
  assert.ok(later.l1 < 20, 'standing again');
});

test('the wave runs down the line one dancer after another', () => {
  const { stage } = makeStage();
  stage.routine('bass', 'wave', T0);
  const frames = stage.peek('bass', T0 + ACTION_MS.wave / 2);
  assert.ok(frames[0].pose.a1 > frames[3].pose.a1 + 60, 'leader up, last dancer not yet');
  assert.ok(actionLength('wave', 4) > ACTION_MS.wave);
});

test('the same calls and the same time give the same pixels', () => {
  const run = () => {
    const { canvas, stage } = makeStage();
    stage.beat(T0, true);
    stage.step('keys', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0);
    stage.react('bass', 'stumble', T0 + 20);
    stage.routine('voice', 'spin', T0 + 10);
    stage.setGroupState('drums', { selected: true, looping: true });
    stage.draw(T0 + 30);
    stage.draw(T0 + 120);
    return pixels(canvas);
  };
  const a = run();
  const b = run();
  let diff = 0;
  let box = [9999, 9999, -1, -1];
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    diff++;
    const p = Math.floor(i / 4);
    const x = p % 1280;
    const y = Math.floor(p / 1280);
    box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
  }
  assert.equal(diff, 0, 'pixels that differ, within ' + box.join(' '));
  // Drawing the same moment twice on one stage gives the same picture too
  const { canvas, stage } = makeStage();
  stage.step('keys', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0);
  stage.draw(T0 + 45);
  const c = pixels(canvas);
  stage.draw(T0 + 45);
  const d = pixels(canvas);
  diff = 0;
  for (let i = 0; i < c.length; i++) if (c[i] !== d[i]) diff++;
  assert.equal(diff, 0, 'pixels that differ on a second draw');
});

// ---------- Finale ----------

test('in the finale the limits describe the shared path and steps move along it', () => {
  const { stage } = makeStage();
  stage.setFinale(true, T0);
  const lim = stage.limits('keys');
  assert.equal(lim.min, 0);
  assert.equal(lim.max, lim.count - 1);
  assert.ok(lim.count >= 20);
  const homes = SAMPLE.map((g) => stage.limits(g.id).home);
  assert.equal(new Set(homes).size, 5, 'every group has its own place');
  const on = stage.peek('keys', T0 + 1200);
  const layout = makeLayout([4, 4, 4, 4, 4]);
  assert.near(on[0].x, layout.path[lim.home].x, 0.001);
  assert.near(on[0].y, layout.path[lim.home].y, 0.001);
  stage.step('keys', { fromStep: lim.home, toStep: lim.home + 1, kind: 'right', quick: false }, T0 + 1300);
  const moved = stage.peek('keys', T0 + 1300 + HOP_MS);
  assert.near(moved[0].x, layout.path[lim.home + 1].x, 0.001);
  stage.setFinale(false, T0 + 1500);
  assert.deepEqual(stage.limits('keys'), laneLimits(4));
  const back = stage.peek('keys', T0 + 3000);
  assert.near(back[0].x, laneSpot(layout, 1, 6).x, 0.001, 'back home on the lane');
});

// ---------- Figures ----------

/** Highest and lowest solid pixel of one dancer drawn with its feet at y = 200. */
function measure(figure, frame) {
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 300;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  drawDancer(ctx, figure, { ...frame, x: 150, y: 200 }, { scale: 1, index: 0, t: 0, color: '#888888' });
  const data = ctx.getImageData(0, 0, 300, 300).data;
  let top = 300;
  let bottom = -1;
  for (let y = 0; y < 300; y++) {
    for (let x = 0; x < 300; x++) {
      if (data[(y * 300 + x) * 4 + 3] > 120) {
        if (y < top) top = y;
        bottom = y;
      }
    }
  }
  return { height: 200 - top, bottom };
}

test('no figure ever reaches the lane above, in any move, reaction or routine', () => {
  const report = [];
  for (const figure of Object.values(FIGURES)) {
    let tallest = 0;
    let where = '';
    const check = (motion, t, label) => {
      const m = measure(figure, motion.sample(0, t));
      if (m.height > tallest) {
        tallest = m.height;
        where = label;
      }
    };
    // Every step pose, mid-hop and standing
    const motion = createGroupMotion(figure, 1);
    motion.place([{ x: 0, y: 0 }]);
    check(motion, 0, 'idle');
    for (let i = 0; i < figure.steps.length; i++) {
      const t = 1000 * (i + 1);
      motion.move([{ x: 0, y: 0 }], t, { quick: false, facing: 1 });
      for (let dt = 0; dt <= 300; dt += 15) check(motion, t + dt, 'step ' + i);
    }
    // Every reaction and routine, from each step pose, also started in mid-hop
    for (const name of [...REACTIONS, ...ROUTINES]) {
      for (let i = 0; i < figure.steps.length; i++) {
        const m = createGroupMotion(figure, 1);
        m.place([{ x: 0, y: 0 }]);
        for (let j = 0; j <= i; j++) m.move([{ x: 0, y: 0 }], 100 * j, { quick: false, facing: 1 });
        const start = 100 * i + HOP_MS / 2;
        m.act(name, start);
        for (let dt = 0; dt <= ACTION_MS[name]; dt += 20) check(m, start + dt, name + ' from step ' + i);
      }
    }
    report.push(figure.id + ' ' + tallest + ' (' + where + ')');
    assert.ok(tallest <= CLEARANCE, figure.id + ' reaches ' + tallest + ' in ' + where + ', more than ' + CLEARANCE);
  }
  console.log('Tallest moment of each figure: ' + report.join(', '));
});

test('standing figures have their feet on the step', () => {
  for (const figure of Object.values(FIGURES)) {
    const motion = createGroupMotion(figure, 1);
    motion.place([{ x: 0, y: 0 }]);
    const m = measure(figure, motion.sample(0, 0));
    assert.ok(m.bottom >= 198 && m.bottom <= 202, figure.id + ' lowest point at ' + m.bottom + ', feet are at 200');
    assert.ok(m.height >= 60, figure.id + ' is at least 60 tall, got ' + m.height);
  }
});

test('an unknown figure falls back to a plain one, with one warning', () => {
  const warnings = [];
  const original = console.warn;
  console.warn = (text) => warnings.push(text);
  try {
    const name = 'noSuchFigure' + Date.now();
    const plain = findFigure(name);
    findFigure(name);
    assert.equal(plain.id, 'plain');
    assert.equal(warnings.length, 1);
    const { canvas, stage } = makeStage([{ id: 'x', label: 'X', instrument: 'bass', figure: name + 'b', color: '#ff8800' }]);
    stage.draw(T0);
    stage.draw(T0 + 20);
    assert.equal(warnings.length, 2, 'one more warning for the stage\'s own unknown figure');
    assert.ok(canvas.width === 1280);
  } finally {
    console.warn = original;
  }
});

test('one to six groups of one to six dancers all fit in the frame', () => {
  for (let n = 1; n <= 6; n++) {
    for (const size of [1, 4, 6]) {
      const groups = SAMPLE.concat([{ id: 'extra', label: 'Extra', instrument: 'bass', figure: 'catSwimmer', color: '#ffffff' }])
        .slice(0, n).map((g) => ({ ...g, size }));
      const { stage } = makeStage(groups);
      stage.draw(T0);
      for (const g of groups) {
        const lim = stage.limits(g.id);
        assert.equal(lim.min, size - 1);
        stage.place(g.id, lim.max);
        for (const f of stage.peek(g.id, T0)) {
          assert.ok(f.x > 0 && f.x < STAGE_W && f.y > 0 && f.y < STAGE_H, 'inside the frame: ' + n + ' groups of ' + size);
        }
        stage.place(g.id, lim.min);
      }
    }
  }
});
