// @ts-check
// The sound engine. Everything is synthesized; nothing is loaded.
//
// The chain, on any audio context, live or offline:
// each note's sources -> its filters -> its own level -> the sound's bus
// (drive, stereo echo) -> shared sweep filter -> soft clip -> master -> output.
// Every call that makes or changes sound takes a time on that context's clock.

import { DRUM_KEYS } from '../names.js';
import { PATCHES } from './patches.js';

/** @typedef {import('../types.js').Engine} Engine */
/** @typedef {import('../types.js').Voice} Voice */
/** @typedef {import('../types.js').InstrumentInfo} InstrumentInfo */

export const PEAK = 0.25;        // loudest a single key gets
export const FLOOR = 0.35;       // the softest hit plays at this fraction of PEAK, so it stays audible
export const MAX_VOICES = 10;    // most held keys sounding at once on a sound that plays many
const FILTER_MIN = 20;           // Hz, lowest filter frequency ever scheduled
const FILTER_MAX = 18000;        // Hz, highest
const SWEEP_CLOSED = 300;        // Hz, where the mod wheel closes the sweep filter at its top
const CUT_TIME = 0.005;          // seconds for cut and allOff to reach silence
const MIN_SLIDE = 0.03;          // seconds: a slide asked for by play() is always heard
const ECHO_MAX = 1;              // seconds, the longest echo a delay line can hold
const ECHO_QUIET = ECHO_MAX + 0.05;  // after allOff the echo stays shut this long, until its lines are empty
const TEMPO_MIN = 30;            // slower would need echoes longer than ECHO_MAX
const TEMPO_MAX = 300;
const VIBRATO_FADE = 0.25;       // seconds for the voice's wobble to come in
const VOICE_MAKEUP = 3.6;        // narrow vowel filters let little through; this brings the voice up to the others
const DRUM_MAKEUP = 1.6;         // a drum hit is short, so it may start louder than a held note
const NOISE_SEED = 0x2f6b1d3;

// Vowel shapes as the three strongest bands of a sung vowel, in Hz.
const VOWELS = {
  ah: [730, 1090, 2440],
  ee: [270, 2290, 3010],
  oo: [300, 870, 2240],
  oh: [570, 840, 2410],
  eh: [530, 1840, 2480],
  uh: [640, 1190, 2390],
  ih: [390, 1990, 2550]
};
const VOWEL_Q = [6, 9, 12];

// Which drum each place within the octave plays, with gaps left empty.
const DRUM_BY_PLACE = (() => {
  /** @type {(string | undefined)[]} */
  const table = new Array(12).fill(undefined);
  Object.entries(DRUM_KEYS).forEach(([name, place]) => { table[place] = name; });
  return table;
})();

/**
 * How loud a key is for its strength, 1 to 127. A light touch stays clearly audible.
 * @param {number} velocity
 */
export function loudness(velocity) {
  return PEAK * (FLOOR + (1 - FLOOR) * Math.pow(velocity / 127, 0.8));
}

function noteFrequency(note, octave) {
  return 440 * Math.pow(2, (note - 69) / 12 + (Number.isFinite(octave) ? Math.round(octave) : 0));
}

// A finite number of at least `floor`, whatever was passed in.
function atLeast(value, floor) {
  return Number.isFinite(value) ? Math.max(floor, value) : floor;
}

function clampFilter(hz) {
  return Number.isFinite(hz) ? Math.min(FILTER_MAX, Math.max(FILTER_MIN, hz)) : FILTER_MAX;
}

function cleanVelocity(velocity) {
  return Number.isFinite(velocity) ? Math.min(127, Math.max(1, velocity)) : 100;
}

function clampTempo(bpm) {
  return Number.isFinite(bpm) ? Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, bpm)) : 120;
}

/**
 * The drum a key plays: its place within the octave, or the nearest drum below.
 * @param {number} note
 */
export function drumFor(note) {
  const place = ((Math.round(note) % 12) + 12) % 12;
  for (let down = 0; down < 12; down++) {
    const name = DRUM_BY_PLACE[(place - down + 12) % 12];
    if (name) return name;
  }
  return 'kick';
}

// Soft saturation. Quiet sounds pass almost unchanged; strength 0 is a straight line.
function driveCurve(drive) {
  const size = 2049;
  const curve = new Float32Array(size);
  const k = atLeast(drive, 0) * 16;
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    curve[i] = k < 0.001 ? x : Math.tanh(k * x) / k;
  }
  return curve;
}

// The last stage: peaks bend over gently instead of clipping.
function softClipCurve() {
  const size = 2049;
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    curve[i] = Math.tanh(2 * x) / 2;
  }
  return curve;
}

// A small seeded generator, so the noise and so every drum render is the same each time.
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stops scheduled changes after `when` and keeps the value the parameter has then.
// It may leave no event at `when` itself, so follow it with setTargetAtTime or
// setValueAtTime, never a ramp: a ramp would start from the event before.
function hold(param, when) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
  else param.cancelScheduledValues(when);
}

// Brings a parameter to exactly zero in about CUT_TIME, from whatever it is doing.
function fadeOut(param, when) {
  hold(param, when);
  param.setTargetAtTime(0, when, CUT_TIME / 4);
  param.setValueAtTime(0, when + CUT_TIME * 2);
}

/**
 * @param {BaseAudioContext} context
 * @param {{ patches?: Record<string, any>, tempo?: number }} [options]
 * @returns {Engine & { activeSounds: () => number }}
 */
export function createEngine(context, { patches = PATCHES, tempo = 120 } = {}) {
  let eighth = 60 / clampTempo(tempo) / 2;

  const master = context.createGain();
  master.gain.value = 0.8;
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  const softClip = context.createWaveShaper();
  softClip.curve = softClipCurve();
  softClip.oversample = '2x';
  const sweep = context.createBiquadFilter();
  sweep.type = 'lowpass';
  sweep.frequency.value = FILTER_MAX;
  sweep.Q.value = 0.707;
  sweep.connect(softClip);
  softClip.connect(master);
  master.connect(context.destination);
  master.connect(analyser);

  const buses = new Map();      // instrument id -> its bus
  const live = new Set();       // every sound that may still make a sound, started or not
  const held = new Map();       // instrument id -> held voices of a sound that plays many
  const monos = new Map();      // instrument id -> { sound, stack } of a sound that plays one at a time
  const vowelSteps = new Map(); // instrument id -> how many syllables it has said
  const openHats = new Set();
  /** @type {number[]} */
  let closedHatTimes = [];
  const warned = new Set();
  /** @type {AudioBuffer | null} */
  let noiseBuffer = null;

  function at(when) {
    return Math.max(0, Number.isFinite(when) ? when : context.currentTime);
  }

  function warnOnce(key, message) {
    if (warned.has(key)) return;
    warned.add(key);
    console.warn(message);
  }

  // ---------- Buses ----------

  // One bus per sound: drive, a dry path, and a stereo echo, all feeding the sweep filter.
  function makeBus(patch) {
    const input = context.createGain();
    const shaper = context.createWaveShaper();
    shaper.curve = driveCurve(patch.drive);
    shaper.oversample = '2x';
    input.connect(shaper);
    shaper.connect(sweep);

    const send = context.createGain();
    send.gain.value = Math.min(1, atLeast(patch.delayMix, 0));
    shaper.connect(send);

    const feedbacks = [];
    const delays = [];
    const mutes = [];
    [[1, -1], [1.5, 1]].forEach(([eighths, pan]) => {
      const delay = context.createDelay(ECHO_MAX);
      delay.delayTime.value = eighth * eighths;
      const tone = context.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 3000;
      const feedback = context.createGain();
      feedback.gain.value = Math.min(0.9, atLeast(patch.delayFeedback, 0));
      // Lets allOff shut the echo at once; at 1 it changes nothing.
      const mute = context.createGain();
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      send.connect(delay);
      delay.connect(tone);
      tone.connect(feedback);
      feedback.connect(delay);
      tone.connect(mute);
      mute.connect(panner);
      panner.connect(sweep);
      feedbacks.push(feedback);
      delays.push({ delay, eighths });
      mutes.push(mute);
    });
    return { input, shaper, send, feedbacks, delays, mutes, drive: patch.drive, quietUntil: 0 };
  }

  function busFor(id) {
    if (!buses.has(id)) buses.set(id, makeBus(patches[id]));
    return buses.get(id);
  }

  // Brings a bus in line with its sound's current drive and echo settings.
  function tuneBus(bus, patch, when) {
    if (patch.drive !== bus.drive) {
      bus.shaper.curve = driveCurve(patch.drive);
      bus.drive = patch.drive;
    }
    const from = Math.max(when, bus.quietUntil);
    bus.send.gain.setTargetAtTime(Math.min(1, atLeast(patch.delayMix, 0)), from, 0.01);
    const feedback = Math.min(0.9, atLeast(patch.delayFeedback, 0));
    bus.feedbacks.forEach((node) => node.gain.setTargetAtTime(feedback, from, 0.01));
  }

  Object.keys(patches).forEach(busFor);

  // ---------- Sounds: what actually makes the noise ----------

  // Every sound has: sources, nodes, level (its last gain), start, stopAt, released, cutAt.
  function track(sound) {
    sound.stopAt = Infinity;
    sound.cutAt = Infinity;
    sound.released = false;
    live.add(sound);
    sound.sources[0].onended = () => {
      sound.nodes.forEach((node) => node.disconnect());
      live.delete(sound);
      openHats.delete(sound);
    };
    return sound;
  }

  function stopSources(sound, time) {
    if (time >= sound.stopAt) return;
    sound.stopAt = time;
    sound.sources.forEach((source) => source.stop(time));
  }

  function startSynth(id, patch, note, velocity, when) {
    const p = Object.assign({}, patch);  // this sound keeps the settings it started with
    const bus = busFor(id);
    tuneBus(bus, patch, when);

    const freq = noteFrequency(note, p.octave);
    const main = context.createOscillator();
    main.type = p.wave === 'square' ? 'square' : 'sawtooth';
    main.frequency.value = freq;
    const sources = [main];
    const pitched = [{ osc: main, ratio: 1 }];

    const filterA = context.createBiquadFilter();
    filterA.type = 'lowpass';
    filterA.Q.value = atLeast(p.resonance, 0.1);
    const filterB = context.createBiquadFilter();
    filterB.type = 'lowpass';
    filterB.Q.value = 0.707;
    const level = context.createGain();

    main.connect(filterA);
    let sub = null;
    let subGain = null;
    if (p.sub > 0) {
      sub = context.createOscillator();
      sub.type = 'square';
      sub.frequency.value = freq / 2;
      subGain = context.createGain();
      subGain.gain.value = p.sub;
      sub.connect(subGain);
      subGain.connect(filterA);
      sources.push(sub);
      pitched.push({ osc: sub, ratio: 0.5 });
    }
    filterA.connect(filterB);
    filterB.connect(level);
    level.connect(bus.input);

    // Filter envelope: both filters follow the same curve.
    const base = clampFilter(p.cutoff);
    const peak = clampFilter(p.cutoff * Math.pow(2, p.envAmount));
    const rest = clampFilter(p.cutoff * Math.pow(2, p.envAmount * p.envSustain));
    const attack = atLeast(p.envAttack, 0.001);
    const decay = atLeast(p.envDecay, 0.01) / 3;
    [filterA, filterB].forEach((filter) => {
      filter.frequency.setValueAtTime(base, when);
      filter.frequency.exponentialRampToValueAtTime(peak, when + attack);
      filter.frequency.setTargetAtTime(rest, when + attack, decay);
    });

    // Level envelope: a short rise, then held until release, or dying away for a pluck.
    const ampAttack = atLeast(p.ampAttack, 0.001);
    const top = loudness(velocity) * atLeast(p.volume, 0);
    level.gain.setValueAtTime(0, when);
    level.gain.linearRampToValueAtTime(top, when + ampAttack);
    const sustain = Number.isFinite(p.ampSustain) ? p.ampSustain : 1;
    const ampDecay = atLeast(p.ampDecay, 0.005);
    if (sustain < 1) level.gain.setTargetAtTime(top * Math.max(0, sustain), when + ampAttack, ampDecay / 3);

    const nodes = [main, sub, subGain, filterA, filterB, level].filter(Boolean);
    sources.forEach((osc) => osc.start(when));
    const sound = track({ kind: 'synth', id, p, sources, pitched, nodes, level, start: when });
    // A pluck that has died away need not keep running while the key stays down.
    if (sustain <= 0) stopSources(sound, when + ampAttack + ampDecay * 3 + 0.02);
    return sound;
  }

  function nextVowels(id, p) {
    const list = Array.isArray(p.vowels) && p.vowels.length ? p.vowels : [['ah', 'ah']];
    const step = vowelSteps.get(id) || 0;
    vowelSteps.set(id, step + 1);
    const pair = list[step % list.length];
    return Array.isArray(pair) ? pair : [pair, pair];
  }

  // Where a vowel band is at a given time, from the movement last scheduled on it.
  function bandAt(move, i, time) {
    if (time <= move.start) return move.from[i];
    if (time >= move.end) return move.to[i];
    return move.from[i] * Math.pow(move.to[i] / move.from[i], (time - move.start) / (move.end - move.start));
  }

  // Moves the vowel bands from the first shape of the pair to the second: one syllable.
  function sayVowels(sound, pair, when, fresh) {
    const from = VOWELS[pair[0]] || VOWELS.ah;
    const to = VOWELS[pair[1]] || from;
    const start = fresh ? when : when + 0.02;
    const end = start + atLeast(sound.p.vowelTime, 0.02);
    sound.bands.forEach((band, i) => {
      const param = band.frequency;
      if (fresh) {
        param.setValueAtTime(from[i], when);
      } else {
        // A short move to the new first shape, starting from exactly where the band is.
        hold(param, when);
        param.setValueAtTime(bandAt(sound.vowelMove, i, when), when);
        param.linearRampToValueAtTime(from[i], start);
      }
      param.exponentialRampToValueAtTime(to[i], end);
    });
    sound.vowelMove = { from, to, start, end };
  }

  function startVoice(id, patch, note, velocity, when) {
    const p = Object.assign({}, patch);
    const bus = busFor(id);
    tuneBus(bus, patch, when);

    const source = context.createOscillator();
    source.type = 'sawtooth';
    source.frequency.value = noteFrequency(note, p.octave);
    const wobble = context.createOscillator();
    wobble.type = 'sine';
    wobble.frequency.value = atLeast(p.vibratoRate, 0.1);
    const wobbleDepth = context.createGain();
    wobbleDepth.gain.setValueAtTime(0, when);
    wobbleDepth.gain.linearRampToValueAtTime(atLeast(p.vibratoDepth, 0), when + VIBRATO_FADE);
    wobble.connect(wobbleDepth);
    wobbleDepth.connect(source.detune);

    const level = context.createGain();
    const bright = Math.min(1, atLeast(p.brightness, 0));
    const bandLevels = [1, 0.35 + 0.65 * bright, 0.1 + 0.6 * bright];
    const bands = [];
    const nodes = [source, wobble, wobbleDepth, level];
    VOWEL_Q.forEach((q, i) => {
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = q;
      const bandLevel = context.createGain();
      bandLevel.gain.value = bandLevels[i];
      source.connect(band);
      band.connect(bandLevel);
      bandLevel.connect(level);
      bands.push(band);
      nodes.push(band, bandLevel);
    });
    level.connect(bus.input);

    const ampAttack = atLeast(p.ampAttack, 0.001);
    level.gain.setValueAtTime(0, when);
    level.gain.linearRampToValueAtTime(loudness(velocity) * atLeast(p.volume, 0) * VOICE_MAKEUP, when + ampAttack);

    source.start(when);
    wobble.start(when);
    const sound = track({
      kind: 'voice', id, p, sources: [source, wobble], pitched: [{ osc: source, ratio: 1 }],
      bands, nodes, level, start: when
    });
    sayVowels(sound, nextVowels(id, p), when, true);
    return sound;
  }

  function startSound(id, patch, note, velocity, when) {
    return patch.kind === 'voice'
      ? startVoice(id, patch, note, velocity, when)
      : startSynth(id, patch, note, velocity, when);
  }

  // Slides a sound to another note. A talking voice says a new syllable as it goes.
  function glideTo(sound, note, when, { slide = false, syllable = true } = {}) {
    if (sound.released) return;
    const freq = noteFrequency(note, sound.p.octave);
    let glide = atLeast(sound.p.glide, 0);
    if (slide) glide = Math.max(glide, MIN_SLIDE);
    sound.pitched.forEach(({ osc, ratio }) => {
      if (glide > 0) osc.frequency.setTargetAtTime(freq * ratio, when, glide / 3);
      else osc.frequency.setValueAtTime(freq * ratio, when);
    });
    if (sound.kind === 'voice' && syllable) sayVowels(sound, nextVowels(sound.id, sound.p), when, false);
  }

  function release(sound, when) {
    if (sound.released || sound.kind === 'drum') return;
    sound.released = true;
    const gain = sound.level.gain;
    hold(gain, when);
    const time = atLeast(sound.p.ampRelease, 0.01);
    gain.setTargetAtTime(0, when, time / 3);
    stopSources(sound, when + time * 4 + 0.02);
  }

  function cutSound(sound, when) {
    if (when >= sound.cutAt) return;
    sound.cutAt = when;
    sound.released = true;
    const gain = sound.level.gain;
    if (when <= sound.start) {
      gain.cancelScheduledValues(when);
      gain.setValueAtTime(0, when);
      stopSources(sound, when);
      return;
    }
    fadeOut(gain, when);
    stopSources(sound, when + CUT_TIME * 2 + 0.002);
  }

  // ---------- Drums ----------

  function noise() {
    if (!noiseBuffer) {
      const length = context.sampleRate;
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      const random = seededRandom(NOISE_SEED);
      for (let i = 0; i < length; i++) data[i] = random() * 2 - 1;
    }
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    return source;
  }

  // A quick rise, then an exponential fall that lands on exactly zero, so the
  // hit is silent before its sources stop and nothing depends on when they are tidied up.
  function hitEnvelope(param, when, peak, decay) {
    const top = Math.max(peak, 1e-6);
    param.setValueAtTime(0, when);
    param.linearRampToValueAtTime(top, when + 0.001);
    param.exponentialRampToValueAtTime(top * 0.001, when + 0.001 + decay);
    param.linearRampToValueAtTime(0, when + 0.011 + decay);
    return when + 0.011 + decay;
  }

  function clapEnvelope(param, when, peak, decay) {
    const top = Math.max(peak, 1e-6);
    param.setValueAtTime(0, when);
    // Three quick slaps, like several hands, then the ring of the room.
    for (let i = 0; i < 3; i++) {
      const t = when + i * 0.011;
      param.linearRampToValueAtTime(top, t + 0.001);
      param.exponentialRampToValueAtTime(top * 0.1, t + 0.01);
    }
    const tail = when + 0.033;
    param.linearRampToValueAtTime(top * 0.8, tail + 0.001);
    param.exponentialRampToValueAtTime(top * 0.0008, tail + 0.001 + decay);
    param.linearRampToValueAtTime(0, tail + 0.011 + decay);
    return tail + 0.011 + decay;
  }

  // Each builder returns its parts: a source, an optional filter, an envelope shape.
  function drumParts(name, tune, decay, peak, when) {
    const parts = [];
    const tone = (type, from, to, fall, share, length) => {
      const osc = context.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(from, when);
      osc.frequency.exponentialRampToValueAtTime(to, when + fall);
      parts.push({ source: osc, filter: null, peak: peak * share, decay: length, offset: 0 });
    };
    const hiss = (type, hz, q, share, length, offset, shape = hitEnvelope) => {
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = clampFilter(hz);
      filter.Q.value = q;
      parts.push({ source: noise(), filter, peak: peak * share, decay: length, offset, shape });
    };
    if (name === 'kick') {
      tone('sine', tune * 3, tune, 0.07, 1, decay);
      hiss('lowpass', 3000, 0.7, 0.25, 0.004, 0);
    } else if (name === 'snare') {
      tone('triangle', tune, tune * 0.8, 0.05, 0.6, decay * 0.6);
      hiss('highpass', 1500, 0.7, 0.9, decay, 0.1);
    } else if (name === 'clap') {
      hiss('bandpass', tune, 1.2, 1, decay, 0.2, clapEnvelope);
    } else if (name === 'hat' || name === 'openHat') {
      hiss('highpass', tune, 0.7, 1, decay, name === 'hat' ? 0.3 : 0.4);
    } else {
      tone('sine', tune * 1.5, tune, 0.1, 1, decay);
    }
    return parts;
  }

  function startDrum(id, patch, note, velocity, when) {
    const bus = busFor(id);
    tuneBus(bus, patch, when);
    const name = drumFor(note);
    const tune = atLeast(patch[name + 'Tune'], 20);
    const decay = atLeast(patch[name + 'Decay'], 0.01);
    const peak = loudness(velocity) * atLeast(patch.volume, 0) * atLeast(patch[name + 'Level'], 0) * DRUM_MAKEUP;

    const level = context.createGain();  // stays at 1 unless the hit is cut
    level.connect(bus.input);
    const sources = [];
    const nodes = [level];
    let end = when;
    drumParts(name, tune, decay, peak, when).forEach((part) => {
      const envelope = context.createGain();
      const shape = part.shape || hitEnvelope;
      end = Math.max(end, shape(envelope.gain, when, part.peak, part.decay));
      if (part.filter) {
        part.source.connect(part.filter);
        part.filter.connect(envelope);
        nodes.push(part.filter);
      } else {
        part.source.connect(envelope);
      }
      envelope.connect(level);
      part.source.start(when, part.offset);
      sources.push(part.source);
      nodes.push(part.source, envelope);
    });
    const sound = track({ kind: 'drum', id, name, sources, nodes, level, start: when, end });
    stopSources(sound, end + 0.01);
    chokeHats(sound, name, when, end);
    return sound;
  }

  // A closed hi-hat cuts off an open one that is still ringing, whichever was scheduled first.
  function chokeHats(sound, name, when, end) {
    const old = context.currentTime - 2;
    closedHatTimes = closedHatTimes.filter((time) => time > old);
    if (name === 'hat') {
      openHats.forEach((open) => {
        if (open.start < when && open.end > when) cutSound(open, when);
      });
      closedHatTimes.push(when);
    } else if (name === 'openHat') {
      const later = closedHatTimes.filter((time) => time > when && time < end);
      if (later.length) cutSound(sound, Math.min(...later));
      openHats.add(sound);
    }
  }

  // ---------- Voices: what the caller holds on to ----------

  function silent(instrument, why) {
    warnOnce(instrument + '|' + why, 'Sound engine: ' + why + ' "' + instrument + '"; playing nothing.');
    return { instrument, mode: 'silent', done: true, sound: null };
  }

  // Runs one note's work so that a bad number in a sound can never stop the show.
  function guarded(instrument, fn) {
    try {
      return fn();
    } catch (err) {
      return silent(instrument, 'could not play (' + (err && err.message ? err.message : err) + ')');
    }
  }

  function monoOn(id, patch, note, velocity, when) {
    let state = monos.get(id);
    if (!state) {
      state = { sound: null, stack: [] };
      monos.set(id, state);
    }
    if (state.sound && state.stack.length && !state.sound.released) glideTo(state.sound, note, when);
    else state.sound = startSound(id, patch, note, velocity, when);
    const voice = { instrument: id, note, mode: 'mono', done: false, sound: state.sound };
    state.stack.push(voice);
    return voice;
  }

  // Letting go of the top key slides back to the one below it; the last key ends the note.
  function monoOff(voice, when) {
    const state = monos.get(voice.instrument);
    voice.done = true;
    if (!state) return;
    const index = state.stack.indexOf(voice);
    if (index < 0) return;
    const wasTop = index === state.stack.length - 1;
    state.stack.splice(index, 1);
    if (!state.sound) return;
    if (!state.stack.length) {
      release(state.sound, when);
      state.sound = null;
    } else if (wasTop) {
      glideTo(state.sound, state.stack[state.stack.length - 1].note, when);
    }
  }

  // The oldest held key goes first when there are too many.
  function polyOn(id, patch, note, velocity, when) {
    let list = held.get(id);
    if (!list) {
      list = [];
      held.set(id, list);
    }
    while (list.length >= MAX_VOICES) {
      const oldest = list.shift();
      oldest.done = true;
      release(oldest.sound, when);
    }
    const voice = { instrument: id, note, mode: 'held', done: false, sound: startSound(id, patch, note, velocity, when) };
    list.push(voice);
    return voice;
  }

  function forget(voice) {
    if (voice.mode === 'held') {
      const list = held.get(voice.instrument) || [];
      const index = list.indexOf(voice);
      if (index >= 0) list.splice(index, 1);
    } else if (voice.mode === 'mono') {
      const state = monos.get(voice.instrument);
      if (state && state.sound === voice.sound) {
        state.stack.forEach((other) => { other.done = true; });
        state.stack = [];
        state.sound = null;
      }
    }
    voice.done = true;
  }

  /** @type {Engine['noteOn']} */
  function noteOn(instrument, note, velocity, when) {
    const patch = patches[instrument];
    if (!patch) return silent(instrument, 'no sound called');
    if (!Number.isFinite(note)) return silent(instrument, 'a note that is not a number for');
    return guarded(instrument, () => {
      const time = at(when);
      const strength = cleanVelocity(velocity);
      if (patch.kind === 'drums') {
        return { instrument, note, mode: 'drum', done: false, sound: startDrum(instrument, patch, note, strength, time) };
      }
      if (patch.mono) return monoOn(instrument, patch, note, strength, time);
      return polyOn(instrument, patch, note, strength, time);
    });
  }

  /** @type {Engine['noteOff']} */
  function noteOff(voice, when) {
    const v = /** @type {any} */ (voice);
    if (!v || v.done || v.mode === 'drum' || v.mode === 'silent') return;
    guarded(v.instrument, () => {
      const time = at(when);
      if (v.mode === 'mono') {
        monoOff(v, time);
      } else {
        forget(v);
        release(v.sound, time);
      }
    });
  }

  /** @type {Engine['play']} */
  function play(instrument, note, velocity, when, seconds, options = {}) {
    const patch = patches[instrument];
    if (!patch) return silent(instrument, 'no sound called');
    if (!Number.isFinite(note)) return silent(instrument, 'a note that is not a number for');
    return guarded(instrument, () => {
      const time = at(when);
      const strength = cleanVelocity(velocity);
      if (patch.kind === 'drums') {
        return { instrument, note, mode: 'drum', done: false, sound: startDrum(instrument, patch, note, strength, time) };
      }
      const from = options && Number.isFinite(options.slideFrom) ? /** @type {number} */ (options.slideFrom) : null;
      const sound = startSound(instrument, patch, from === null ? note : from, strength, time);
      if (from !== null) glideTo(sound, note, time, { slide: true, syllable: false });
      release(sound, time + atLeast(seconds, 0.005));
      return { instrument, note, mode: 'play', done: false, sound };
    });
  }

  /** @type {Engine['cut']} */
  function cut(voice, when) {
    const v = /** @type {any} */ (voice);
    if (!v || !v.sound) return;
    guarded(v.instrument, () => {
      forget(v);
      cutSound(v.sound, at(when));
    });
  }

  /** @type {Engine['allOff']} */
  function allOff(when) {
    const time = at(when);
    live.forEach((sound) => cutSound(sound, time));
    held.forEach((list) => list.forEach((voice) => { voice.done = true; }));
    held.clear();
    monos.forEach((state) => state.stack.forEach((voice) => { voice.done = true; }));
    monos.clear();
    closedHatTimes = [];
    vowelSteps.clear();
    buses.forEach((bus) => {
      [bus.send, ...bus.feedbacks].forEach((node) => fadeOut(node.gain, time));
      // Nothing new enters the echo lines, so once they have played out they are empty and may open again.
      bus.quietUntil = Math.max(bus.quietUntil, time + ECHO_QUIET);
      bus.mutes.forEach((mute) => {
        fadeOut(mute.gain, time);
        mute.gain.setValueAtTime(0, bus.quietUntil);
        mute.gain.linearRampToValueAtTime(1, bus.quietUntil + 0.01);
      });
    });
  }

  /** @type {Engine['setSweep']} */
  function setSweep(amount, when) {
    const a = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
    const hz = FILTER_MAX * Math.pow(SWEEP_CLOSED / FILTER_MAX, a);
    sweep.frequency.setTargetAtTime(hz, at(when), 0.02);
  }

  /** @type {Engine['setTempo']} */
  function setTempo(bpm) {
    eighth = 60 / clampTempo(bpm) / 2;
    const now = context.currentTime;
    buses.forEach((bus) => bus.delays.forEach(({ delay, eighths }) => {
      delay.delayTime.setValueAtTime(eighth * eighths, now);
    }));
  }

  /** @type {Engine['instruments']} */
  function instruments() {
    return Object.keys(patches).map((id) => {
      const patch = patches[id];
      const kind = patch.kind === 'voice' || patch.kind === 'drums' ? patch.kind : 'synth';
      return {
        id,
        label: String(patch.label || id),
        kind,
        mono: kind !== 'drums' && Boolean(patch.mono),
        hint: String(patch.hint || ''),
        testNote: Number.isFinite(patch.testNote) ? patch.testNote : 60
      };
    });
  }

  return {
    context,
    master,
    analyser,
    noteOn,
    noteOff,
    play,
    cut,
    allOff,
    setSweep,
    setTempo,
    instruments,
    /** How many sounds are still scheduled or sounding. Not part of the contract; for tests and a long show's health. */
    activeSounds: () => live.size
  };
}
