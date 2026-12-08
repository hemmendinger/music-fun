// @ts-check
// Details, as on the palette page: the device, the sound engine's state, a
// level meter, the browser's output delay and the keyboard-to-page delay.
// The meter and the facts are only worked out while the panel is open.

import { h, setText, foldPanel } from './dom.js';

const MAX_DELAYS = 100;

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
  setText(device.dd, 'not started');
  setText(engine.dd, 'not started');
  body.append(
    h('h3', { text: 'Sound level' }),
    h('div', { className: 'meter', attrs: { role: 'img', 'aria-label': 'Sound level' } }, [fill]),
    h('dl', { className: 'facts' }, [device, engine, latency, midiDelay].flatMap((f) => [f.dt, f.dd])),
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
    updateFacts,
    stop() {
      clearInterval(timer);
      timer = 0;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}
