// @ts-check
// Names that more than one part of the app has to agree on.

/** What dancers can do on a wrong note. The stage knows how to draw each one. */
export const REACTIONS = ['stumble', 'fall', 'shake'];

/** Bigger moves that a trigger can set off. The stage knows how to draw each one. */
export const ROUTINES = ['cheer', 'spin', 'wave'];

/**
 * Which drum each key plays, by the key's place within its octave (C is 0,
 * C# is 1 and so on up to B, 11), so that every octave of the keyboard works.
 */
export const DRUM_KEYS = {
  kick: 0,      // C
  snare: 2,     // D
  clap: 3,      // D#
  lowTom: 5,    // F
  hat: 6,       // F#
  highTom: 9,   // A
  openHat: 10   // A#
};
