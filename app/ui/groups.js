// @ts-check
// One button per group: its number key, its colour, its name, the name of its
// sound, and at a glance whether it is chosen, repeating, has nothing to play
// in this section, or has been played through. Beside it, a small button for
// the mouse that starts that group's part repeating, and stops it again.
//
// A group's name is the name of its dancers ("Cat swimmers"). On a stage that
// does not show them, the group goes by its sound alone ("Keyboard riff").

import { h, setText, setAttr, setClass, setDisabled } from './dom.js';

/** @typedef {import('../session/snapshot.js').Snapshot} Snapshot */
/** @typedef {import('../session.js').Session} Session */

/**
 * @param {{ run: (fn: (session: Session) => void) => void }} host
 */
export function createGroupButtons(host) {
  const list = h('div', { className: 'group-list', attrs: { role: 'group', 'aria-label': 'Groups' } });
  // Above the play buttons: starts every group together, and stops them all once they all play.
  const playAll = h('button', {
    type: 'button',
    className: 'play-all',
    on: {
      click: () => host.run((s) => {
        if (allPlaying(s.snapshot())) s.stopLoops();
        else s.playAll();
      })
    }
  });
  const element = h('section', { className: 'panel groups-panel' }, [
    h('div', { className: 'groups-top' }, [h('h2', { text: 'Groups (number keys)' }), playAll]),
    list
  ]);
  let signature = '';
  /** @type {Map<string, { button: HTMLButtonElement, state: HTMLElement, play: HTMLButtonElement }>} */
  let rows = new Map();

  /** What a group is called. @param {Snapshot['groups'][number]} g @param {Map<string, string>} sounds @param {boolean} characters */
  const nameOf = (g, sounds, characters) => (characters ? g.label : sounds.get(g.instrument) || g.instrument);

  /** @param {Snapshot} snap @param {Map<string, string>} sounds @param {boolean} characters */
  function build(snap, sounds, characters) {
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
          h('span', { className: 'group-name', text: nameOf(g, sounds, characters) }),
          characters && h('span', { className: 'group-sound', text: sounds.get(g.instrument) || g.instrument })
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
   * @param {boolean} [characters]  False on a stage that does not show the groups' dancers.
   */
  function update(snap, sounds, started = true, characters = true) {
    const next = snap.songId + '|' + characters + '|' +
      snap.groups.map((g) => g.id + '=' + g.label + '=' + g.instrument + '=' + (sounds.get(g.instrument) || '') + '=' + g.color).join(',');
    if (next !== signature) {
      signature = next;
      build(snap, sounds, characters);
    }
    for (const g of snap.groups) {
      const row = rows.get(g.id);
      if (!row) continue;
      setAttr(row.button, 'aria-pressed', g.selected ? 'true' : 'false');
      setClass(row.button, 'repeating', g.repeating);
      setClass(row.button, 'resting', g.resting);
      setClass(row.button, 'earned', g.earned);
      setText(row.state, groupState(g));
      const words = (g.repeating ? 'Stop ' : 'Play ') + nameOf(g, sounds, characters);
      setText(row.play, g.repeating ? '■' : '▶');
      setAttr(row.play, 'aria-label', words);
      setAttr(row.play, 'title', words);
      setClass(row.play, 'playing', g.repeating);
      setDisabled(row.play, !started || g.resting);
    }
    const all = allPlaying(snap);
    const allWords = all ? 'Stop all groups' : 'Play all groups';
    setText(playAll, all ? '■ All' : '▶ All');
    setAttr(playAll, 'aria-label', allWords);
    setAttr(playAll, 'title', allWords);
    setClass(playAll, 'playing', all);
    setDisabled(playAll, !started || !snap.groups.some((g) => !g.resting));
  }

  return {
    element,
    update,
    playAll,
    buttonOf: (id) => rows.get(id)?.button,
    playButtonOf: (id) => rows.get(id)?.play
  };
}

/**
 * True when every group with something to play here is repeating.
 * @param {Snapshot} snap
 */
export function allPlaying(snap) {
  const playable = snap.groups.filter((g) => !g.resting);
  return playable.length > 0 && playable.every((g) => g.repeating);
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
