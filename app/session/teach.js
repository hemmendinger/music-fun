// @ts-check
// Previews (the page plays a part once for the player to hear) and lessons
// (a part taught a phrase at a time, see app/core/lesson.js).

import { momentsOf, stepsPerBar } from '../core/song.js';
import { newLesson, lessonStep, lessonPiece } from '../core/lesson.js';
import { slideSources } from './patterns.js';
import { find, target, lessonOn, freshFollow, PREVIEW_LEAD } from './context.js';

/** @typedef {import('./context.js').GroupState} GroupState */
/** @typedef {import('../types.js').PartNote} PartNote */

/** @param {any} ctx  The session's context (see Context in context.js). */
export function teachParts(ctx) {
  /**
   * @param {GroupState} g
   * @param {PartNote[]} notes
   * @param {number} from       The step that sounds first.
   * @param {boolean} forLesson
   */
  function playPreview(g, notes, from, forLesson) {
    cutPreview();
    // Hearing the part again is a new start: the last wrong key is forgotten.
    if (g.verdict && g.verdict.type === 'wrong') g.verdict = null;
    // A part may open with a silence (a riff that waits most of a bar before
    // its lead-in): the preview starts on its first note, not on the silence.
    if (notes.length) from = Math.max(from, notes.reduce((low, note) => Math.min(low, note.at), Infinity));
    const stepSeconds = ctx.transport.stepSeconds;
    const start = ctx.now.audio + PREVIEW_LEAD;
    const slides = slideSources(notes, false);
    const voices = [];
    let endStep = from;
    for (const note of notes) {
      const when = start + (note.at - from) * stepSeconds;
      const seconds = Math.max(0.03, (note.len || 1) * stepSeconds * 0.8);
      const slideFrom = slides.get(note);
      const voice = ctx.engine.play(g.group.instrument, note.note, note.vel || 100, when, seconds,
        slideFrom !== undefined ? { slideFrom } : {});
      if (voice) voices.push(voice);
      ctx.stage.autoNote('preview', g.id, note.note, ctx.now.toPerf(when), seconds * 1000);
      endStep = Math.max(endStep, note.at + (note.len || 1));
    }
    ctx.preview = {
      groupId: g.id, voices, start, from, stepSeconds, forLesson,
      end: start + (endStep - from) * stepSeconds,
      moments: momentsOf({ notes })
    };
  }

  /** Silences the preview without moving a lesson on. */
  function cutPreview() {
    if (!ctx.preview) return;
    for (const voice of ctx.preview.voices) ctx.engine.cut(voice);
    ctx.stage.autoCut('preview', null, ctx.now.perf, true);
    ctx.preview = null;
  }

  function startPreview(id) {
    const g = target(ctx, id);
    if (!g) return;
    if (lessonOn(ctx, g)) {
      const current = ctx.lesson.lesson;
      const piece = lessonPiece(current);
      if (piece) playPreview(g, piece.part.notes, piece.from, current.stage === 'listen');
      return;
    }
    if (g.part) playPreview(g, g.part.notes, 0, false);
  }

  function stopPreview() {
    if (!ctx.preview) return;
    const wasLesson = ctx.preview.forLesson;
    cutPreview();
    if (wasLesson) listened();
  }

  function startLesson(id) {
    // A lesson asks for particular keys; free play asks for none.
    if (ctx.freePlay) return;
    const g = target(ctx, id);
    if (!g || !g.part || !ctx.song) return;
    endLesson();
    cutPreview();
    if (g.repeating) ctx.stopRepeat(g);
    ctx.selectGroup(g.id);
    const fresh = newLesson(g.part, { barSteps: stepsPerBar(ctx.song) });
    if (fresh.stage === 'done') return;
    ctx.lesson = { groupId: g.id, lesson: fresh };
    freshFollow(ctx, g);
    listen();
  }

  /** The page plays the piece being taught. */
  function listen() {
    if (!ctx.lesson) return;
    const g = find(ctx, ctx.lesson.groupId);
    const piece = lessonPiece(ctx.lesson.lesson);
    if (g && piece) playPreview(g, piece.part.notes, piece.from, true);
  }

  /** The page finished playing the piece: the player's turn. */
  function listened() {
    if (!ctx.lesson || ctx.lesson.lesson.stage !== 'listen') return;
    ctx.lesson.lesson = lessonStep(ctx.lesson.lesson, { type: 'listened' });
    const g = find(ctx, ctx.lesson.groupId);
    if (g) freshFollow(ctx, g);
  }

  /** The player got through the piece being taught. */
  function lessonFinished(g, timeMs, lastAt) {
    if (!ctx.lesson) return;
    ctx.lesson.lesson = lessonStep(ctx.lesson.lesson, { type: 'finished' });
    if (ctx.lesson.lesson.stage === 'done') {
      ctx.lesson = null;
      freshFollow(ctx, g);
      ctx.finishPart(g, timeMs, lastAt);
      return;
    }
    freshFollow(ctx, g);
    if (ctx.lesson.lesson.stage === 'listen') listen();
  }

  function endLesson() {
    if (!ctx.lesson) return;
    const g = find(ctx, ctx.lesson.groupId);
    if (ctx.preview && (ctx.preview.forLesson || ctx.preview.groupId === ctx.lesson.groupId)) cutPreview();
    ctx.lesson = null;
    if (g) freshFollow(ctx, g);
  }

  function lessonAgain() {
    if (!ctx.lesson) return;
    const g = find(ctx, ctx.lesson.groupId);
    if (!g) return;
    const stageNow = ctx.lesson.lesson.stage;
    if (stageNow === 'play') ctx.lesson.lesson = lessonStep(ctx.lesson.lesson, { type: 'again' });
    freshFollow(ctx, g);
    if (stageNow === 'whole') {
      // The whole part has no 'listen' stage of its own: just play it again.
      const piece = lessonPiece(ctx.lesson.lesson);
      if (piece) playPreview(g, piece.part.notes, piece.from, false);
    } else {
      listen();
    }
  }

  function lessonSkip() {
    if (!ctx.lesson) return;
    const g = find(ctx, ctx.lesson.groupId);
    ctx.lesson.lesson = lessonStep(ctx.lesson.lesson, { type: 'skip' });
    // Skipping past the end only ends the lesson: the part was not played through.
    if (ctx.lesson.lesson.stage === 'done' || !g) {
      endLesson();
      return;
    }
    if (ctx.preview && ctx.preview.forLesson) cutPreview();
    freshFollow(ctx, g);
    if (ctx.lesson.lesson.stage === 'listen') listen();
  }

  /** The preview's share of a tick: notice when it has run out. */
  function tickPreview() {
    const { preview } = ctx;
    if (!preview || ctx.now.audio < preview.end) return;
    ctx.preview = null;
    if (preview.forLesson) listened();
  }

  return {
    cutPreview, startPreview, stopPreview, startLesson, lessonFinished, endLesson, lessonAgain, lessonSkip, tickPreview
  };
}
