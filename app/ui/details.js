// @ts-check
// Details, as on the palette page: the device, the sound engine's state, a
// level meter, the browser's output delay, the keyboard-to-page delay, and
// how far apart the last presses of the same number key were.
// The meter and the facts are only worked out while the panel is open.

import { h, setText, foldPanel } from './dom.js';

const MAX_DELAYS = 100;
const MAX_GAPS = 8;

/** @param {number[]} values */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function createDetailsPanel() {
  const { details, body } = foldPanel('Details', 'details');
  details.classList.add('panel');
  const fill = h('div', { className: 'meter-fill' });
  const fact = (label) => {
    const dd = h('dd', { text: '–' });
    return { dt: h('dt', { text: label }), dd };
  };
  const device = fact('MIDI device');
  const engine = fact('Sound engine');
  const latency = fact('Browser\'s output delay');
  const midiDelay = fact('Keyboard to page');
  const gapFact = fact('Same number twice');
  setText(device.dd, 'not started');
  setText(engine.dd, 'not started');
  setText(gapFact.dd, 'press a group\'s number twice to see how far apart');
  body.append(
    h('h3', { text: 'Sound level' }),
    h('div', { className: 'meter', attrs: { role: 'img', 'aria-label': 'Sound level' } }, [fill]),
    h('dl', { className: 'facts' }, [device, engine, latency, midiDelay, gapFact].flatMap((f) => [f.dt, f.dd])),
    h('p', { className: 'note', text: 'The output delay is the browser\'s own estimate, and it is only part of the delay between key and ear. Trust your ears first.' })
  );

  /** @type {AudioContext | null} */
  let audio = null;
  /** @type {AnalyserNode | null} */
  let analyser = null;
  /** @type {Float32Array | null} */
  let data = null;
  /** @type {number[]} */
  const delays = [];
  /** @type {number[]} */
  const gaps = [];
  let raf = 0;
  /** @type {any} */
  let timer = 0;

  function updateFacts() {
    if (audio) {
      setText(engine.dd, audio.state === 'running' ? 'running at ' + audio.sampleRate + ' Hz' : audio.state + ' (click Start to resume)');
      const seconds = (audio.baseLatency || 0) + (/** @type {any} */ (audio).outputLatency || 0);
      setText(latency.dd, seconds > 0 ? 'about ' + Math.round(seconds * 1000) + ' ms' : 'not reported yet');
    }
    if (delays.length) {
      setText(midiDelay.dd, 'typical ' + median(delays).toFixed(1) + ' ms, worst ' + Math.max(...delays).toFixed(1) +
        ' ms over the last ' + delays.length + (delays.length === 1 ? ' message' : ' messages'));
    }
  }

  function drawMeter() {
    raf = 0;
    if (!details.open) return;
    if (analyser && data) {
      analyser.getFloatTimeDomainData(/** @type {any} */ (data));
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      fill.style.width = Math.min(100, (rms / 0.12) * 100).toFixed(1) + '%';
    }
    raf = requestAnimationFrame(drawMeter);
  }

  function opened() {
    clearInterval(timer);
    timer = 0;
    if (!details.open) return;
    updateFacts();
    timer = setInterval(updateFacts, 500);
    if (!raf) raf = requestAnimationFrame(drawMeter);
  }
  details.addEventListener('toggle', opened);

  return {
    element: details,
    /** @param {AudioContext | null} context @param {AnalyserNode | null} node */
    setAudio(context, node) {
      audio = context;
      analyser = node;
      data = node ? new Float32Array(node.fftSize) : null;
      updateFacts();
    },
    /** @param {string} text */
    setDevice(text) {
      setText(device.dd, text);
    },
    /** A key's trip from the keyboard to the page, in ms. Cheap: no drawing. @param {number} ms */
    noteDelay(ms) {
      if (!Number.isFinite(ms)) return;
      delays.push(Math.max(0, ms));
      if (delays.length > MAX_DELAYS) delays.shift();
    },
    /**
     * Two presses of the same number key, this far apart. Shown at once, newest last.
     * @param {number} ms @param {number} limit  The longest gap that counts as a double press.
     */
    pressGap(ms, limit) {
      if (!Number.isFinite(ms)) return;
      gaps.push(Math.round(ms));
      if (gaps.length > MAX_GAPS) gaps.shift();
      const newest = gaps[gaps.length - 1];
      setText(gapFact.dd, newest + ' ms apart: ' + (newest <= limit ? 'a double press' : 'too slow to count') +
        '. Up to ' + limit + ' ms counts.' + (gaps.length > 1 ? ' Last ' + gaps.length + ', newest last: ' + gaps.join(', ') + ' ms.' : ''));
    },
    gapText: () => gapFact.dd.textContent,
    updateFacts,
    stop() {
      clearInterval(timer);
      timer = 0;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}
