// @ts-check
// Proves that the bass and the keyboard riff sound as they did in the demo page
// the owner played: the demo's own engine is read out of tools/sound-palette.html,
// both engines render the same notes offline, and the samples are compared.

import { test, assert } from '../harness.js';
import { createEngine } from '../../app/sound/engine.js';
import { PATCHES } from '../../app/sound/patches.js';

const RATE = 48000;
const DEMO_TEMPO = 121;  // the demo's echo times come from this tempo

let demoCache = null;

/** The demo's makeSynth and PATCHES, taken from the page's own script. */
async function demo() {
  if (demoCache) return demoCache;
  const response = await fetch(new URL('../../tools/sound-palette.html', import.meta.url));
  const html = await response.text();
  const start = html.indexOf('const PATCHES = {');
  const end = html.indexOf('// ---------- Settings sliders');
  if (start < 0 || end < start) throw new Error('could not find the engine in the demo page');
  const code = '"use strict";\n' + html.slice(start, end) + '\nreturn { makeSynth, PATCHES };';
  demoCache = new Function(code)();
  return demoCache;
}

/**
 * The same notes on both engines. Each step is [time, action, ...].
 * For the demo a held bass is one voice glided by hand, as its monoOn and monoOff do.
 */
async function renderBoth(seconds, demoSteps, engineSteps) {
  const { makeSynth, PATCHES: DEMO } = await demo();
  const a = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  demoSteps(makeSynth(a), DEMO);
  const b = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  engineSteps(createEngine(b, { patches: JSON.parse(JSON.stringify(PATCHES)), tempo: DEMO_TEMPO }));
  const [x, y] = await Promise.all([a.startRendering(), b.startRendering()]);
  let worst = 0;
  let differing = 0;
  let loudest = 0;
  for (let channel = 0; channel < 2; channel++) {
    const p = x.getChannelData(channel);
    const q = y.getChannelData(channel);
    for (let i = 0; i < p.length; i++) {
      const gap = Math.abs(p[i] - q[i]);
      if (gap > 0) differing++;
      worst = Math.max(worst, gap);
      loudest = Math.max(loudest, Math.abs(p[i]));
    }
  }
  return { worst, differing, loudest };
}

test('the bass and keyboard riff keep the demo page numbers', async () => {
  const { PATCHES: DEMO } = await demo();
  for (const id of ['bass', 'lead']) {
    Object.entries(DEMO[id]).forEach(([key, value]) => {
      assert.equal(PATCHES[id][key], value, id + '.' + key);
    });
    assert.equal(PATCHES[id].ampSustain, 1, id + ' holds its level, as in the demo');
  }
});

test('a held bass with slides renders the same as in the demo page', async () => {
  const result = await renderBoth(1.8, (synth, DEMO) => {
    const voice = synth.start(DEMO.bass, 45, 100, 0.05);
    synth.glideTo(voice, 52, 0.4);
    synth.setSweep(0.4, 0.6);
    synth.glideTo(voice, 45, 0.8);
    synth.release(voice, 1.2);
    synth.release(synth.start(DEMO.bass, 40, 1, 1.4), 1.6);
  }, (engine) => {
    const first = engine.noteOn('bass', 45, 100, 0.05);
    const second = engine.noteOn('bass', 52, 100, 0.4);
    engine.setSweep(0.4, 0.6);
    engine.noteOff(second, 0.8);
    engine.noteOff(first, 1.2);
    engine.noteOff(engine.noteOn('bass', 40, 1, 1.4), 1.6);
  });
  assert.ok(result.loudest > 0.05, 'it was heard');
  assert.equal(result.differing, 0, 'samples that differ (largest difference ' + result.worst + ')');
});

test('keyboard riff chords with their echo render the same as in the demo page', async () => {
  const notes = [[72, 127, 0.05, 0.25], [76, 64, 0.05, 0.3], [79, 20, 0.3, 0.6], [67, 100, 0.7, 0.75]];
  const result = await renderBoth(3, (synth, DEMO) => {
    notes.forEach(([note, velocity, on, off]) => synth.release(synth.start(DEMO.lead, note, velocity, on), off));
  }, (engine) => {
    notes.forEach(([note, velocity, on, off]) => engine.noteOff(engine.noteOn('lead', note, velocity, on), off));
  });
  assert.ok(result.loudest > 0.05, 'it was heard');
  // Overlapping notes are added up in an order the browser chooses, which may
  // change a last bit; in practice this has come out exactly equal.
  assert.ok(result.worst <= 1e-6, 'largest difference ' + result.worst + ' over ' + result.differing + ' samples');
});
