// @ts-check
// Note numbers and names. 60 is C4, the middle C, as on the keyboard's own labels.

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const BLACK = new Set([1, 3, 6, 8, 10]);

/**
 * The key's place within its octave: C is 0, C# is 1 and so on up to B, 11.
 * @param {number} n
 */
export function pitchClass(n) {
  return ((n % 12) + 12) % 12;
}

/**
 * 'C4' for 60, 'F#2' for 42. Sharps are written with '#'.
 * @param {number} n
 */
export function noteName(n) {
  return NAMES[pitchClass(n)] + (Math.floor(n / 12) - 1);
}

/**
 * The note number for a name such as 'C4', 'F#2' or 'Bb3', or null when the
 * name cannot be read.
 * @param {string} name
 * @returns {number | null}
 */
export function noteNumber(name) {
  const match = /^\s*([A-Ga-g])([#b]?)(-?\d+)\s*$/.exec(String(name));
  if (!match) return null;
  const letter = /** @type {keyof typeof LETTERS} */ (match[1].toUpperCase());
  const shift = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  return LETTERS[letter] + shift + (Number(match[3]) + 1) * 12;
}

/** @param {number} n */
export function isBlackKey(n) {
  return BLACK.has(pitchClass(n));
}
