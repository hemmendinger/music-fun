// @ts-check
// The chosen group's part: a heading, the prompt line, the part as numbered
// boxes, the keyboard picture, and the buttons for previewing, repeating,
// starting over and lessons. It changes only what changed between updates.
//
// In free play no part is followed, so the boxes, Start over and the lesson
// buttons are put away; Preview and Repeat stay, to play along with.

import { h, setText, setAttr, setClass, setHidden, setDisabled, keyButton } from './dom.js';
import { createKeyboard } from './keyboard.js';
import { promptFor } from './words.js';
import { noteName } from '../core/notes.js';

/** @typedef {import('../session/snapshot.js').Snapshot} Snapshot */
/** @typedef {import('../session.js').Session} Session */

const FLASH_MS = 300;

/**
 * @typedef {object} PartContext
 * @property {boolean} started
 * @property {Map<string, string>} sounds  instrument id -> its name.
 * @property {boolean} [characters]  False on a stage that does not show the groups' dancers.
 */

/**
 * @param {{ run: (fn: (session: Session) => void) => void, keys: Record<string, string> }} host
 *   run: calls the current session. keys: the computer key of each button.
 */
export function createPartPanel(host) {
  const heading = h('h2', { className: 'part-heading' });
  const prompt = h('p', { className: 'prompt', attrs: { role: 'status', 'aria-live': 'polite' } });
  const boxes = h('ol', { className: 'boxes', attrs: { 'aria-label': 'The part, key by key' } });
  const keyboardSlot = h('div', { className: 'keyboard-slot' });

  const preview = keyButton('Preview', host.keys.preview, () => host.run((s) => {
    const snap = s.snapshot();
    if (snap.preview.playing) s.stopPreview();
    else s.preview();
  }), { className: 'act-preview' });
  const repeat = keyButton('Repeat', host.keys.repeat, () => host.run((s) => s.loopButton()), { className: 'act-repeat', attrs: { 'aria-pressed': 'false' } });
  const startOver = keyButton('Start over', host.keys.startOver, () => host.run((s) => s.startOver()), { className: 'act-start-over' });
  const teach = keyButton('Teach me', null, () => host.run((s) => s.startLesson()), { className: 'act-teach' });
  const again = keyButton('Hear it again', null, () => host.run((s) => s.lessonAgain()), { className: 'act-again', hidden: true });
  const skip = keyButton('Skip', null, () => host.run((s) => s.lessonSkip()), { className: 'act-skip', hidden: true });
  const stopLesson = keyButton('Stop the lesson', null, () => host.run((s) => s.stopLesson()), { className: 'act-stop-lesson', hidden: true });
  const buttons = h('div', { className: 'actions part-actions' }, [
    preview.button, repeat.button, startOver.button, teach.button, again.button, skip.button, stopLesson.button
  ]);

  const element = h('section', { className: 'panel part-panel', attrs: { 'aria-label': 'The chosen group\'s part' } }, [
    h('div', { className: 'part-top' }, [heading, buttons]),
    prompt,
    boxes,
    keyboardSlot
  ]);

  /** @type {ReturnType<typeof createKeyboard> | null} */
  let keyboard = null;
  let boxSignature = '';
  /** @type {HTMLElement[]} */
  let boxList = [];
  let lastNext = -1;
  let lastVerdictAt = NaN;

  /** @param {{ low: number, high: number }} range */
  function ensureKeyboard(range) {
    const wanted = range.low + '-' + range.high;
    if (keyboard && keyboard.range === wanted) return keyboard;
    keyboard = createKeyboard(range);
    keyboardSlot.replaceChildren(keyboard.element);
    return keyboard;
  }

  /** @param {{ at: number, notes: number[] }[]} moments */
  function ensureBoxes(id, moments) {
    const signature = id + ':' + moments.map((m) => m.at + '=' + m.notes.join('+')).join(',');
    if (signature === boxSignature) return false;
    boxSignature = signature;
    boxList = moments.map((moment, index) => h('li', { className: 'box' }, [
      h('span', { className: 'box-number', text: String(index + 1) }),
      h('span', { className: 'box-keys', text: moment.notes.map(noteName).join(' + ') })
    ]));
    boxes.replaceChildren(...boxList);
    lastNext = -1;
    return true;
  }

  /** @param {HTMLElement | undefined} box @param {string} name */
  function flash(box, name) {
    if (!box) return;
    box.classList.remove('hit', 'wrong');
    box.classList.add(name);
    setTimeout(() => box.classList.remove(name), FLASH_MS);
  }

  /**
   * @param {Snapshot} snap
   * @param {PartContext} ctx
   */
  function update(snap, ctx) {
    const sel = snap.selected;
    const group = sel ? snap.groups.find((g) => g.id === sel.id) : null;
    const section = snap.sections.find((item) => item.current);
    const lesson = snap.lesson && sel && snap.lesson.groupId === sel.id ? snap.lesson : null;

    const characters = ctx.characters !== false;
    const said = promptFor(snap, { started: ctx.started, keys: host.keys, characters });
    setText(prompt, said.text);
    setAttr(prompt, 'data-tone', said.tone);

    const title = group
      ? [characters ? group.label : '', ctx.sounds.get(group.instrument) || group.instrument, section ? section.label : ''].filter(Boolean).join(' · ') +
        (lesson ? ' · Lesson' : '')
      : 'No group chosen';
    setText(heading, title);
    if (group) element.style.setProperty('--group', group.color);

    const kb = ensureKeyboard(snap.options.keyboard || { low: 41, high: 72 });
    const moments = sel ? sel.moments : [];
    const rebuilt = ensureBoxes(sel ? sel.id : '', moments);
    const free = !!snap.freePlay;
    setHidden(boxes, free);
    const resting = !group || group.resting;
    const next = sel && !resting && !sel.listening ? sel.next : -1;
    const playingHere = snap.preview.playing && sel && snap.preview.groupId === sel.id;
    const playing = playingHere ? snap.preview.moment : sel && sel.repeatMoment !== null ? sel.repeatMoment : -1;
    boxList.forEach((box, i) => {
      setClass(box, 'next', i === next);
      setClass(box, 'done', next >= 0 && i < next);
      setClass(box, 'playing', i === playing);
    });

    const verdict = sel ? sel.verdict : null;
    if (verdict && verdict.timeMs !== lastVerdictAt && !rebuilt) {
      if (verdict.type === 'hit') flash(boxList[lastNext >= 0 ? lastNext : 0], 'hit');
      else flash(boxList[next >= 0 ? next : 0], 'wrong');
    }
    lastVerdictAt = verdict ? verdict.timeMs : NaN;
    lastNext = next;

    // The keys of the box being played get an outline in the same colour as that box.
    const sounding = playing >= 0 && moments[playing] ? moments[playing].notes : [];
    // Each playing of a box has its own name, so the outline pulses when a key is played again.
    const strike = playingHere ? 'preview ' + playing : playing >= 0 && sel ? 'repeat ' + sel.repeatRound + ' ' + playing : '';
    kb.update({
      wanted: sel && snap.options.hints !== false && next >= 0 ? sel.wanted : [],
      sounding,
      strike,
      names: snap.options.keyNames !== false,
      held: sel ? sel.held : [],
      wrong: verdict && verdict.type === 'wrong' ? verdict : null
    });

    // Buttons
    const can = ctx.started && !!group && !resting;
    setText(preview.words, playingHere ? 'Stop' : 'Preview');
    setDisabled(preview.button, !can);
    setAttr(repeat.button, 'aria-pressed', group && group.repeating ? 'true' : 'false');
    setText(repeat.words, group && group.repeating ? 'Repeat: on' : 'Repeat: off');
    setDisabled(repeat.button, !can);
    setDisabled(startOver.button, !group);
    setHidden(startOver.button, free);
    setHidden(teach.button, !!lesson || free);
    setDisabled(teach.button, !can);
    setHidden(again.button, !lesson);
    setHidden(skip.button, !lesson);
    setHidden(stopLesson.button, !lesson);
  }

  return {
    element,
    update,
    /** For tests. */
    parts: { heading, prompt, boxes, keyboardOf: () => keyboard, preview: preview.button, repeat: repeat.button, startOver: startOver.button, teach: teach.button, again: again.button, skip: skip.button, stopLesson: stopLesson.button }
  };
}
