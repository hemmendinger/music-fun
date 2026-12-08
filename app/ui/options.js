// @ts-check
// The options panel, generated from OPTION_INFO: the ready-made sets, every
// option, the finale and Stage only. Every change is saved for the next visit.
//
// In free play the options for learning a part and for the dancers are put
// away, as they do nothing there.

import { h, setText, setAttr, setHidden, foldPanel } from './dom.js';
import { OPTION_INFO, PRESET_LABELS, LESSON_OPTIONS, saveOptions } from '../core/config.js';

/** @typedef {import('../session/snapshot.js').Snapshot} Snapshot */
/** @typedef {import('../session.js').Session} Session */

/** The computer letters that play the drums, and the key each sends. */
export const DRUM_LETTERS = [
  { code: 'KeyA', letter: 'A', note: 60, name: 'kick' },
  { code: 'KeyS', letter: 'S', note: 62, name: 'snare' },
  { code: 'KeyD', letter: 'D', note: 63, name: 'clap' },
  { code: 'KeyF', letter: 'F', note: 65, name: 'low tom' },
  { code: 'KeyJ', letter: 'J', note: 66, name: 'closed hi-hat' },
  { code: 'KeyK', letter: 'K', note: 70, name: 'open hi-hat' },
  { code: 'KeyL', letter: 'L', note: 69, name: 'high tom' }
];

/**
 * @param {{
 *   run: (fn: (session: Session) => void) => void,
 *   snapshot: () => Snapshot,
 *   storage: Storage | null,
 *   setStageOnly: (on: boolean) => void,
 *   keys: Record<string, string>
 * }} host
 */
export function createOptionsPanel(host) {
  const { details, body } = foldPanel('Options', 'options');
  details.classList.add('panel');

  const save = () => saveOptions(host.storage, host.snapshot().options);

  /** @type {Map<string, HTMLButtonElement>} */
  const presetButtons = new Map();
  const presets = h('div', { className: 'actions' }, Object.keys(PRESET_LABELS).map((name) => {
    const button = h('button', {
      type: 'button', className: 'choice', text: PRESET_LABELS[name], dataset: { preset: name }, attrs: { 'aria-pressed': 'false' },
      on: { click: () => { host.run((s) => s.setPreset(name)); save(); } }
    });
    presetButtons.set(name, button);
    return button;
  }));

  /** @type {Map<string, { input: HTMLInputElement | HTMLSelectElement, output?: HTMLElement, kind: string, unit?: string }>} */
  const controls = new Map();
  /** @type {Map<string, HTMLElement>} */
  const rowOf = new Map();
  const rows = Object.keys(OPTION_INFO).map((name) => {
    const info = OPTION_INFO[name];
    const id = 'opt-' + name;
    /** @type {HTMLInputElement | HTMLSelectElement} */
    let input;
    /** @type {HTMLElement | undefined} */
    let output;
    const change = (value) => {
      host.run((s) => s.setOption(name, value));
      save();
    };
    if (info.kind === 'choice') {
      const select = h('select', { id }, (info.choices || []).map((choice) => h('option', { value: choice.value, text: choice.label })));
      select.addEventListener('change', () => change(select.value));
      input = select;
    } else if (info.kind === 'onOff') {
      const box = h('input', { id, type: 'checkbox' });
      box.addEventListener('change', () => change(box.checked));
      input = box;
    } else {
      const range = h('input', { id, type: 'range', min: String(info.min), max: String(info.max), step: String(info.step || 1) });
      output = h('output', { htmlFor: id });
      range.addEventListener('input', () => {
        change(Number(range.value));
        if (output) setText(output, range.value + ' ' + (info.unit || ''));
      });
      input = range;
    }
    controls.set(name, { input, output, kind: info.kind, unit: info.unit });
    const extra = name === 'qwertyDrums'
      ? h('p', { className: 'note drum-letters', text: 'Letters for the drums: ' + DRUM_LETTERS.map((d) => d.letter + ' ' + d.name).join(', ') + '.' })
      : null;
    const row = h('div', { className: 'option-row option-' + info.kind, dataset: { option: name } }, [
      h('label', { htmlFor: id, text: info.label }),
      input,
      output || null,
      h('p', { className: 'note', text: info.help }),
      extra
    ]);
    rowOf.set(name, row);
    return row;
  });

  const finale = h('input', { id: 'opt-finale', type: 'checkbox' });
  finale.addEventListener('change', () => host.run((s) => s.setFinale(finale.checked)));
  const stageOnly = h('button', {
    type: 'button', className: 'act-stage-only',
    on: { click: () => host.setStageOnly(true) }
  }, [h('span', { text: 'Stage only' }), h('kbd', { text: host.keys.stageOnly })]);

  const presetsHeading = h('h3', { text: 'Ready-made sets' });
  const finaleRow = h('div', { className: 'option-row option-onOff' }, [
    h('label', { htmlFor: 'opt-finale', text: 'Finale' }), finale,
    h('p', { className: 'note', text: 'Every group leaves its lane and walks round one shared path.' })
  ]);
  const freeNote = h('p', {
    className: 'note free-note', hidden: true,
    text: 'This stage is for free play, so the options for learning a part and for the dancers are put away. Choose Dancers at the top to see them.'
  });

  body.append(
    freeNote,
    presetsHeading, presets,
    h('h3', { text: 'Show' }),
    finaleRow,
    h('div', { className: 'actions' }, [stageOnly]),
    h('p', { className: 'note', text: 'Stage only hides everything but the stage, for a projector. Press ' + host.keys.stageOnly + ' to bring the controls back.' }),
    h('h3', { text: 'Every option' }),
    ...rows
  );

  /** @param {Snapshot} snap */
  function update(snap) {
    const free = !!snap.freePlay;
    setHidden(freeNote, !free);
    setHidden(presetsHeading, free);
    setHidden(presets, free);
    setHidden(finaleRow, free);
    for (const [name, row] of rowOf) setHidden(row, free && LESSON_OPTIONS.includes(name));
    for (const [name, button] of presetButtons) setAttr(button, 'aria-pressed', snap.preset === name ? 'true' : 'false');
    for (const [name, control] of controls) {
      const value = snap.options[name];
      const { input } = control;
      if (control.kind === 'onOff') {
        const box = /** @type {HTMLInputElement} */ (input);
        if (box.checked !== !!value) box.checked = !!value;
      } else if (input.value !== String(value) && input.ownerDocument.activeElement !== input) {
        input.value = String(value);
      }
      if (control.output) setText(control.output, String(value) + ' ' + (control.unit || ''));
    }
    if (finale.checked !== snap.finale) finale.checked = snap.finale;
  }

  return { element: details, update, controls, presetButtons, finale, stageOnly, rowOf, freeNote };
}
