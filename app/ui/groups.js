// @ts-check
// One button per group: its number key, its colour, its name, the name of its
// sound, and at a glance whether it is chosen, repeating, has nothing to play
// in this section, or has been played through. Beside it, a small button for
// the mouse that starts that group's part repeating, and stops it again.

import { h, setText, setAttr, setClass, setDisabled } from './dom.js';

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
  /** @type {Map<string, { button: HTMLButtonElement, state: HTMLElement, play: HTMLButtonElement }>} */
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
      // Play does not choose the group: the keyboard stays on the one already chosen.
      const play = h('button', {
        type: 'button',
        className: 'group-play',
        dataset: { group: g.id },
        on: { click: () => host.run((s) => s.loopButton(g.id)) }
      });
      play.style.setProperty('--group', g.color);
      rows.set(g.id, { button, state, play });
      return h('div', { className: 'group-row' }, [button, play]);
    }));
  }

  /**
   * @param {Snapshot} snap
   * @param {Map<string, string>} sounds
   * @param {boolean} [started]  False until the sound is on: nothing can be played yet.
   */
  function update(snap, sounds, started = true) {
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
      const words = (g.repeating ? 'Stop ' : 'Play ') + g.label;
      setText(row.play, g.repeating ? '■' : '▶');
      setAttr(row.play, 'aria-label', words);
      setAttr(row.play, 'title', words);
      setClass(row.play, 'playing', g.repeating);
      setDisabled(row.play, !started || g.resting);
    }
  }

  return {
    element,
    update,
    buttonOf: (id) => rows.get(id)?.button,
    playButtonOf: (id) => rows.get(id)?.play
  };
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
