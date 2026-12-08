// @ts-check
// Checks the sound engine by rendering offline and measuring the result.
// Nobody can listen here, so every check is a number: level, pitch, timing, spectrum.

import { test, assert } from '../harness.js';
import { createEngine, drumFor, loudness } from '../../app/sound/engine.js';
import { PATCHES } from '../../app/sound/patches.js';

const RATE = 48000;
const QUIET = 1e-3;  // -60 dB: counts as silence

// ---------- Rendering ----------

/** A deep copy of the sounds, with some numbers changed. */
function patchesWith(changes = {}) {
  const copy = JSON.parse(JSON.stringify(PATCHES));
  Object.entries(changes).forEach(([id, values]) => Object.assign(copy[id], values));
  return copy;
}

const NO_ECHO = { delayMix: 0, delayFeedback: 0 };

/**
 * Renders `seconds` of sound after `setup` has scheduled notes on a fresh engine.
 * @param {number} seconds
 * @param {(engine: any) => void} setup
 * @param {{ patches?: any, tempo?: number }} [options]
 */
async function render(seconds, setup, options = {}) {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const engine = createEngine(context, { patches: options.patches || patchesWith(), tempo: options.tempo });
  setup(engine);
  const buffer = await context.startRendering();
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const both = new Float32Array(left.length);
  for (let i = 0; i < left.length; i++) both[i] = (left[i] + right[i]) / 2;
  return { left, right, both, engine };
}

/** Lets the "ended" events of the render reach the engine. */
function settle() {
  return new Promise((resolve) => setTimeout(resolve, 100));
}

// ---------- Measuring ----------

function part(samples, from, to) {
  return samples.subarray(Math.round(from * RATE), Math.min(samples.length, Math.round(to * RATE)));
}

function peak(samples) {
  let top = 0;
  for (let i = 0; i < samples.length; i++) top = Math.max(top, Math.abs(samples[i]));
  return top;
}

function rms(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, samples.length));
}

function allFinite(samples) {
  for (let i = 0; i < samples.length; i++) if (!Number.isFinite(samples[i])) return false;
  return true;
}

/**
 * The pitch of a stretch of sound, by autocorrelation: the shortest repeat
 * that matches nearly as well as the best one, so octave mistakes are avoided.
 */
function pitch(samples, lowHz = 20, highHz = 2000) {
  const minLag = Math.floor(RATE / highHz);
  const maxLag = Math.ceil(RATE / lowHz);
  const n = samples.length - maxLag;
  if (n < minLag * 2) throw new Error('too little sound to find a pitch');
  const scores = new Float64Array(maxLag + 2);
  let energy0 = 0;
  for (let i = 0; i < n; i++) energy0 += samples[i] * samples[i];
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let sum = 0;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      sum += samples[i] * samples[i + lag];
      energy += samples[i + lag] * samples[i + lag];
    }
    scores[lag] = sum / Math.sqrt(energy0 * energy || 1);
  }
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) best = Math.max(best, scores[lag]);
  for (let lag = minLag; lag <= maxLag; lag++) {
    const s = scores[lag];
    if (s >= 0.9 * best && s >= scores[lag - 1] && s >= scores[lag + 1]) {
      const a = scores[lag - 1];
      const c = scores[lag + 1];
      const shift = (a - c) / (2 * (a - 2 * s + c) || 1);
      return RATE / (lag + shift);
    }
  }
  throw new Error('no pitch found');
}

function midiHz(note) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

/** Strength of one frequency in a stretch of sound, with a smooth window. */
function strengthAt(samples, hz) {
  let re = 0;
  let im = 0;
  const n = samples.length;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    const angle = (2 * Math.PI * hz * i) / RATE;
    re += samples[i] * w * Math.cos(angle);
    im -= samples[i] * w * Math.sin(angle);
  }
  return re * re + im * im;
}

function harmonicEnergy(samples, f0, from, to) {
  let sum = 0;
  for (let h = from; h <= to; h++) sum += strengthAt(samples, f0 * h);
  return sum;
}

/** The balance point of the spectrum, in Hz. */
function centroid(samples) {
  const size = 8192;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < Math.min(size, samples.length); i++) re[i] = samples[i];
  fft(re, im);
  let weighted = 0;
  let total = 0;
  for (let k = 1; k < size / 2; k++) {
    const power = re[k] * re[k] + im[k] * im[k];
    weighted += power * (k * RATE / size);
    total += power;
  }
  return weighted / total;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const cr = Math.cos(angle * k);
        const ci = Math.sin(angle * k);
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

const SOUNDS = ['bass', 'lead', 'guitar', 'voice', 'drums'];
const DRUM = { kick: 48, snare: 50, clap: 51, lowTom: 53, hat: 54, highTom: 57, openHat: 58 };

// ---------- Making sound and stopping ----------

test('every sound makes sound, and is silent again a moment after release (echo off)', async () => {
  const patches = patchesWith({ bass: NO_ECHO, lead: NO_ECHO, guitar: NO_ECHO, voice: NO_ECHO, drums: NO_ECHO });
  for (const id of SOUNDS) {
    const note = id === 'drums' ? DRUM.snare : PATCHES[id].testNote;
    const { both } = await render(1.3, (engine) => {
      const voice = engine.noteOn(id, note, 100, 0.05);
      engine.noteOff(voice, 0.45);
    }, { patches });
    assert.ok(allFinite(both), id + ' has no broken samples');
    assert.ok(peak(part(both, 0.05, 0.45)) > 0.02, id + ' is heard while held: ' + peak(part(both, 0.05, 0.45)));
    assert.ok(peak(part(both, 0.9, 1.3)) < QUIET, id + ' is silent 0.45 s after release: ' + peak(part(both, 0.9, 1.3)));
  }
});

test('with their echoes on, the sounds still die away within four seconds', async () => {
  for (const id of SOUNDS) {
    const note = id === 'drums' ? DRUM.openHat : PATCHES[id].testNote;
    const { both } = await render(5, (engine) => {
      engine.noteOff(engine.noteOn(id, note, 127, 0.05), 0.3);
    });
    assert.ok(peak(part(both, 4.3, 5)) < QUIET, id + ' is silent after 4 s: ' + peak(part(both, 4.3, 5)));
  }
});

test('a plucked guitar note dies away while the key is still held', async () => {
  const { both } = await render(1, (engine) => {
    engine.noteOn('guitar', 60, 100, 0.05);
  }, { patches: patchesWith({ guitar: NO_ECHO }) });
  assert.ok(peak(part(both, 0.05, 0.15)) > 0.05, 'the pluck is heard');
  assert.ok(peak(part(both, 0.7, 1)) < QUIET, 'and has died away with the key down: ' + peak(part(both, 0.7, 1)));
});

// ---------- Pitch ----------

test('each sound plays the right pitch: bass an octave below its key, keyboard riff an octave above', async () => {
  const cases = [
    { id: 'bass', note: 48, hz: midiHz(36), from: 0.3, to: 0.6 },
    { id: 'lead', note: 60, hz: midiHz(72), from: 0.25, to: 0.45 },
    { id: 'guitar', note: 60, hz: midiHz(60), from: 0.012, to: 0.09 },
    { id: 'voice', note: 57, hz: midiHz(57), from: 0.3, to: 0.5 }
  ];
  const patches = patchesWith({ bass: NO_ECHO, lead: NO_ECHO, guitar: NO_ECHO, voice: { ...NO_ECHO, vibratoDepth: 0 } });
  for (const c of cases) {
    const { both } = await render(0.8, (engine) => {
      engine.noteOff(engine.noteOn(c.id, c.note, 100, 0), 0.7);
    }, { patches });
    const found = pitch(part(both, c.from, c.to));
    assert.near(found, c.hz, c.hz * 0.01, c.id + ' key ' + c.note + ' pitch in Hz');
  }
});

// ---------- Strength ----------

test('strength 1 is clearly audible and strength 127 is louder, on every sound', async () => {
  for (const id of SOUNDS) {
    const note = id === 'drums' ? DRUM.kick : PATCHES[id].testNote;
    const levels = {};
    for (const velocity of [1, 127]) {
      const { both } = await render(0.5, (engine) => {
        engine.noteOff(engine.noteOn(id, note, velocity, 0.01), 0.3);
      });
      levels[velocity] = peak(both);
    }
    assert.ok(levels[1] > 0.02, id + ' at strength 1 reaches ' + levels[1].toFixed(4));
    assert.ok(levels[1] > 0.25 * levels[127], id + ' at strength 1 is within 12 dB of 127: ' + levels[1].toFixed(4) + ' vs ' + levels[127].toFixed(4));
    assert.ok(levels[127] > 1.3 * levels[1], id + ' at 127 is louder: ' + levels[127].toFixed(4) + ' vs ' + levels[1].toFixed(4));
  }
  assert.near(loudness(1) / loudness(127), 0.3634, 0.001, 'the floor of the loudness curve is kept');
});

// ---------- Held keys on a one-note-at-a-time sound ----------

test('two overlapping bass keys give one note that slides up, then back down when the second is let go', async () => {
  let sounding = 0;
  const { both } = await render(2, (engine) => {
    const first = engine.noteOn('bass', 45, 100, 0);
    const second = engine.noteOn('bass', 52, 100, 0.5);
    sounding = engine.activeSounds();
    engine.noteOff(second, 1.0);
    engine.noteOff(first, 1.5);
    engine.noteOff(first, 1.5);  // twice is safe
  });
  assert.equal(sounding, 1, 'one note, not two');
  assert.near(pitch(part(both, 0.2, 0.45)), midiHz(33), 0.6, 'first key');
  assert.near(pitch(part(both, 0.7, 0.95)), midiHz(40), 0.8, 'slid up to the second key');
  assert.near(pitch(part(both, 1.2, 1.45)), midiHz(33), 0.6, 'slid back after letting go');
  assert.ok(peak(part(both, 1.7, 2)) < QUIET, 'the last release ends the note');
});

test('letting go of the lower held bass key keeps the upper one sounding where it is', async () => {
  const { both } = await render(1.6, (engine) => {
    const first = engine.noteOn('bass', 45, 100, 0);
    const second = engine.noteOn('bass', 52, 100, 0.3);
    engine.noteOff(first, 0.6);
    engine.noteOff(second, 1.2);
  });
  assert.near(pitch(part(both, 0.75, 1.1)), midiHz(40), 0.8, 'still on the second key');
  assert.ok(rms(part(both, 0.75, 1.1)) > 0.02, 'still sounding');
});

test('a sound that plays many keys keeps at most ten, letting the oldest go', async () => {
  let engineRef = null;
  await render(1, (engine) => {
    engineRef = engine;
    for (let i = 0; i < 12; i++) engine.noteOn('lead', 50 + i, 100, 0.01 * i);
  }, { patches: patchesWith({ lead: NO_ECHO }) });
  await settle();
  assert.equal(engineRef.activeSounds(), 10);
});

// ---------- Notes of known length ----------

test('play does not disturb a held note on the same one-note sound', async () => {
  const held = (engine) => {
    const voice = engine.noteOn('bass', 45, 100, 0);
    engine.noteOff(voice, 1.5);
  };
  const alone = await render(2, held);
  const withPlay = await render(2, (engine) => {
    held(engine);
    engine.play('bass', 64, 100, 0.4, 0.2);
  });
  const during = part(withPlay.both, 0.45, 0.55);
  const difference = during.map((value, i) => value - part(alone.both, 0.45, 0.55)[i]);
  assert.ok(rms(difference) > 0.01, 'the played note was heard');
  assert.near(pitch(part(withPlay.both, 0.9, 1.2)), midiHz(33), 0.6, 'the held note did not slide');
  assert.near(rms(part(withPlay.both, 0.9, 1.2)) / rms(part(alone.both, 0.9, 1.2)), 1, 0.02, 'the held note kept going');
  assert.ok(peak(part(withPlay.both, 1.7, 2)) < QUIET, 'and the held key still ends it');
});

test('play with slideFrom starts on the other note and glides to its own', async () => {
  const { both } = await render(3.2, (engine) => {
    engine.play('lead', 60, 100, 0.1, 2.9, { slideFrom: 48 });
  }, { patches: patchesWith({ lead: { ...NO_ECHO, glide: 1.2 } }) });
  const early = pitch(part(both, 0.1, 0.125), 150, 1000);
  assert.near(early, midiHz(60), midiHz(60) * 0.06, 'starts on the slide-from note (one octave up for this sound)');
  assert.near(pitch(part(both, 2.6, 2.9)), midiHz(72), midiHz(72) * 0.01, 'ends on its own note');
});

// ---------- Stopping ----------

test('cut silences a voice that has not started yet', async () => {
  const { both, engine } = await render(1.5, (engine) => {
    const voice = engine.play('lead', 60, 100, 0.5, 0.3);
    engine.cut(voice, 0.1);
    engine.cut(engine.play('drums', DRUM.snare, 100, 0.6, 0.1), 0.2);
  });
  assert.equal(peak(both), 0, 'nothing at all is heard');
  await settle();
  assert.equal(engine.activeSounds(), 0, 'and the cut voices are tidied up');
});

test('cut silences a sounding voice within about 5 ms', async () => {
  const { both } = await render(1, (engine) => {
    engine.cut(engine.noteOn('bass', 45, 100, 0.05), 0.3);
  });
  // Everything reaches the output a few ms late (the two smoothing stages of the
  // chain, as in the demo page), so time the cut from when sound first arrives.
  let first = 0;
  while (first < both.length && both[first] === 0) first++;
  const latency = first / RATE - 0.05;
  assert.ok(latency >= 0 && latency < 0.008, 'path delay ' + (latency * 1000).toFixed(1) + ' ms');
  assert.ok(rms(part(both, 0.2, 0.3)) > 0.02, 'sounding before the cut');
  const after = part(both, 0.3 + latency + 0.007, 1);
  assert.ok(peak(after) < QUIET, 'silent from 7 ms after the cut: ' + peak(after));
});

test('allOff silences held keys, played notes not yet started, and echoes', async () => {
  const { both, engine } = await render(3, (engine) => {
    engine.noteOn('bass', 45, 127, 0);
    engine.noteOn('lead', 72, 127, 0);
    engine.noteOn('lead', 76, 127, 0.1);
    engine.noteOn('guitar', 60, 127, 0.2);
    engine.noteOn('voice', 60, 127, 0);
    engine.noteOn('drums', DRUM.openHat, 127, 0.3);
    engine.play('lead', 79, 127, 0.8, 0.5);
    engine.play('drums', DRUM.kick, 127, 1.0, 0.1);
    engine.allOff(0.5);
  });
  assert.ok(rms(part(both, 0.1, 0.45)) > 0.02, 'loud before');
  // 0.5 s, plus the chain's own delay of about 5.5 ms, plus the 5 ms fade.
  assert.ok(peak(part(both, 0.515, 3)) < QUIET, 'silent after: ' + peak(part(both, 0.515, 3)));
  await settle();
  assert.equal(engine.activeSounds(), 0, 'every voice was tidied up');
});

test('after allOff new notes sound, and the echo comes back', async () => {
  const { both } = await render(3, (engine) => {
    engine.noteOn('lead', 72, 100, 0);
    engine.allOff(0.2);
    engine.play('lead', 72, 100, 1.5, 0.05);
  });
  assert.ok(peak(part(both, 1.5, 1.6)) > 0.02, 'the new note is heard');
  assert.ok(rms(part(both, 1.85, 2.4)) > QUIET, 'and so is its echo');
});

test('a drum ignores noteOff', async () => {
  const hit = await render(1, (engine) => {
    engine.noteOff(engine.noteOn('drums', DRUM.lowTom, 100, 0), 0.02);
  });
  const free = await render(1, (engine) => {
    engine.noteOn('drums', DRUM.lowTom, 100, 0);
  });
  assert.near(rms(part(hit.both, 0.05, 0.3)), rms(part(free.both, 0.05, 0.3)), 1e-6, 'the same with or without noteOff');
});

// ---------- Drums ----------

test('drum keys follow DRUM_KEYS in every octave, and a gap plays the drum below', () => {
  assert.equal(drumFor(36), 'kick');
  assert.equal(drumFor(48), 'kick');
  assert.equal(drumFor(72), 'kick');
  assert.equal(drumFor(49), 'kick');
  assert.equal(drumFor(50), 'snare');
  assert.equal(drumFor(51), 'clap');
  assert.equal(drumFor(52), 'clap');
  assert.equal(drumFor(41), 'lowTom');
  assert.equal(drumFor(54), 'hat');
  assert.equal(drumFor(55), 'hat');
  assert.equal(drumFor(56), 'hat');
  assert.equal(drumFor(57), 'highTom');
  assert.equal(drumFor(58), 'openHat');
  assert.equal(drumFor(59), 'openHat');
});

test('the kick sits low and the hi-hat sits high', async () => {
  const spectrum = {};
  for (const name of ['kick', 'snare', 'hat', 'openHat', 'lowTom', 'highTom', 'clap']) {
    const { both } = await render(0.4, (engine) => engine.noteOn('drums', DRUM[name], 100, 0));
    spectrum[name] = centroid(part(both, 0, 0.2));
  }
  assert.ok(spectrum.kick < 250, 'kick centre of energy ' + Math.round(spectrum.kick) + ' Hz');
  assert.ok(spectrum.hat > 6000, 'closed hi-hat centre of energy ' + Math.round(spectrum.hat) + ' Hz');
  assert.ok(spectrum.openHat > 6000, 'open hi-hat centre of energy ' + Math.round(spectrum.openHat) + ' Hz');
  assert.ok(spectrum.lowTom < spectrum.highTom, 'low tom below high tom');
  assert.ok(spectrum.kick < spectrum.snare && spectrum.snare < spectrum.hat, 'snare in between');
});

test('a closed hi-hat cuts off a ringing open one, in whatever order they were scheduled', async () => {
  const open = await render(0.6, (engine) => engine.noteOn('drums', DRUM.openHat, 100, 0.05));
  const choked = await render(0.6, (engine) => {
    engine.noteOn('drums', DRUM.openHat, 100, 0.05);
    engine.noteOn('drums', DRUM.hat, 100, 0.15);
  });
  const chokedFirst = await render(0.6, (engine) => {
    engine.play('drums', DRUM.hat, 100, 0.15, 0.1);
    engine.play('drums', DRUM.openHat, 100, 0.05, 0.1);
  });
  // The closed hi-hat itself has died away by 0.22 s; what is left is the open one, if it rings.
  const ringing = rms(part(open.both, 0.22, 0.35));
  assert.ok(ringing > 0.001, 'the open hi-hat rings on by itself: ' + ringing);
  assert.ok(rms(part(choked.both, 0.22, 0.35)) < 0.03 * ringing, 'cut off by the closed one');
  assert.ok(rms(part(chokedFirst.both, 0.22, 0.35)) < 0.03 * ringing, 'also when the closed one was scheduled first');
});

function compare(a, b) {
  let differing = 0;
  let worst = 0;
  for (let i = 0; i < a.left.length; i++) {
    const gap = Math.max(Math.abs(a.left[i] - b.left[i]), Math.abs(a.right[i] - b.right[i]));
    if (gap > 0) differing++;
    worst = Math.max(worst, gap);
  }
  return { differing, worst };
}

test('two renders of each drum are identical, sample for sample', async () => {
  for (const [name, note] of Object.entries(DRUM)) {
    const hit = (engine) => engine.play('drums', note, 90, 0.02, 0.1);
    const a = await render(0.8, hit);
    const b = await render(0.8, hit);
    assert.ok(peak(a.both) > 0.02, name + ' is heard');
    assert.equal(compare(a, b).differing, 0, name + ': samples that differ');
  }
});

test('two renders of overlapping drums agree to within one rounding step', async () => {
  // The browser may add overlapping hits up in a different order each time,
  // which can change the last bit of a sample, so exact equality is not promised here.
  const pattern = (engine) => {
    Object.values(DRUM).forEach((note, i) => engine.play('drums', note, 60 + i * 9, 0.02 + i * 0.13, 0.1));
    engine.noteOn('drums', DRUM.kick, 127, 1.1);
  };
  const a = await render(1.6, pattern);
  const b = await render(1.6, pattern);
  assert.ok(peak(a.both) > 0.05, 'the pattern is heard');
  assert.ok(compare(a, b).worst <= 1e-6, 'largest difference ' + compare(a, b).worst);
});

// ---------- The talking voice ----------

test('the voice has its energy at the vowel shapes it was given, moves during a note, and steps to the next pair', async () => {
  const patches = patchesWith({ voice: { ...NO_ECHO, vibratoDepth: 0, vowelTime: 0.3, vowels: [['oo', 'ee'], ['ee', 'oo']] } });
  const { both } = await render(1.8, (engine) => {
    engine.play('voice', 45, 100, 0, 0.6);
    engine.play('voice', 45, 100, 1.0, 0.6);
  }, { patches });
  const f0 = midiHz(45);
  // 'oo' is strong near 870 Hz and weak near 2290 Hz; 'ee' the other way round.
  const ooOverEe = (from, to) => {
    const stretch = part(both, from, to);
    return harmonicEnergy(stretch, f0, 7, 9) / harmonicEnergy(stretch, f0, 18, 21);
  };
  const firstStart = ooOverEe(0.015, 0.055);
  const firstEnd = ooOverEe(0.4, 0.55);
  const secondStart = ooOverEe(1.015, 1.055);
  const secondEnd = ooOverEe(1.4, 1.55);
  assert.ok(firstStart > 4, 'first note starts like oo: ' + firstStart.toFixed(2));
  assert.ok(firstEnd < 0.5, 'and ends like ee: ' + firstEnd.toFixed(2));
  assert.ok(secondStart < 0.5, 'second note starts like ee: ' + secondStart.toFixed(2));
  assert.ok(secondEnd > 4, 'and ends like oo: ' + secondEnd.toFixed(2));
});

test('held voice keys slide and say a new syllable', async () => {
  const patches = patchesWith({ voice: { ...NO_ECHO, vibratoDepth: 0, vowels: [['oo', 'oo'], ['ee', 'ee']] } });
  const { both } = await render(1.2, (engine) => {
    const first = engine.noteOn('voice', 45, 100, 0);
    const second = engine.noteOn('voice', 52, 100, 0.5);
    engine.noteOff(second, 1);
    engine.noteOff(first, 1);
  }, { patches });
  assert.near(pitch(part(both, 0.25, 0.45)), midiHz(45), 1.5, 'first key');
  assert.near(pitch(part(both, 0.75, 0.95)), midiHz(52), 2, 'slid to the second key');
  const before = part(both, 0.25, 0.45);
  const after = part(both, 0.75, 0.95);
  const ooBefore = harmonicEnergy(before, midiHz(45), 7, 9) / harmonicEnergy(before, midiHz(45), 18, 22);
  const ooAfter = harmonicEnergy(after, midiHz(52), 5, 6) / harmonicEnergy(after, midiHz(52), 13, 15);
  assert.ok(ooBefore > 4 && ooAfter < 0.5, 'oo, then ee: ' + ooBefore.toFixed(2) + ', ' + ooAfter.toFixed(2));
});

// ---------- Echo timing ----------

test('setTempo sets the echoes to an eighth and a dotted eighth of the tempo', async () => {
  const patches = patchesWith({ lead: { delayMix: 0.5, delayFeedback: 0, ampRelease: 0.01 } });
  const echoes = async (setup, tempo) => {
    const { left, right } = await render(1, (engine) => {
      setup(engine);
      engine.play('lead', 72, 100, 0, 0.03);
    }, { patches, tempo });
    return [delayOf(left), delayOf(right)];
  };
  // The time at which the note itself best matches what comes later: the echo's delay.
  const delayOf = (samples) => {
    const note = part(samples, 0, 0.06);
    let best = -Infinity;
    let bestLag = 0;
    for (let lag = Math.round(0.15 * RATE); lag < Math.round(0.6 * RATE); lag++) {
      let sum = 0;
      for (let i = 0; i < note.length; i++) sum += note[i] * samples[lag + i];
      if (sum > best) {
        best = sum;
        bestLag = lag;
      }
    }
    return bestLag / RATE;
  };
  const at120 = await echoes(() => {}, 120);
  const at100 = await echoes((engine) => engine.setTempo(100), 120);
  assert.near(at120[0], 0.25, 0.006, 'left echo at 120 beats a minute');
  assert.near(at120[1], 0.375, 0.006, 'right echo at 120');
  assert.near(at100[0], 0.3, 0.006, 'left echo after setTempo(100)');
  assert.near(at100[1], 0.45, 0.006, 'right echo after setTempo(100)');
});

// ---------- All together ----------

/** A busy bar pattern on all five sounds at full strength, four bars long. */
function busyPattern(engine, velocity = 127) {
  const sixteenth = 0.125;
  for (let step = 0; step < 32; step++) {
    const t = 0.02 + step * sixteenth;
    if (step % 2 === 0) engine.play('bass', [45, 45, 48, 52][(step / 2) % 4], velocity, t, sixteenth * 1.5);
    engine.play('guitar', [60, 64, 67, 64][step % 4], velocity, t, sixteenth * 0.5);
    engine.play('drums', DRUM.hat, velocity, t, 0.1);
    if (step % 4 === 0) engine.play('drums', DRUM.kick, velocity, t, 0.1);
    if (step % 8 === 4) {
      engine.play('drums', DRUM.snare, velocity, t, 0.1);
      engine.play('drums', DRUM.clap, velocity, t, 0.1);
    }
    if (step % 4 === 2) [64, 67, 71, 72].forEach((note) => engine.play('lead', note, velocity, t, sixteenth));
    if (step % 8 === 0) engine.play('voice', [57, 60, 64, 62][(step / 8) % 4], velocity, t, sixteenth * 6);
  }
  engine.setSweep(0.3, 2);
}

test('all five sounds together stay below clipping with no broken samples', async () => {
  const { left, right } = await render(5, (engine) => busyPattern(engine));
  assert.ok(allFinite(left) && allFinite(right), 'no NaN or Infinity');
  const top = Math.max(peak(left), peak(right));
  assert.ok(top > 0.1, 'it is loud: ' + top.toFixed(3));
  assert.ok(top < 1, 'and below clipping: ' + top.toFixed(3));
});

test('no sound drowns the others: each loudest moment within 6 dB of the rest', async () => {
  const phrases = {
    bass: (e) => [45, 48, 52].forEach((n, i) => e.play('bass', n, 100, 0.02 + i * 0.25, 0.2)),
    lead: (e) => [72, 67, 64].forEach((n, i) => e.play('lead', n, 100, 0.02 + i * 0.25, 0.12)),
    guitar: (e) => [60, 64, 67].forEach((n, i) => e.play('guitar', n, 100, 0.02 + i * 0.25, 0.1)),
    voice: (e) => [57, 60, 64].forEach((n, i) => e.play('voice', n, 100, 0.02 + i * 0.25, 0.22)),
    drums: (e) => [DRUM.kick, DRUM.snare, DRUM.hat].forEach((n, i) => e.play('drums', n, 100, 0.02 + i * 0.25, 0.1))
  };
  const peaks = {};
  for (const id of SOUNDS) {
    const { both } = await render(1.2, phrases[id]);
    peaks[id] = peak(both);
  }
  const values = Object.values(peaks);
  const spread = 20 * Math.log10(Math.max(...values) / Math.min(...values));
  const shown = Object.entries(peaks).map(([id, value]) => id + ' ' + (20 * Math.log10(value)).toFixed(1) + ' dB').join(', ');
  assert.ok(spread <= 6, 'spread ' + spread.toFixed(1) + ' dB: ' + shown);
});

// ---------- Patches ----------

test('rendering never changes the sound settings, and a changed number applies to the next note', async () => {
  const before = JSON.stringify(PATCHES);
  await render(1, (engine) => {
    busyPattern(engine);
    engine.allOff(0.8);
  }, { patches: PATCHES });
  assert.equal(JSON.stringify(PATCHES), before, 'the shared settings are untouched');

  const patches = patchesWith({ lead: NO_ECHO });
  const { both } = await render(1.2, (engine) => {
    engine.play('lead', 60, 100, 0, 0.4);
    patches.lead.octave = 0;
    engine.play('lead', 60, 100, 0.6, 0.4);
  }, { patches });
  assert.near(pitch(part(both, 0.15, 0.35)), midiHz(72), 6, 'the first note keeps its octave');
  assert.near(pitch(part(both, 0.75, 0.95)), midiHz(60), 3, 'the next note uses the new octave');
});

// ---------- Robustness ----------

test('an unknown sound never throws: it warns once and plays nothing', async () => {
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  let result;
  try {
    result = await render(0.3, (engine) => {
      const voice = engine.noteOn('kazoo', 60, 100, 0);
      engine.noteOff(voice, 0.1);
      engine.cut(voice, 0.1);
      engine.noteOn('kazoo', 62, 100, 0);
      engine.play('kazoo', 60, 100, 0, 0.1, { slideFrom: 50 });
      engine.noteOff(null);
    });
  } finally {
    console.warn = original;
  }
  assert.equal(warnings.length, 1, 'warnings: ' + warnings.join(' | '));
  assert.equal(peak(result.both), 0);
});

test('every note is tidied up once it has ended', async () => {
  const { engine } = await render(6, (engine) => busyPattern(engine, 100));
  await settle();
  assert.equal(engine.activeSounds(), 0);
});

test('instruments() describes every sound', () => {
  const context = new OfflineAudioContext(2, RATE, RATE);
  const list = createEngine(context).instruments();
  assert.deepEqual(list.map((info) => [info.id, info.kind, info.mono]), [
    ['bass', 'synth', true], ['lead', 'synth', false], ['guitar', 'synth', false],
    ['voice', 'voice', true], ['drums', 'drums', false]
  ]);
  list.forEach((info) => {
    assert.ok(info.label && info.hint, info.id + ' has a label and a hint');
    assert.ok(info.testNote >= 41 && info.testNote <= 72, info.id + ' test key is on the keyboard');
  });
});
