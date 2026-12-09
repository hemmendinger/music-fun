// @ts-check
// The song's sections, one button each, and the shared clock: bar and beat
// while repeats run, and a button that stops every repeat.

import { h, setText, setAttr, setDisabled } from './dom.js';

/** @typedef {import('../session/snapshot.js').Snapshot} Snapshot */
/** @typedef {import('../session.js').Session} Session */

/**
 * @param {{ run: (fn: (session: Session) => void) => void, keys: Record<string, string> }} host
 */
export function createSections(host) {
  const list = h('div', { className: 'actions section-list', attrs: { role: 'group', 'aria-label': 'Sections' } });
  const clockText = h('span', { className: 'clock-text', text: 'Stopped' });
  const stopRepeats = h('button', {
    type: 'button', className: 'act-stop-repeats', text: 'Stop the repeats',
    on: { click: () => host.run((s) => s.stopLoops()) }
  });
  const element = h('section', { className: 'panel sections-panel' }, [
    h('h2', { text: 'Sections (' + host.keys.previousSection + ' and ' + host.keys.nextSection + ')' }),
    list,
    h('h2', { className: 'sub', text: 'Clock' }),
    h('div', { className: 'actions clock-line' }, [clockText, stopRepeats])
  ]);
  let signature = '';
  /** @type {Map<string, { button: HTMLButtonElement, note: HTMLElement }>} */
  let rows = new Map();

  /** @param {Snapshot} snap */
  function update(snap) {
    const next = snap.songId + '|' + snap.sections.map((s) => s.id + '=' + s.label).join(',');
    if (next !== signature) {
      signature = next;
      rows = new Map();
      list.replaceChildren(...snap.sections.map((section) => {
        const note = h('span', { className: 'section-note' });
        const button = h('button', {
          type: 'button', className: 'section', dataset: { section: section.id }, attrs: { 'aria-pressed': 'false' },
          on: { click: () => host.run((s) => s.selectSection(section.id)) }
        }, [h('span', { text: section.label }), note]);
        rows.set(section.id, { button, note });
        return button;
      }));
    }
    for (const section of snap.sections) {
      const row = rows.get(section.id);
      if (!row) continue;
      setAttr(row.button, 'aria-pressed', section.current ? 'true' : 'false');
      setAttr(row.button, 'data-waiting', section.waiting ? 'true' : null);
      const wait = section.waitBars > 1 ? 'starts in ' + section.waitBars + ' bars' : 'starts at the next bar';
      setText(row.note, section.waiting ? wait : section.current ? 'now' : '');
    }
    const anyRepeating = snap.groups.some((g) => g.repeating);
    setText(clockText, snap.clock.running ? 'Bar ' + snap.clock.bar + ' · Beat ' + snap.clock.beat : 'Stopped: nothing is repeating');
    setDisabled(stopRepeats, !anyRepeating);
  }

  return { element, update, buttonOf: (id) => rows.get(id)?.button, clockText, stopRepeats };
}
