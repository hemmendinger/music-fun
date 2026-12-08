// @ts-check
// One button per group: its number key, its colour, its name, the name of its
// sound, and at a glance whether it is chosen, repeating, has nothing to play
// in this section, or has been played through.

import { h, setText, setAttr, setClass } from './dom.js';

/** @typedef {import('../session/snapshot.js').Snapshot} Snapshot */
/** @typedef {import('../session.js').Session} Session */

/**
 * @param {{ run: (fn: (session: Session) => void) => void }} host
 */
export function createGroupButtons(host) {
  const list = h('div', { className: 'group-list', attrs: { role: 'group', 'aria-label': 'Groups' } });
  const element = h('section', { className: 'panel groups-panel' }, [
    h('h2', { text: 'Groups (number keys)' }),
    list
  ]);
  let signature = '';
  /** @type {Map<string, { button: HTMLButtonElement, state: HTMLElement }>} */
  let rows = new Map();

  /** @param {Snapshot} snap @param {Map<string, string>} sounds */
  function build(snap, sounds) {
    rows = new Map();
    list.replaceChildren(...snap.groups.map((g, index) => {
      const state = h('span', { className: 'group-state' });
      const button = h('button', {
        type: 'button',
        className: 'group',
        dataset: { group: g.id },
        attrs: { 'aria-pressed': 'false' },
        on: { click: () => host.run((s) => s.selectGroup(g.id)) }
      }, [
        h('kbd', { text: index < 9 ? String(index + 1) : '' }),
        h('span', { className: 'swatch' }),
        h('span', { className: 'group-words' }, [
          h('span', { className: 'group-name', text: g.label }),
          h('span', { className: 'group-sound', text: sounds.get(g.instrument) || g.instrument })
        ]),
        state
      ]);
      button.style.setProperty('--group', g.color);
      rows.set(g.id, { button, state });
      return button;
    }));
  }

  /** @param {Snapshot} snap @param {Map<string, string>} sounds */
  function update(snap, sounds) {
    const next = snap.songId + '|' + snap.groups.map((g) => g.id + '=' + g.label + '=' + g.instrument + '=' + g.color).join(',');
    if (next !== signature) {
      signature = next;
      build(snap, sounds);
    }
    for (const g of snap.groups) {
      const row = rows.get(g.id);
      if (!row) continue;
      setAttr(row.button, 'aria-pressed', g.selected ? 'true' : 'false');
      setClass(row.button, 'repeating', g.repeating);
      setClass(row.button, 'resting', g.resting);
      setClass(row.button, 'earned', g.earned);
      setText(row.state, groupState(g));
    }
  }

  return { element, update, buttonOf: (id) => rows.get(id)?.button };
}

/**
 * The few words under a group's name.
 * @param {Snapshot['groups'][number]} g
 */
export function groupState(g) {
  if (g.resting) return 'Nothing to play here';
  if (g.repeating) return 'Repeating';
  if (g.inLesson) return 'Learning';
  if (g.earned) return 'Played through';
  if (g.progress.index > 0) return 'Key ' + (g.progress.index + 1) + ' of ' + g.progress.total;
  return '';
}
