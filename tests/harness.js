// @ts-check
// A very small test runner for the browser. No build step, no dependencies.
//
// A test file lives in tests/unit/, has a name ending in .test.js, and looks like this:
//
//   import { test, assert } from '../harness.js';
//   test('adds up', () => { assert.equal(1 + 1, 2); });
//
// To run every test file, open tests/ through the local server, or run
// "python tools/run_tests.py", which does the same without a window.

/** @typedef {{ file: string, name: string, fn: () => (void | Promise<void>) }} Entry */
/** @typedef {{ file: string, name: string, ok: boolean, ms: number, error?: string }} Result */
/** @typedef {{ test: string, name: string, canvas: HTMLCanvasElement }} Shot */

/** @type {Entry[]} */
const entries = [];
/** @type {Shot[]} */
const shots = [];
let currentFile = '';
let currentTest = '';

/**
 * Registers a test. It passes unless it throws or its promise rejects.
 * @param {string} name
 * @param {() => (void | Promise<void>)} fn
 */
export function test(name, fn) {
  entries.push({ file: currentFile, name, fn });
}

/**
 * Keeps a picture of a canvas as it is right now. The test page shows the
 * pictures under the results, and "python tools/run_tests.py --shots DIR"
 * saves each one as DIR/<name>.png.
 * @param {string} name  Lower-case letters, digits and dashes only.
 * @param {HTMLCanvasElement | OffscreenCanvas} canvas
 */
export function shot(name, canvas) {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(name)) {
    throw new Error('A picture name uses only lower-case letters, digits and dashes: ' + name);
  }
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  const context = copy.getContext('2d');
  if (context) context.drawImage(canvas, 0, 0);
  shots.push({ test: currentTest, name, canvas: copy });
}

/** The pictures taken so far. */
export function takenShots() {
  return shots.slice();
}

// ---------- Checks ----------

/** A short, readable form of any value, for failure messages. */
function show(value) {
  let text;
  try {
    text = JSON.stringify(value, (key, item) => {
      if (item === undefined) return '(undefined)';
      if (typeof item === 'number' && !Number.isFinite(item)) return String(item);
      if (typeof item === 'function') return '(function)';
      if (item instanceof Map) return { Map: [...item] };
      if (item instanceof Set) return { Set: [...item] };
      if (ArrayBuffer.isView(item)) return Array.from(/** @type {any} */ (item));
      return item;
    });
  } catch (err) {
    text = String(value);
  }
  if (text === undefined) text = String(value);
  return text.length > 400 ? text.slice(0, 400) + '…' : text;
}

/** True when two values are the same all the way down. NaN counts as equal to NaN. */
function same(a, b) {
  if (a === b || (a !== a && b !== b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [key, value] of a) {
      if (!b.has(key) || !same(value, b.get(key))) return false;
    }
    return true;
  }
  if (a instanceof Set) {
    if (a.size !== b.size) return false;
    for (const value of a) {
      if (!b.has(value)) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key) && same(a[key], b[key]));
}

function fail(message, detail) {
  throw new Error(message ? message + ': ' + detail : detail);
}

export const assert = {
  /** Passes when the value is true-like. */
  ok(value, message = '') {
    if (!value) fail(message, 'expected something true, got ' + show(value));
  },
  /** Passes when the two are exactly the same value (===, and NaN equals NaN). */
  equal(actual, expected, message = '') {
    if (!(actual === expected || (actual !== actual && expected !== expected))) {
      fail(message, 'expected ' + show(expected) + ', got ' + show(actual));
    }
  },
  /** Passes when the two have the same contents all the way down. */
  deepEqual(actual, expected, message = '') {
    if (!same(actual, expected)) fail(message, 'expected ' + show(expected) + ', got ' + show(actual));
  },
  /** Passes when a number is within `tolerance` of the expected one. */
  near(actual, expected, tolerance, message = '') {
    if (!(Math.abs(actual - expected) <= tolerance)) {
      fail(message, 'expected ' + show(expected) + ' give or take ' + show(tolerance) + ', got ' + show(actual));
    }
  },
  /** Passes when the function throws. */
  throws(fn, message = '') {
    let threw = false;
    try {
      fn();
    } catch (err) {
      threw = true;
    }
    if (!threw) fail(message, 'expected an error, but none was thrown');
  },
  /** Always fails, with this message. */
  fail(message) {
    throw new Error(message);
  }
};

// ---------- Running ----------

function describe(err) {
  if (!(err instanceof Error)) return String(err);
  const lines = (err.stack || '').split('\n')
    .filter((line) => !line.includes('/tests/harness.js'))
    .map((line) => line.replace(location.origin, ''))
    .slice(0, 6);
  const stack = lines.join('\n');
  return stack.includes(err.message) ? stack : err.name + ': ' + err.message + (stack ? '\n' + stack : '');
}

function withTimeout(fn, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('still running after ' + ms / 1000 + ' seconds')), ms);
    Promise.resolve().then(fn).then((value) => {
      clearTimeout(timer);
      resolve(value);
    }, (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Loads one test file from tests/unit/ and runs its tests one after another.
 * @param {string} file  For example "follower.test.js".
 * @param {{ timeoutMs?: number, onResult?: (result: Result) => void }} [options]
 * @returns {Promise<Result[]>}
 */
export async function runFile(file, options = {}) {
  const timeoutMs = options.timeoutMs || 20000;
  /** @type {Result[]} */
  const results = [];
  const report = (result) => {
    results.push(result);
    if (options.onResult) options.onResult(result);
  };
  const first = entries.length;
  currentFile = file;
  try {
    await import('./unit/' + file);
  } catch (err) {
    report({ file, name: 'the file loads', ok: false, ms: 0, error: describe(err) });
    return results;
  } finally {
    currentFile = '';
  }
  for (const entry of entries.slice(first)) {
    currentTest = entry.name;
    const started = performance.now();
    try {
      await withTimeout(entry.fn, timeoutMs);
      report({ file, name: entry.name, ok: true, ms: Math.round(performance.now() - started) });
    } catch (err) {
      report({ file, name: entry.name, ok: false, ms: Math.round(performance.now() - started), error: describe(err) });
    }
  }
  currentTest = '';
  return results;
}
