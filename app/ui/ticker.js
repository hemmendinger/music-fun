// @ts-check
// Calls a function at a steady pace, also while the page is out of sight.
//
// A page's own timers slow to about once a second when its tab is in the
// background or its window is covered. The repeats are handed to the sound
// engine only a little ahead of time, so that would leave gaps in the music.
// A worker's timers keep their pace, so the pulse comes from a tiny worker.
// If a worker cannot be made, the page's own timer is used instead.

const WORKER_CODE =
  'let timer = 0;' +
  'onmessage = (event) => {' +
  '  clearInterval(timer);' +
  '  if (event.data > 0) timer = setInterval(() => postMessage(0), event.data);' +
  '};';

/**
 * @param {() => void} fn       Called about every `everyMs`.
 * @param {number} everyMs      Thousandths of a second between calls.
 * @returns {() => void}        Call it to stop.
 */
export function startTicker(fn, everyMs) {
  /** @type {Worker | null} */
  let worker = null;
  /** @type {any} */
  let ownTimer = 0;
  let stopped = false;

  const useOwnTimer = () => {
    if (worker) worker.terminate();
    worker = null;
    if (!stopped && !ownTimer) ownTimer = setInterval(fn, everyMs);
  };

  try {
    const url = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = () => fn();
    worker.onerror = useOwnTimer;
    worker.postMessage(everyMs);
  } catch (err) {
    useOwnTimer();
  }

  return () => {
    stopped = true;
    if (worker) worker.terminate();
    worker = null;
    clearInterval(ownTimer);
    ownTimer = 0;
  };
}
