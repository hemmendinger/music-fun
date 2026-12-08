// @ts-check
// The one owner of the keys that are down. Keys are 'inputId|channel|note',
// as app/core/midi.js makes them.

// The input id is everything before the last two '|', so an id that itself
// holds a '|' still works.
function inputOf(key) {
  const last = key.lastIndexOf('|');
  const before = last > 0 ? key.lastIndexOf('|', last - 1) : -1;
  return before >= 0 ? key.slice(0, before) : key;
}

/**
 * @template [T=any]
 */
export function createHeldNotes() {
  /** @type {Map<string, T>} */
  const held = new Map();

  return {
    /**
     * Marks a key as down and keeps `info` with it. Returns the info stored
     * earlier when the key was already down (its sound should be stopped), or null.
     * @param {string} key
     * @param {T} info
     * @returns {T | null}
     */
    press(key, info) {
      const earlier = held.has(key) ? /** @type {T} */ (held.get(key)) : null;
      held.delete(key);  // so the newest press counts as the newest key
      held.set(key, info);
      return earlier;
    },
    /**
     * @param {string} key
     * @returns {T | null}  What was stored, or null when the key was not down.
     */
    release(key) {
      if (!held.has(key)) return null;
      const info = /** @type {T} */ (held.get(key));
      held.delete(key);
      return info;
    },
    /**
     * Lets go of every key of one input, for example one that was unplugged.
     * @param {string} inputId
     * @returns {T[]}
     */
    releaseInput(inputId) {
      const infos = [];
      for (const [key, info] of [...held]) {
        if (inputOf(key) !== inputId) continue;
        held.delete(key);
        infos.push(info);
      }
      return infos;
    },
    /** @returns {T[]} */
    releaseAll() {
      const infos = [...held.values()];
      held.clear();
      return infos;
    },
    /** @param {string} key */
    has(key) {
      return held.has(key);
    },
    /** The keys that are down, oldest first. */
    keys() {
      return [...held.keys()];
    },
    get size() {
      return held.size;
    }
  };
}
