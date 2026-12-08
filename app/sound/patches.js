// @ts-check
// The sounds, as plain numbers. A tuning screen may change these in place while
// the engine runs; the engine reads a sound's numbers each time a note starts,
// so changes apply from the next note played.

/**
 * One thing a person may tune on a sound. Slider ranges are in display units;
 * `scale` converts to the patch's own units (seconds). A `log` slider moves in
 * equal steps of pitch, so low values get more room.
 * @typedef {object} Setting
 * @property {string} key
 * @property {string} label
 * @property {number} [min]
 * @property {number} [max]
 * @property {number} [step]
 * @property {number} [scale]
 * @property {boolean} [log]
 * @property {number} [digits]
 * @property {[string, string][]} [options]
 * @property {(value: number) => string} [show]
 */

export const PATCHES = {
  bass: {
    label: 'Bass', kind: 'synth', mono: true, wave: 'sawtooth', octave: -1, sub: 0,
    cutoff: 450, resonance: 6, envAmount: 1.5, envAttack: 0.003, envDecay: 0.22, envSustain: 0,
    ampAttack: 0.002, ampDecay: 0.2, ampSustain: 1, ampRelease: 0.03, glide: 0.03,
    drive: 0.2, delayMix: 0, delayFeedback: 0, volume: 1,
    hint: 'Round and plucky with a little squelch. Hold one key and press another to hear it slide.',
    testNote: 48
  },
  lead: {
    label: 'Keyboard riff', kind: 'synth', mono: false, wave: 'square', octave: 1, sub: 0,
    cutoff: 500, resonance: 8, envAmount: 2.5, envAttack: 0.07, envDecay: 0.18, envSustain: 0.3,
    ampAttack: 0.003, ampDecay: 0.2, ampSustain: 1, ampRelease: 0.06, glide: 0,
    drive: 0, delayMix: 0.25, delayFeedback: 0.4, volume: 0.8,
    hint: 'A hollow, bouncy tone that goes wah on every note, with an echo. Play it short.',
    testNote: 72
  },
  guitar: {
    label: 'Guitar', kind: 'synth', mono: false, wave: 'sawtooth', octave: 0, sub: 0,
    cutoff: 900, resonance: 4, envAmount: 2.2, envAttack: 0.002, envDecay: 0.09, envSustain: 0,
    ampAttack: 0.002, ampDecay: 0.14, ampSustain: 0, ampRelease: 0.04, glide: 0,
    drive: 0.2, delayMix: 0.08, delayFeedback: 0.15, volume: 1.3,
    hint: 'A short, choppy, muted pluck that dies away quickly even while you hold the key.',
    testNote: 60
  },
  voice: {
    label: 'Talking voice', kind: 'voice', mono: true, octave: 0,
    brightness: 0.6, vowelTime: 0.18, vibratoDepth: 25, vibratoRate: 5.5,
    ampAttack: 0.01, ampRelease: 0.08, glide: 0.05,
    drive: 0.15, delayMix: 0.12, delayFeedback: 0.25, volume: 1,
    vowels: [['oo', 'ah'], ['ah', 'ee'], ['ee', 'oo'], ['oh', 'ah']],
    hint: 'A robot voice that seems to say a syllable on every note and slides between held keys.',
    testNote: 60
  },
  drums: {
    label: 'Drum machine', kind: 'drums', mono: false,
    kickLevel: 1, kickTune: 50, kickDecay: 0.4,
    snareLevel: 0.8, snareTune: 185, snareDecay: 0.18,
    clapLevel: 0.8, clapTune: 1100, clapDecay: 0.15,
    hatLevel: 0.5, hatTune: 7500, hatDecay: 0.05,
    openHatLevel: 0.45, openHatTune: 7000, openHatDecay: 0.4,
    lowTomLevel: 0.85, lowTomTune: 95, lowTomDecay: 0.3,
    highTomLevel: 0.8, highTomTune: 160, highTomDecay: 0.25,
    drive: 0.1, delayMix: 0, delayFeedback: 0, volume: 1,
    hint: 'Punchy electronic drums: kick on C, snare on D, clap on D sharp, toms on F and A, closed and open hi-hat on F sharp and A sharp.',
    testNote: 48
  }
};

/** A copy of the starting numbers, for a Reset button. */
export const DEFAULT_PATCHES = JSON.parse(JSON.stringify(PATCHES));

// ---------- What a person may tune ----------

const ms = (v) => Math.round(v * 1000) + ' ms';
const fixed = (digits, unit = '') => (v) => v.toFixed(digits) + unit;
const hz = (v) => Math.round(v) + ' Hz';
const octaves = (v) => (v > 0 ? '+' : '') + v + (Math.abs(v) === 1 ? ' octave' : ' octaves');

/** @type {Setting} */
const OCTAVE = { key: 'octave', label: 'Octave', min: -2, max: 2, step: 1, digits: 0, show: octaves };

/** @type {Setting[]} */
const ECHO_AND_LEVEL = [
  { key: 'drive', label: 'Grit', min: 0, max: 1, step: 0.01, show: fixed(2) },
  { key: 'delayMix', label: 'Echo amount', min: 0, max: 0.6, step: 0.01, show: fixed(2) },
  { key: 'delayFeedback', label: 'Echo repeats', min: 0, max: 0.7, step: 0.01, show: fixed(2) },
  { key: 'volume', label: 'Volume', min: 0.2, max: 1.5, step: 0.01, show: fixed(2) }
];

/** @type {Setting[]} */
const SYNTH = [
  OCTAVE,
  { key: 'wave', label: 'Tone', options: [['sawtooth', 'Buzzy'], ['square', 'Hollow']] },
  { key: 'sub', label: 'Extra low layer', min: 0, max: 1, step: 0.01, show: fixed(2) },
  { key: 'cutoff', label: 'Brightness', min: 100, max: 4000, step: 0.001, log: true, digits: 0, show: hz },
  { key: 'resonance', label: 'Squelch', min: 0.5, max: 15, step: 0.1, digits: 1, show: fixed(1) },
  { key: 'envAmount', label: 'Wah depth', min: 0, max: 5, step: 0.05, show: fixed(2, ' octaves') },
  { key: 'envAttack', label: 'Wah opening time', min: 1, max: 200, step: 1, scale: 1000, show: ms },
  { key: 'envDecay', label: 'Wah closing time', min: 30, max: 800, step: 1, scale: 1000, show: ms },
  { key: 'envSustain', label: 'Wah held open', min: 0, max: 1, step: 0.01, show: fixed(2) },
  { key: 'ampAttack', label: 'Fade in', min: 1, max: 200, step: 1, scale: 1000, show: ms },
  { key: 'ampDecay', label: 'Pluck length', min: 20, max: 1000, step: 1, scale: 1000, show: ms },
  { key: 'ampSustain', label: 'Level while held', min: 0, max: 1, step: 0.01, show: fixed(2) },
  { key: 'ampRelease', label: 'Fade out', min: 10, max: 400, step: 1, scale: 1000, show: ms },
  { key: 'glide', label: 'Slide time', min: 0, max: 200, step: 1, scale: 1000, show: ms },
  ...ECHO_AND_LEVEL
];

/** @type {Setting[]} */
const VOICE = [
  OCTAVE,
  { key: 'brightness', label: 'Brightness', min: 0, max: 1, step: 0.01, show: fixed(2) },
  { key: 'vowelTime', label: 'Mouth movement time', min: 30, max: 600, step: 1, scale: 1000, show: ms },
  { key: 'vibratoDepth', label: 'Wobble depth', min: 0, max: 100, step: 1, digits: 0, show: fixed(0, ' cents') },
  { key: 'vibratoRate', label: 'Wobble speed', min: 1, max: 10, step: 0.1, digits: 1, show: fixed(1, ' per second') },
  { key: 'ampAttack', label: 'Fade in', min: 1, max: 200, step: 1, scale: 1000, show: ms },
  { key: 'ampRelease', label: 'Fade out', min: 10, max: 400, step: 1, scale: 1000, show: ms },
  { key: 'glide', label: 'Slide time', min: 0, max: 200, step: 1, scale: 1000, show: ms },
  ...ECHO_AND_LEVEL
];

/** @type {[string, string][]} */
const DRUM_NAMES = [
  ['kick', 'Kick'], ['snare', 'Snare'], ['clap', 'Clap'], ['hat', 'Closed hi-hat'],
  ['openHat', 'Open hi-hat'], ['lowTom', 'Low tom'], ['highTom', 'High tom']
];

// A drum's tuning is the pitch of its body for kick, snare and toms, and the
// lowest frequency let through for clap and hats, so the ranges differ.
const TUNE_RANGES = {
  kick: [30, 120], snare: [100, 400], clap: [500, 3000], hat: [3000, 12000],
  openHat: [3000, 12000], lowTom: [50, 250], highTom: [80, 400]
};

/** @type {Setting[]} */
const DRUMS = [
  ...DRUM_NAMES.flatMap(([id, name]) => /** @type {Setting[]} */ ([
    { key: id + 'Level', label: name + ' volume', min: 0, max: 1.5, step: 0.01, show: fixed(2) },
    { key: id + 'Tune', label: name + ' pitch', min: TUNE_RANGES[id][0], max: TUNE_RANGES[id][1],
      step: 0.001, log: true, digits: 0, show: hz },
    { key: id + 'Decay', label: name + ' length', min: 10, max: 1500, step: 1, scale: 1000, show: ms }
  ])),
  { key: 'drive', label: 'Grit', min: 0, max: 1, step: 0.01, show: fixed(2) },
  { key: 'volume', label: 'Volume', min: 0.2, max: 1.5, step: 0.01, show: fixed(2) }
];

/**
 * The things a person may tune on one sound, so a tuning screen can be built
 * for any of them. An unknown sound has none.
 * @param {string} id
 * @returns {Setting[]}
 */
export function settingsFor(id) {
  const patch = PATCHES[id];
  if (!patch) return [];
  if (patch.kind === 'voice') return VOICE.slice();
  if (patch.kind === 'drums') return DRUMS.slice();
  return SYNTH.slice();
}
