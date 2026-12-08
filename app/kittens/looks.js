// @ts-check
// What each kitten looks like: its coat colour, its pose, its markings and its
// size. The looks are worked out from a fixed starting number, so the kitten
// for a key is the same kitten every time the page is opened.

/** The coat colours. With two poses that makes 32 different kittens, one for each key. */
export const COATS = [
  { name: 'ginger',     color: '#f2913d' },
  { name: 'cream',      color: '#f6e3b4' },
  { name: 'snow',       color: '#f4f1ea' },
  { name: 'grey',       color: '#9aa3b2' },
  { name: 'charcoal',   color: '#4b5263' },
  { name: 'cocoa',      color: '#9b6a4a' },
  { name: 'lavender',   color: '#b9a2f0' },
  { name: 'sky',        color: '#7cc4ff' },
  { name: 'mint',       color: '#7fdcb0' },
  { name: 'teal',       color: '#3fb7b0' },
  { name: 'butter',     color: '#ffd866' },
  { name: 'coral',      color: '#f0705a' },
  { name: 'periwinkle', color: '#8d9bf5' },
  { name: 'plum',       color: '#a35fb8' },
  { name: 'sand',       color: '#d9b382' },
  { name: 'leaf',       color: '#9ccc65' }
];

/** 'belly' lies on its back with all four paws up; 'paws' holds its two front paws out towards you. */
export const POSES = /** @type {const} */ (['belly', 'paws']);

/** plain: one colour. stripes: darker bands. socks: pale paws and tail tip. patch: a patch over one eye and ear. */
export const PATTERNS = /** @type {const} */ (['plain', 'stripes', 'socks', 'patch']);

/**
 * @typedef {object} KittenLook
 * @property {string} coat                       Name of the coat colour.
 * @property {string} color                      "#rrggbb"
 * @property {'belly' | 'paws'} pose
 * @property {'plain' | 'stripes' | 'socks' | 'patch'} pattern
 * @property {number} size                       1 is the usual size; from about 0.8 to 1.2.
 * @property {number} flip                       1, or -1 for a kitten drawn the other way round.
 * @property {number} phase                      Where in its slow sway this kitten starts.
 */

/**
 * A repeatable stream of numbers from 0 up to 1: the same seed always gives the same numbers.
 * @param {number} seed
 * @returns {() => number}
 */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Puts a list in a repeatable mixed-up order, in place. */
export function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * The looks for a number of kittens, in key order. No two kittens share both a
 * coat and a pose until there are more than 32 of them.
 * @param {number} count
 * @param {number} [seed]
 * @returns {KittenLook[]}
 */
export function makeLooks(count, seed = 322) {
  const random = seededRandom(seed);
  /** @type {KittenLook[]} */
  const looks = [];
  for (let i = 0; i < count; i++) {
    const coat = COATS[i % COATS.length];
    const round = Math.floor(i / COATS.length);
    looks.push({
      coat: coat.name,
      color: coat.color,
      pose: POSES[round % POSES.length],
      // The step of one per round keeps the two kittens of a colour in different markings.
      pattern: PATTERNS[(i + round) % PATTERNS.length],
      size: 0.8 + random() * 0.4,
      flip: random() < 0.5 ? -1 : 1,
      phase: random() * Math.PI * 2
    });
  }
  // Mixed up, so that neighbouring keys do not get neighbouring colours.
  return shuffle(looks, random);
}
