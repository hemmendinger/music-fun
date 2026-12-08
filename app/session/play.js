// @ts-check
// What the player does: keys and what they do to the dancers, choosing a
// group, the keyboard's knobs and buttons, the options, and the finale.

import { partOf } from '../core/song.js';
import { newFollow, followNote, followTick } from '../core/follower.js';
import { pickReaction } from '../core/reactions.js';
import { resolveConfig, OPTION_INFO, PRESETS } from '../core/config.js';
import { cleanLimits } from './safe.js';
import { find, target, followOptions, lessonOn, loopRule, newMover, freshFollow, NO_PART } from './context.js';

/** @typedef {import('./context.js').GroupState} GroupState */
/** @typedef {import('../types.js').Group} Group */
/** @typedef {import('../core/follower.js').FollowEvent} FollowEvent */
/** @typedef {import('../core/song.js').Moment} Moment */

/** @param {any} ctx  The session's context (see Context in context.js). */
export function playParts(ctx) {
  /** @param {Group} group @returns {GroupState} */
  function makeGroup(group) {
    const limits = cleanLimits(ctx.stage.limits(group.id));
    const part = ctx.song && ctx.sectionId ? partOf(ctx.song, group.id, ctx.sectionId) : null;
    return {
      id: group.id,
      group,
      limits,
      mover: newMover(ctx, limits, limits.home, part),
      part,
      follow: newFollow(part || NO_PART),
      repeating: false,
      earned: new Set(),
      lastReaction: null,
      verdict: null,
      lastLoopStep: null
    };
  }

  // ---------- Keys ----------

  /** @param {{ key: string, voice: any }[]} infos */
  function releaseKeys(infos) {
    for (const info of infos) {
      ctx.heldNotes.delete(info.key);
      if (info.voice) ctx.engine.noteOff(info.voice);
    }
  }

  function noteDown(event) {
    if (!event || typeof event !== 'object') return;
    const { note } = event;
    if (!Number.isInteger(note) || note < 0 || note > 127) return;
    if (typeof event.key !== 'string' && typeof event.key !== 'number') return;
    const key = String(event.key);
    const g = target(ctx, event.groupId);
    if (!g) return;
    const velocity = Number.isFinite(event.velocity) ? Math.min(127, Math.max(1, Math.round(event.velocity))) : 100;
    const timeMs = Number.isFinite(event.timeMs) ? event.timeMs : ctx.now.perf;

    const earlier = ctx.held.release(key);
    if (earlier) releaseKeys([earlier]);
    // The key keeps this voice, whichever group is selected when it comes up.
    const voice = ctx.engine.noteOn(g.group.instrument, note, velocity);
    ctx.held.press(key, { key, voice });
    ctx.heldNotes.set(key, note);

    dance(g, note, timeMs);
  }

  function noteUp(event) {
    if (!event || typeof event !== 'object') return;
    if (typeof event.key !== 'string' && typeof event.key !== 'number') return;
    const info = ctx.held.release(String(event.key));
    if (info) releaseKeys([info]);
  }

  function inputGone(inputId) {
    if (typeof inputId !== 'string') return;
    releaseKeys(ctx.held.releaseInput(inputId));
  }

  /** What a key does to its group's dancers. @param {GroupState} g */
  function dance(g, note, timeMs) {
    if (ctx.freePlay) {
      // Free play: no part is followed, so nothing is asked for and no key is
      // wrong. A key still moves the dancers, unless a repeat is moving them.
      if (!g.repeating) {
        const move = g.mover.note(note, timeMs);
        if (move) ctx.stage.step(g.id, move, timeMs);
      }
      return;
    }
    if (lessonOn(ctx, g) && ctx.lesson.lesson.stage === 'listen') return;
    if (!g.part) {
      // Nothing to play in this section: every key moves the dancers.
      const move = g.mover.note(note, timeMs);
      if (move) ctx.stage.step(g.id, move, timeMs);
      return;
    }
    const result = followNote(g.follow, note, timeMs, followOptions(ctx));
    const moments = g.follow.moments;
    g.follow = result.state;
    handleEvents(g, result.events, moments, timeMs);
  }

  /** Releases wrong keys whose grace time is over. */
  function tickFollowers() {
    if (ctx.freePlay) return;
    for (const g of ctx.groups) {
      const result = followTick(g.follow, ctx.now.perf, followOptions(ctx));
      if (!result.events.length) continue;
      const moments = g.follow.moments;
      g.follow = result.state;
      handleEvents(g, result.events, moments, ctx.now.perf);
    }
  }

  /**
   * @param {GroupState} g
   * @param {FollowEvent[]} events
   * @param {Moment[]} moments  Those the events refer to.
   * @param {number} timeMs
   */
  function handleEvents(g, events, moments, timeMs) {
    for (const event of events) {
      if (event.type === 'hit') {
        g.verdict = { type: 'hit', note: event.note, timeMs };
        if (event.momentDone && !g.repeating) {
          const moment = moments[event.index];
          const top = moment ? moment.notes[moment.notes.length - 1] : event.note;
          const move = g.mover.note(top, timeMs);
          if (move) ctx.stage.step(g.id, move, timeMs);
        }
      } else if (event.type === 'wrong') {
        g.verdict = { type: 'wrong', note: event.note, timeMs };
        if (!g.repeating) {
          const reaction = pickReaction(ctx.options.wrongNote, ctx.random, g.lastReaction);
          if (reaction) {
            g.lastReaction = reaction;
            ctx.stage.react(g.id, reaction, timeMs);
          }
        }
      } else if (event.type === 'finished') {
        const lastAt = moments.length ? moments[moments.length - 1].at : 0;
        if (lessonOn(ctx, g)) ctx.lessonFinished(g, timeMs, lastAt);
        else finishPart(g, timeMs, lastAt);
      }
    }
  }

  /** The player got through the whole part. @param {GroupState} g */
  function finishPart(g, timeMs, lastAt) {
    const wasRepeating = g.repeating;
    if (g.part) g.earned.add(g.part);
    // While it repeats, the repeat alone moves the dancers.
    if (!wasRepeating && ctx.options.celebrate !== 'none') ctx.stage.routine(g.id, ctx.options.celebrate, timeMs);
    const decision = loopRule(ctx)('finished', wasRepeating);
    if (decision === 'start' && !wasRepeating) ctx.startRepeat(g, { lastKeyMs: timeMs, lastAt });
    else if (decision === 'stop' && wasRepeating) ctx.stopRepeat(g);
  }

  /**
   * Free play on or off. On: keys sound and show on the stage, but no part is
   * followed, so there are no wrong keys, no lessons, and no repeat that starts
   * by itself when a part happens to be played through. Repeats and previews
   * started with their buttons carry on as ever. Either way every group starts
   * again from the top of its part.
   */
  function setFreePlay(on) {
    const next = !!on;
    if (next === ctx.freePlay) return;
    if (next) ctx.endLesson();
    ctx.freePlay = next;
    for (const g of ctx.groups) freshFollow(ctx, g);
  }

  // ---------- Groups ----------

  function selectGroup(id) {
    const g = find(ctx, id);
    if (!g || g.id === ctx.selectedId) return;
    if (find(ctx, ctx.selectedId)) ctx.stage.setGroupState(ctx.selectedId, { selected: false });
    ctx.selectedId = g.id;
    ctx.stage.setGroupState(g.id, { selected: true });
    showCamera();
  }

  /** @param {number} by */
  function moveSelection(by) {
    const { groups } = ctx;
    if (!groups.length) return;
    const index = groups.findIndex((g) => g.id === ctx.selectedId);
    selectGroup(groups[(Math.max(0, index) + by + groups.length) % groups.length].id);
  }

  function showCamera() {
    if (ctx.options.camera === 'follow' && ctx.selectedId !== null) ctx.stage.setCamera('follow', ctx.selectedId);
    else ctx.stage.setCamera('wide');
  }

  function loopButton(id) {
    const g = target(ctx, id);
    if (!g || !g.part) return;
    if (lessonOn(ctx, g)) ctx.endLesson();
    const decision = loopRule(ctx)('button', g.repeating);
    if (decision === 'start') ctx.startRepeat(g, null);
    else if (decision === 'stop') ctx.stopRepeat(g);
  }

  function startOver(id) {
    const g = target(ctx, id);
    if (!g) return;
    freshFollow(ctx, g);
    g.mover.reset();
    ctx.stage.place(g.id, g.mover.step);
  }

  function control(event) {
    if (!event || typeof event !== 'object') return;
    const { controller, value } = event;
    if (!Number.isFinite(controller) || !Number.isFinite(value)) return;
    if (controller === 1) ctx.engine.setSweep(Math.min(1, Math.max(0, value / 127)));
    const selectors = ctx.options.selectorControllers;
    if (Array.isArray(selectors) && selectors.includes(controller)) {
      // A button sends 127 when pressed and 0 when let go: act on the press only.
      const down = value >= 64;
      if (down && !ctx.buttonsDown.get(controller)) moveSelection(1);
      ctx.buttonsDown.set(controller, down);
    }
  }

  // ---------- Options and the finale ----------

  function setOption(name, value) {
    if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(OPTION_INFO, name)) return;
    if (resolveConfig('practice', { [name]: value })[name] !== value) return;
    ctx.options = Object.assign({}, ctx.options, { [name]: value });
    applyOptions([name]);
  }

  function setPreset(name) {
    if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(PRESETS, name)) return;
    const next = resolveConfig(name);
    // The keyboard's range and its buttons belong to the hardware, not to a preset.
    next.keyboard = ctx.options.keyboard;
    next.selectorControllers = ctx.options.selectorControllers;
    const changed = Object.keys(next).filter((key) => next[key] !== ctx.options[key]);
    ctx.options = next;
    ctx.preset = name;
    applyOptions(changed);
  }

  /** @param {string[]} names  Options that changed. */
  function applyOptions(names) {
    if (names.includes('movementRule') && !ctx.finale) {
      for (const g of ctx.groups) g.mover.setRule(ctx.options.movementRule);
    }
    if (names.includes('mergeMs') || names.includes('quickMs')) {
      for (const g of ctx.groups) g.mover = newMover(ctx, g.limits, g.mover.step, g.part);
    }
    if (names.includes('camera')) showCamera();
  }

  function setFinale(on) {
    if (!ctx.song) return;
    ctx.finale = !!on;
    ctx.stage.setFinale(ctx.finale, ctx.now.perf);
    for (const g of ctx.groups) {
      g.limits = cleanLimits(ctx.stage.limits(g.id));
      g.mover.setRule(ctx.finale ? 'walkLoop' : ctx.options.movementRule);
      g.mover.setLimits(g.limits);
      if (!ctx.finale) {
        g.mover.reset();
        ctx.stage.place(g.id, g.mover.step);
      }
    }
  }

  return {
    makeGroup, releaseKeys, noteDown, noteUp, inputGone, tickFollowers, finishPart,
    selectGroup, moveSelection, showCamera, loopButton, startOver, control,
    setOption, setPreset, setFinale, setFreePlay
  };
}
