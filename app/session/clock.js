// @ts-check
// The shared clock: repeats that start and stop on it, the notes and beats
// it reports, and section changes that wait for the section to end.
//
// A section is a part of the song with a length in bars. While the clock runs
// the section goes round and round; ctx.sectionStart is the step where it
// began, and every repeat counts its place from there. A change of section
// waits for the round to end, and the new section starts from its first bar.

import { partOf } from '../core/song.js';
import { alignOrigin } from '../core/transport.js';
import { loopOf, infoOf } from './patterns.js';
import { find, lessonOn, steps, pitchesOf, freshFollow, LOOKAHEAD, BUTTON_LEAD, EPSILON } from './context.js';

/** @typedef {import('./context.js').GroupState} GroupState */

/** @param {any} ctx  The session's context (see Context in context.js). */
export function clockParts(ctx) {
  /**
   * Hands a group's repeat to the scheduler, without yet playing anything.
   * @param {GroupState} g
   * @param {{ lastKeyMs: number, lastAt: number } | null} after  The player's last key, when they just finished.
   * @param {number | null} together  The step another group was just given, to start on it too.
   * @returns {number | null}  The step it starts on; null when there was nothing to start.
   */
  function queueRepeat(g, after, together) {
    const { transport, now } = ctx;
    if (!ctx.song || !g.part || g.repeating) return null;
    const loop = loopOf(g.part, steps(ctx, g.part));
    let fromStep;
    if (together !== null && transport.running) {
      fromStep = together;
    } else if (!transport.running) {
      if (after) {
        // The player's last key sits exactly on the step of the part's last moment.
        transport.start(alignOrigin(now.toAudio(after.lastKeyMs), after.lastAt, transport.stepSeconds));
        fromStep = after.lastAt + 1;
      } else {
        transport.start(now.audio + BUTTON_LEAD);
        fromStep = 0;
      }
      // The clock starts at the top of the section.
      ctx.sectionStart = 0;
    } else {
      // What lies inside the lookahead has already gone to the engine.
      const from = now.audio + LOOKAHEAD;
      fromStep = ctx.options.loopEntry === 'nextStep' ? transport.nextStep(from) : transport.nextBarStep(from);
    }
    ctx.scheduler.queue(g.id, loop, fromStep, ctx.sectionStart);
    g.repeating = true;
    g.lastLoopStep = null;
    ctx.stage.setGroupState(g.id, { looping: true });
    return fromStep;
  }

  /**
   * @param {GroupState} g
   * @param {{ lastKeyMs: number, lastAt: number } | null} after  The player's last key, when they just finished.
   */
  function startRepeat(g, after) {
    if (queueRepeat(g, after, null) === null) return;
    if (ctx.pending) queueSectionChange();
    ctx.scheduler.advance(ctx.now.audio);
  }

  /**
   * Starts every group that has something to play and is not repeating yet.
   * They all start on the same step, so their first notes sound together.
   */
  function startAllRepeats() {
    /** @type {number | null} */
    let step = null;
    for (const g of ctx.groups) {
      if (!g.part || g.repeating) continue;
      if (lessonOn(ctx, g)) ctx.endLesson();
      const at = queueRepeat(g, null, step);
      if (at !== null) step = at;
    }
    if (step === null) return;
    if (ctx.pending) queueSectionChange();
    ctx.scheduler.advance(ctx.now.audio);
  }

  /** Stops one group's repeat from the next step; the last one stops the clock. @param {GroupState} g */
  function stopRepeat(g) {
    if (!g.repeating) return;
    const { transport } = ctx;
    g.repeating = false;
    ctx.stage.setGroupState(g.id, { looping: false });
    if (transport.running) {
      const stopStep = transport.nextStep(ctx.now.audio);
      ctx.scheduler.queue(g.id, null, stopStep);
      cutLoopVoices(g.id, transport.timeOfStep(stopStep) - EPSILON);
    }
    if (!ctx.groups.some((other) => other.repeating)) stopClock();
  }

  function stopAllRepeats() {
    for (const g of ctx.groups) {
      if (!g.repeating) continue;
      g.repeating = false;
      ctx.stage.setGroupState(g.id, { looping: false });
    }
    stopClock();
  }

  /** Stops the clock; the next first repeat lines up on the player again. */
  function stopClock() {
    ctx.transport.stop();
    ctx.scheduler.clear();
    cutLoopVoices(null, ctx.now.audio);
    if (ctx.pending) applySection(ctx.pending.sectionId);
  }

  /** @param {string | null} id  null for every group. @param {number} fromTime */
  function cutLoopVoices(id, fromTime) {
    ctx.loopVoices = ctx.loopVoices.filter((item) => {
      if ((id !== null && item.id !== id) || item.when < fromTime) return true;
      ctx.engine.cut(item.voice);
      return false;
    });
    ctx.stage.autoCut('repeat', id, ctx.now.toPerf(fromTime), false);
  }

  /** The scheduler reports a note of a repeat. */
  function loopNote(id, note, when, step) {
    const g = find(ctx, id);
    if (!g) return;
    const info = infoOf(note);
    const seconds = Math.max(0.03, (note.len || 1) * ctx.transport.stepSeconds * 0.8);
    const extra = note.slide && info.slideFrom !== undefined ? { slideFrom: info.slideFrom } : {};
    const voice = ctx.engine.play(g.group.instrument, note.note, note.vel || 100, when, seconds, extra);
    if (voice) ctx.loopVoices.push({ id, voice, when, end: when + seconds });
    const timeMs = ctx.now.toPerf(when);
    ctx.stage.autoNote('repeat', id, note.note, timeMs, seconds * 1000);
    if (note.ghost || g.lastLoopStep === step) return;
    g.lastLoopStep = step;
    const move = g.mover.note(info.top, timeMs);
    if (move) ctx.stage.step(g.id, move, timeMs);
  }

  function loopBeat(when, beatInBar) {
    ctx.stage.beat(ctx.now.toPerf(when), beatInBar === 1);
  }

  // ---------- Sections ----------

  function selectSection(id) {
    const { song, transport } = ctx;
    if (!song || !Array.isArray(song.sections) || !song.sections.some((section) => section.id === id)) return;
    if (!transport.running) {
      ctx.pending = null;
      applySection(id);
      return;
    }
    if (ctx.pending) {
      // A second choice replaces the first: put back what was queued.
      for (const g of ctx.groups) {
        if (g.repeating && g.part) ctx.scheduler.queue(g.id, loopOf(g.part, steps(ctx, g.part)), ctx.pending.step, ctx.sectionStart);
      }
      ctx.pending = null;
    }
    if (id === ctx.sectionId) return;
    ctx.pending = { sectionId: id, step: sectionEndStep(ctx.now.audio + LOOKAHEAD) };
    queueSectionChange();
  }

  /**
   * The step where the section playing now next comes to its end: the first
   * one at or after this time. A section of 4 bars ends every 4 bars, counted
   * from where it began.
   * @param {number} time
   */
  function sectionEndStep(time) {
    const { song, transport } = ctx;
    const section = song && Array.isArray(song.sections) ? song.sections.find((item) => item.id === ctx.sectionId) : null;
    const round = Math.max(1, section && section.bars > 0 ? section.bars : 1) * transport.barSteps;
    const rounds = Math.ceil((transport.stepAt(time) - ctx.sectionStart) / round - EPSILON / round);
    return ctx.sectionStart + Math.max(0, rounds) * round;
  }

  /** Tells the scheduler what each repeat does when the waiting section starts: its part there, from the top. */
  function queueSectionChange() {
    const { pending } = ctx;
    if (!pending || !ctx.song) return;
    for (const g of ctx.groups) {
      if (!g.repeating) continue;
      const next = carriedPart(g, pending.sectionId);
      ctx.scheduler.queue(g.id, next ? loopOf(next, steps(ctx, next)) : null, pending.step, pending.step);
    }
  }

  /**
   * The part a repeat carries on with in a section, or null when it stops there.
   * It stops where the group rests. With the option sectionCarry set to 'earned'
   * it also stops at a part the player has not played through.
   */
  function carriedPart(g, id) {
    const next = ctx.song ? partOf(ctx.song, g.id, id) : null;
    if (!next) return null;
    // In free play nothing is ever played through, so every repeat carries on.
    if (ctx.freePlay || ctx.options.sectionCarry !== 'earned') return next;
    return next === g.part || g.earned.has(next) ? next : null;
  }

  function applySection(id) {
    const { song } = ctx;
    if (!song) return;
    ctx.pending = null;
    ctx.sectionId = id;
    for (const g of ctx.groups) {
      const next = partOf(song, g.id, id);
      if (g.repeating && !carriedPart(g, id)) {
        g.repeating = false;
        ctx.stage.setGroupState(g.id, { looping: false });
      }
      const changed = next !== g.part;
      g.part = next;
      if (changed) g.mover.setPitches(pitchesOf(next));
      if (lessonOn(ctx, g) && changed) ctx.endLesson();
      freshFollow(ctx, g);
      ctx.stage.setGroupState(g.id, { resting: !next });
    }
    if (ctx.transport.running && !ctx.groups.some((g) => g.repeating)) stopClock();
  }

  /** The clock's share of a tick: notes and beats ahead, and a section change come due. */
  function tickClock() {
    const { transport, now } = ctx;
    ctx.scheduler.advance(now.audio);
    ctx.loopVoices = ctx.loopVoices.filter((item) => item.end >= now.audio);
    if (ctx.pending && transport.running && transport.stepAt(now.audio) >= ctx.pending.step - EPSILON) {
      // The new section begins here: its repeats count their place from this step.
      ctx.sectionStart = ctx.pending.step;
      applySection(ctx.pending.sectionId);
    }
  }

  return { startRepeat, startAllRepeats, stopRepeat, stopAllRepeats, loopNote, loopBeat, selectSection, tickClock };
}
