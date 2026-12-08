// @ts-check
// Pictures of the stage at exact moments. Run with
//   python tools/run_tests.py --only stage --shots .shots/stage
// and look at the saved pictures.

import { test, assert, shot } from '../harness.js';
import { createStage } from '../../app/stage/stage.js';
import { HOP_MS, ACTION_MS, actionLength } from '../../app/stage/motion.js';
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
  const stage = createStage(canvas);
  stage.setGroups(groups);
  return { canvas, stage };
}

/** Moves every group up one step at time t. */
function stepAll(stage, t, kind = 'up') {
  for (const g of SAMPLE) {
    const lim = stage.limits(g.id);
    const to = kind === 'up' ? lim.home + 1 : kind === 'down' ? lim.home - 1 : lim.home;
    stage.step(g.id, { fromStep: lim.home, toStep: to, kind, quick: false }, t);
  }
}

test('all five groups standing idle', () => {
  const { canvas, stage } = makeStage();
  stage.draw(T0);
  shot('stage-idle', canvas);
  // Something was drawn over the dark background.
  const data = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).getImageData(0, 0, 1280, 720).data;
  let bright = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 300) bright++;
  assert.ok(bright > 5000, 'enough bright pixels');
});

test('a hop half way, and the step poses in turn', () => {
  const { canvas, stage } = makeStage();
  stepAll(stage, T0);
  stage.draw(T0 + HOP_MS / 2);
  shot('stage-hop-half', canvas);
  stage.draw(T0 + 300);
  shot('stage-step-pose-1', canvas);
  stepAll(stage, T0 + 400, 'down');
  stage.draw(T0 + 700);
  shot('stage-step-pose-2', canvas);
  stepAll(stage, T0 + 800, 'up');
  stage.draw(T0 + 1100);
  shot('stage-step-pose-3', canvas);
  stepAll(stage, T0 + 1200, 'down');
  stage.draw(T0 + 1500);
  shot('stage-step-pose-4', canvas);
});

for (const name of [...REACTIONS, ...ROUTINES]) {
  test('every group doing "' + name + '", half way', () => {
    const { canvas, stage } = makeStage();
    for (const g of SAMPLE) {
      if (REACTIONS.includes(name)) stage.react(g.id, name, T0);
      else stage.routine(g.id, name, T0);
    }
    const half = name === 'wave' ? actionLength('wave', 4) / 2 : ACTION_MS[name] / 2;
    stage.draw(T0 + half);
    shot('stage-' + name + '-half', canvas);
    if (name === 'fall' || name === 'cheer') {
      stage.draw(T0 + ACTION_MS[name] * 0.3);
      shot('stage-' + name + '-early', canvas);
    }
  });
}

test('a close-up of each figure with the camera following', () => {
  const { canvas, stage } = makeStage();
  let t = T0;
  stage.draw(t);
  for (const g of SAMPLE) {
    stage.setCamera('follow', g.id);
    t += 500;
    stage.draw(t);
    shot('stage-follow-' + g.id, canvas);
    stage.setCamera('wide');
    t += 500;
    stage.draw(t);
  }
});

test('the camera half way into a close-up', () => {
  const { canvas, stage } = makeStage();
  stage.draw(T0);
  stage.setCamera('follow', 'drums');
  stage.draw(T0 + 200);
  shot('stage-camera-easing', canvas);
});

test('lamps flash on a beat and on steps', () => {
  const { canvas, stage } = makeStage();
  stage.beat(T0, true);
  stage.step('bass', { fromStep: 6, toStep: 7, kind: 'up', quick: false }, T0);
  stage.step('guitar', { fromStep: 6, toStep: 5, kind: 'down', quick: false }, T0 + 40);
  stage.draw(T0 + 150);
  shot('stage-lamps-beat', canvas);
});

test('selected, looping and resting groups', () => {
  const { canvas, stage } = makeStage();
  stage.setGroupState('keys', { selected: true });
  stage.setGroupState('bass', { looping: true });
  stage.setGroupState('voice', { resting: true });
  stage.beat(T0, true);
  stage.draw(T0 + 60);
  shot('stage-group-states', canvas);
});

test('the finale: on the way, all on the path, and back', () => {
  const { canvas, stage } = makeStage();
  stage.setFinale(true, T0);
  stage.draw(T0 + 400);
  shot('stage-finale-moving', canvas);
  stage.draw(T0 + 1500);
  shot('stage-finale-on', canvas);
  const lim = stage.limits('keys');
  stage.step('keys', { fromStep: lim.home, toStep: lim.home + 1, kind: 'right', quick: false }, T0 + 1600);
  stage.draw(T0 + 1600 + HOP_MS / 2);
  shot('stage-finale-step', canvas);
  stage.setFinale(false, T0 + 2000);
  stage.draw(T0 + 3200);
  shot('stage-finale-off', canvas);
});

test('the camera follows a group round the finale path', () => {
  const { canvas, stage } = makeStage();
  stage.draw(T0);
  stage.setFinale(true, T0);
  stage.draw(T0 + 1200);
  stage.setCamera('follow', 'voice');
  stage.draw(T0 + 1700);
  shot('stage-finale-follow', canvas);
});

test('a busy frame draws quickly: twenty dancers stepping, lamps flashing, beat on', () => {
  const { canvas, stage } = makeStage();
  for (const g of SAMPLE) stage.setGroupState(g.id, { looping: true });
  let t = T0;
  let total = 0;
  const frames = 180;
  for (let i = 0; i < frames; i++) {
    t += 1000 / 60;
    if (i % 8 === 0) stage.beat(t, i % 32 === 0);
    if (i % 4 === 0) {
      SAMPLE.forEach((g, n) => {
        const lim = stage.limits(g.id);
        const to = lim.home + ((i / 4 + n) % 3);
        stage.step(g.id, { fromStep: lim.home, toStep: to, kind: 'up', quick: false }, t);
      });
    }
    const started = performance.now();
    stage.draw(t);
    total += performance.now() - started;
  }
  // Reading a pixel waits for the drawing to finish.
  /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).getImageData(0, 0, 1, 1);
  const average = total / frames;
  console.log('Average frame: ' + average.toFixed(2) + ' ms');
  assert.ok(average < 8, 'average frame took ' + average.toFixed(2) + ' ms');
  shot('stage-busy', canvas);
});
