// @ts-check
// A stand-in for Chrome's MIDIAccess, for tests and for driving the app with
// no keyboard plugged in. It copies only what app/core/midi.js relies on.

/**
 * @typedef {object} FakeInput
 * @property {any} input   The input object itself, as the app sees it.
 * @property {(bytes: ArrayLike<number>, timeStamp?: number) => void} send
 *   Delivers a message, as if the keyboard sent it. Nothing happens while it is unplugged.
 * @property {() => void} disconnect   Unplugs it. It stays in the list, as Chrome's do.
 * @property {() => void} reconnect    Plugs it back in.
 * @property {() => void} remove       Takes it out of the list altogether.
 */

/**
 * @returns {{ access: any, addInput: (id: string, name: string, options?: { openError?: string }) => FakeInput }}
 */
export function createFakeAccess() {
  const inputs = new Map();
  const access = {
    inputs,
    outputs: new Map(),
    sysexEnabled: false,
    /** @type {null | ((event: any) => void)} */
    onstatechange: null
  };

  function changed(port) {
    if (access.onstatechange) access.onstatechange({ port, target: access });
  }

  /**
   * @param {string} id
   * @param {string} name
   * @param {{ openError?: string }} [options]  openError: open() fails with this message.
   */
  function addInput(id, name, options = {}) {
    const input = {
      id,
      name,
      manufacturer: '',
      type: 'input',
      state: 'connected',
      connection: 'closed',
      /** @type {null | ((event: any) => void)} */
      onmidimessage: null,
      open() {
        if (options.openError) return Promise.reject(new Error(options.openError));
        input.connection = 'open';
        return Promise.resolve(input);
      },
      close() {
        input.connection = 'closed';
        return Promise.resolve(input);
      }
    };
    inputs.set(id, input);
    changed(input);
    return {
      input,
      send(bytes, timeStamp) {
        if (input.state !== 'connected' || !input.onmidimessage) return;
        const stamp = Number.isFinite(timeStamp) ? timeStamp : performance.now();
        input.onmidimessage({ data: Uint8Array.from(bytes), timeStamp: stamp, target: input });
      },
      disconnect() {
        input.state = 'disconnected';
        input.connection = 'closed';
        changed(input);
      },
      reconnect() {
        input.state = 'connected';
        changed(input);
      },
      remove() {
        inputs.delete(id);
        input.state = 'disconnected';
        changed(input);
      }
    };
  }

  return { access, addInput };
}
