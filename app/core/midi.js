// @ts-check
// Messages from MIDI keyboards: reading the bytes, and keeping one listener on
// every input across plugging and unplugging. The device handling grew out of
// tools/sound-palette.html and tools/dancer-check.html, where it was proven.

/**
 * @typedef {object} MidiMessage
 * @property {'noteOn' | 'noteOff' | 'control' | 'pitchBend' | 'other'} type
 * @property {number} channel   1 to 16.
 * @property {number} [note]
 * @property {number} [velocity]
 * @property {number} [controller]
 * @property {number} [value]   For a controller 0 to 127; for pitch bend -1 to 1.
 */

/**
 * @typedef {object} NoteInfo
 * @property {string} key         inputId|channel|note, the same for a key's press and its release.
 * @property {string} inputId
 * @property {string} deviceName
 * @property {number} channel
 * @property {number} note
 * @property {number} velocity
 * @property {boolean} down
 * @property {number} timeMs      The message's own time stamp, on the performance.now() clock.
 */

/**
 * @typedef {object} DeviceInfo
 * @property {string} id
 * @property {string} name
 * @property {boolean} connected
 * @property {string} [error]   Why it could not be opened, when it could not.
 */

/**
 * @typedef {object} MidiHandlers
 * @property {(note: NoteInfo) => void} [onNote]
 * @property {(control: { inputId: string, channel: number, controller: number, value: number, timeMs: number }) => void} [onControl]
 * @property {(bend: { inputId: string, channel: number, value: number, timeMs: number }) => void} [onPitchBend]
 * @property {(inputId: string) => void} [onInputGone]   Its held keys should be let go.
 * @property {(devices: DeviceInfo[]) => void} [onDevices]
 */

/**
 * Reads one MIDI message. A note-on with strength 0 is a note-off, as
 * keyboards send it that way.
 * @param {ArrayLike<number> | null | undefined} bytes
 * @returns {MidiMessage}
 */
export function decodeMessage(bytes) {
  if (!bytes || bytes.length < 1) return { type: 'other', channel: 1 };
  const status = bytes[0];
  const kind = status & 0xF0;
  const channel = status >= 0x80 && status < 0xF0 ? (status & 0x0F) + 1 : 1;
  if (bytes.length < 3) return { type: 'other', channel };
  const a = bytes[1] & 0x7F;
  const b = bytes[2] & 0x7F;
  if (kind === 0x90) return { type: b > 0 ? 'noteOn' : 'noteOff', channel, note: a, velocity: b };
  if (kind === 0x80) return { type: 'noteOff', channel, note: a, velocity: b };
  if (kind === 0xB0) return { type: 'control', channel, controller: a, value: b };
  if (kind === 0xE0) {
    const raw = (b << 7) | a;
    // Uneven halves (8192 below the middle, 8191 above) so both ends reach exactly -1 and 1.
    const value = raw < 8192 ? (raw - 8192) / 8192 : (raw - 8192) / 8191;
    return { type: 'pitchBend', channel, value };
  }
  return { type: 'other', channel };
}

function nameOf(input) {
  return input && input.name ? String(input.name) : 'Unknown device';
}

/**
 * Listens to every connected input of a MIDIAccess (a real one, or the fake
 * from fake-midi.js) and passes on what the keys and controls do.
 * @param {MidiHandlers} [handlers]
 */
export function createMidiInput(handlers = {}) {
  /** @type {any} */
  let access = null;
  /** @type {Map<string, any>} input id -> input being listened to */
  const attached = new Map();
  /** @type {Map<string, string>} input id -> why it would not open */
  const openErrors = new Map();
  let lastReport = '';

  function handleMessage(input, event) {
    const message = decodeMessage(event && event.data);
    const inputId = input && input.id ? String(input.id) : nameOf(input);
    const timeMs = event && Number.isFinite(event.timeStamp) ? event.timeStamp : 0;
    const channel = message.channel;
    if (message.type === 'noteOn' || message.type === 'noteOff') {
      const note = /** @type {number} */ (message.note);
      if (handlers.onNote) {
        handlers.onNote({
          key: inputId + '|' + channel + '|' + note,
          inputId,
          deviceName: nameOf(input),
          channel,
          note,
          velocity: /** @type {number} */ (message.velocity),
          down: message.type === 'noteOn',
          timeMs
        });
      }
    } else if (message.type === 'control') {
      if (handlers.onControl) {
        handlers.onControl({
          inputId, channel, timeMs,
          controller: /** @type {number} */ (message.controller),
          value: /** @type {number} */ (message.value)
        });
      }
    } else if (message.type === 'pitchBend') {
      if (handlers.onPitchBend) {
        handlers.onPitchBend({ inputId, channel, value: /** @type {number} */ (message.value), timeMs });
      }
    }
  }

  /** @returns {DeviceInfo[]} */
  function devices() {
    /** @type {DeviceInfo[]} */
    const list = [];
    if (!access || !access.inputs) return list;
    access.inputs.forEach((input) => {
      /** @type {DeviceInfo} */
      const info = { id: String(input.id), name: nameOf(input), connected: input.state === 'connected' };
      const error = openErrors.get(String(input.id));
      if (error && info.connected) info.error = error;
      list.push(info);
    });
    return list;
  }

  // Tells the app only when something it would show has changed.
  function reportDevices() {
    const list = devices();
    const text = JSON.stringify(list);
    if (text === lastReport) return;
    lastReport = text;
    if (handlers.onDevices) handlers.onDevices(list);
  }

  function detach(id) {
    const input = attached.get(id);
    if (!input) return;
    input.onmidimessage = null;
    attached.delete(id);
    if (handlers.onInputGone) handlers.onInputGone(id);
  }

  function attach(input) {
    const id = String(input.id);
    attached.set(id, input);
    openErrors.delete(id);
    // Assigning (not adding) the handler means an input can never have two.
    input.onmidimessage = (event) => handleMessage(input, event);
    Promise.resolve()
      .then(() => input.open())
      .catch((err) => {
        if (attached.get(id) !== input) return;
        openErrors.set(id, err && err.message ? String(err.message) : 'could not be opened');
        reportDevices();
      });
  }

  function refreshInputs() {
    if (!access || !access.inputs) return;
    const seen = new Set();
    access.inputs.forEach((input) => {
      const id = String(input.id);
      seen.add(id);
      if (input.state === 'connected') {
        if (attached.get(id) !== input) {
          if (attached.has(id)) detach(id);
          attach(input);
        }
      } else if (attached.has(id)) {
        detach(id);
      }
    });
    for (const id of [...attached.keys()]) {
      if (!seen.has(id)) detach(id);
    }
    reportDevices();
  }

  function stop() {
    if (access && access.onstatechange === refreshInputs) access.onstatechange = null;
    for (const id of [...attached.keys()]) detach(id);
    openErrors.clear();
    access = null;
    reportDevices();
  }

  return {
    /** @param {any} newAccess  A MIDIAccess, or the fake one. */
    useAccess(newAccess) {
      if (access) stop();
      access = newAccess;
      if (!access) return;
      access.onstatechange = refreshInputs;
      refreshInputs();
    },
    devices,
    stop
  };
}
