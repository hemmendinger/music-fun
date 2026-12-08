// @ts-check
// The list of songs: the owner's own song files first, then the example.
//
// Own song files sit in this folder with names ending in ".local.js" and are
// never shared (git ignores them). Each one default-exports one song or an
// array of songs. They are found by asking the local server for this folder,
// which answers with a list of links to its files.

import example from './example.js';
import { loadSong } from '../core/song.js';

/** @typedef {import('../types.js').Song} Song */

/**
 * @param {{
 *   fetch?: (url: string) => Promise<{ ok: boolean, text: () => Promise<string> }>,
 *   importModule?: (url: string) => Promise<any>,
 *   folder?: string
 * }} [options]  fetch and importModule default to the browser's own; folder to this file's folder.
 * @returns {Promise<{ songs: Song[], problems: string[] }>}
 */
export async function loadSongs(options = {}) {
  const fetchText = options.fetch || ((url) => fetch(url));
  const importModule = options.importModule || ((url) => import(url));
  const folder = options.folder || new URL('./', import.meta.url).href;

  /** @type {Song[]} */
  const songs = [];
  /** @type {string[]} */
  const problems = [];

  /** @param {any} raw @param {string} file */
  function add(raw, file) {
    const loaded = loadSong(raw);
    loaded.problems.forEach((text) => problems.push('In ' + file + ': ' + text));
    if (songs.some((song) => song.id === loaded.song.id)) {
      problems.push('In ' + file + ': another song already has the id "' + loaded.song.id + '", so this one is left out.');
      return;
    }
    songs.push(loaded.song);
  }

  for (const file of await localFiles(fetchText, folder)) {
    let module;
    try {
      module = await importModule(new URL(file, folder).href);
    } catch (err) {
      problems.push('The song file ' + file + ' could not be read, so it is left out. The browser said: ' +
        (err && err.message ? err.message : String(err)));
      continue;
    }
    const value = module && module.default;
    const list = Array.isArray(value) ? value : [value];
    if (!value || !list.length) {
      problems.push('The song file ' + file + ' has no song in it. It should end with "export default" and the song.');
      continue;
    }
    list.forEach((raw) => add(raw, file));
  }

  add(example, 'example.js');
  return { songs, problems };
}

// Names of the *.local.js files in the folder listing, or none at all when
// there is no listing (for example on a server that does not give one).
async function localFiles(fetchText, folder) {
  try {
    const response = await fetchText(folder);
    if (!response || !response.ok) return [];
    const html = await response.text();
    const names = [...String(html).matchAll(/href="([^"?#/]+\.local\.js)"/g)].map((match) => decodeURIComponent(match[1]));
    return [...new Set(names)].sort();
  } catch (err) {
    return [];
  }
}
