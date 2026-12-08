// @ts-check
// The app's options: their defaults, the ready-made sets of them, plain words
// for a settings panel, and keeping a person's choices between visits.

import { REACTIONS, ROUTINES } from '../names.js';
import { RULE_LABELS } from './movement.js';
import { LOOP_RULE_LABELS } from './loop-rules.js';

export const DEFAULTS = Object.freeze({
  movementRule: 'pitch',
  loopRule: 'finishToggles',
  loopEntry: 'nextBar',
  sectionCarry: 'always',
  wrongNote: 'random',
  celebrate: 'cheer',
  hints: true,
  keyNames: true,
  camera: 'wide',
  qwertyDrums: false,
  anyOctave: false,
  mergeMs: 30,
  quickMs: 150,
  wrongGraceMs: 30,
  keyboard: Object.freeze({ low: 41, high: 72 }),
  selectorControllers: Object.freeze([105, 106, 107])
});

export const PRESETS = Object.freeze({
  practice: Object.freeze({}),
  teach: Object.freeze({ hints: true, wrongNote: 'shake' }),
  show: Object.freeze({ hints: false, camera: 'follow' })
});

/** Plain labels for the presets. */
export const PRESET_LABELS = {
  practice: 'Practice',
  teach: 'Learn a song',
  show: 'Live show'
};

const REACTION_LABELS = { stumble: 'Stumble', fall: 'Fall over', shake: 'Shake their heads' };
const ROUTINE_LABELS = { cheer: 'Cheer', spin: 'Spin round', wave: 'Wave' };
const titleCase = (name) => name.charAt(0).toUpperCase() + name.slice(1);
const fromLabels = (labels) => Object.keys(labels).map((value) => ({ value, label: labels[value] }));

/**
 * @typedef {object} OptionInfo
 * @property {string} label
 * @property {string} help                 One plain sentence.
 * @property {'choice' | 'onOff' | 'number'} kind
 * @property {{ value: string, label: string }[]} [choices]   For 'choice'.
 * @property {number} [min]                For 'number'.
 * @property {number} [max]
 * @property {number} [step]
 * @property {string} [unit]
 */

/** Every option a person may change, described for a settings panel. @type {Record<string, OptionInfo>} */
export const OPTION_INFO = {
  movementRule: {
    label: 'How the dancers move',
    help: 'What the dancers do with each note you play.',
    kind: 'choice',
    choices: fromLabels(RULE_LABELS)
  },
  loopRule: {
    label: 'Repeating a part',
    help: 'How a part starts and stops playing over and over by itself.',
    kind: 'choice',
    choices: fromLabels(LOOP_RULE_LABELS)
  },
  loopEntry: {
    label: 'When a repeat joins in',
    help: 'Whether a part that starts repeating waits for the start of the next bar or only for the next small step.',
    kind: 'choice',
    choices: [
      { value: 'nextBar', label: 'At the start of the next bar' },
      { value: 'nextStep', label: 'At once, on the next small step' }
    ]
  },
  sectionCarry: {
    label: 'When the section changes',
    help: 'Whether every part that is repeating carries on with its part for the new section, or only the parts you have played through.',
    kind: 'choice',
    choices: [
      { value: 'always', label: 'Every repeating part carries on' },
      { value: 'earned', label: 'Only parts you have played through carry on' }
    ]
  },
  wrongNote: {
    label: 'On a wrong note',
    help: 'What the dancers do when you press a key the part does not have there.',
    kind: 'choice',
    choices: [{ value: 'random', label: 'Something different each time' }]
      .concat(REACTIONS.map((name) => ({ value: name, label: REACTION_LABELS[name] || titleCase(name) })))
      .concat([{ value: 'none', label: 'Nothing' }])
  },
  celebrate: {
    label: 'When a part is played through',
    help: 'What the dancers do when you get to the end of their part.',
    kind: 'choice',
    choices: ROUTINES.map((name) => ({ value: name, label: ROUTINE_LABELS[name] || titleCase(name) }))
      .concat([{ value: 'none', label: 'Nothing' }])
  },
  hints: {
    label: 'Show the next keys',
    help: 'Lights up the keys to press next on the keyboard on screen.',
    kind: 'onOff'
  },
  keyNames: {
    label: 'Name every key',
    help: 'Writes the name of each key on the picture of the keyboard. Switched off, only the C keys are named.',
    kind: 'onOff'
  },
  camera: {
    label: 'View',
    help: 'Whether you always see the whole stage, or the view moves in on the group being played.',
    kind: 'choice',
    choices: [
      { value: 'wide', label: 'The whole stage' },
      { value: 'follow', label: 'Move in on the group being played' }
    ]
  },
  qwertyDrums: {
    label: 'Drums on the computer keys',
    help: 'Lets you play the drums on the computer keyboard as well.',
    kind: 'onOff'
  },
  anyOctave: {
    label: 'Any octave counts',
    help: 'Accepts the right note higher or lower on the keyboard, for when its octave buttons were pressed.',
    kind: 'onOff'
  },
  mergeMs: {
    label: 'One finger on two keys',
    help: 'Two keys pressed closer together than this count as one press.',
    kind: 'number', min: 0, max: 100, step: 5, unit: 'thousandths of a second'
  },
  wrongGraceMs: {
    label: 'Wait before a wrong note',
    help: 'How long a stray key waits for the right one before it counts as a wrong note.',
    kind: 'number', min: 0, max: 100, step: 5, unit: 'thousandths of a second'
  },
  quickMs: {
    label: 'Quick notes',
    help: 'Notes closer together than this make smaller hops.',
    kind: 'number', min: 50, max: 400, step: 10, unit: 'thousandths of a second'
  }
};

/**
 * Options that only matter while a part is being followed or the dancers are
 * on show. In free play (the kitten stage) the options panel leaves them out.
 */
export const LESSON_OPTIONS = Object.freeze([
  'movementRule', 'loopRule', 'sectionCarry', 'wrongNote', 'celebrate', 'hints', 'camera',
  'anyOctave', 'mergeMs', 'wrongGraceMs', 'quickMs'
]);

/** True when `value` is one the option accepts. */
function isValid(name, value) {
  const info = OPTION_INFO[name];
  if (!info) return false;
  if (info.kind === 'onOff') return typeof value === 'boolean';
  if (info.kind === 'number') {
    return typeof value === 'number' && Number.isFinite(value) &&
      value >= /** @type {number} */ (info.min) && value <= /** @type {number} */ (info.max);
  }
  return /** @type {{ value: string }[]} */ (info.choices).some((choice) => choice.value === value);
}

/** Only the options that a person may change and whose values are allowed. */
function validOnly(options) {
  /** @type {Record<string, any>} */
  const clean = {};
  if (!options || typeof options !== 'object') return clean;
  for (const name of Object.keys(OPTION_INFO)) {
    if (Object.prototype.hasOwnProperty.call(options, name) && isValid(name, options[name])) clean[name] = options[name];
  }
  return clean;
}

/**
 * The defaults, then the preset, then the person's own choices. Unknown
 * presets count as 'practice'; bad overrides are left out.
 * @param {string} [presetName]
 * @param {Record<string, any>} [overrides]
 */
export function resolveConfig(presetName = 'practice', overrides = {}) {
  const preset = PRESETS[presetName] || PRESETS.practice;
  return Object.assign({}, DEFAULTS, {
    keyboard: Object.assign({}, DEFAULTS.keyboard),
    selectorControllers: DEFAULTS.selectorControllers.slice()
  }, preset, validOnly(overrides));
}

const STORAGE_KEY = 'music-fun.options';

/**
 * The choices saved earlier. Broken or missing data gives {}, never an error.
 * @param {{ getItem(key: string): string | null } | null | undefined} storage
 * @returns {Record<string, any>}
 */
export function loadSavedOptions(storage) {
  try {
    const text = storage ? storage.getItem(STORAGE_KEY) : null;
    return text ? validOnly(JSON.parse(text)) : {};
  } catch (err) {
    return {};
  }
}

/**
 * Keeps the changeable options for the next visit. Returns false when the
 * storage refused (it may be full or switched off).
 * @param {{ setItem(key: string, value: string): void } | null | undefined} storage
 * @param {Record<string, any>} options
 */
export function saveOptions(storage, options) {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(validOnly(options)));
    return true;
  } catch (err) {
    return false;
  }
}
