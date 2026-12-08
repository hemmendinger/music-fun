// @ts-check
import { test, assert } from '../harness.js';
import example from '../../app/songs/example.js';
import { loadSongs } from '../../app/songs/index.js';
import { loadSong, partOf, momentsOf, phrasesOf, stepsPerBar } from '../../app/core/song.js';
import { DRUM_KEYS } from '../../app/names.js';
import { pitchClass, isBlackKey } from '../../app/core/notes.js';

test('the example song loads with no problems, as specified', () => {
  const { song, problems } = loadSong(example);
  assert.deepEqual(problems, []);
  assert.equal(song.title, 'Example loop');
  assert.equal(song.tempo, 118);
  assert.deepEqual(song.sections, [{ id: 'a', label: 'Part A', bars: 4 }, { id: 'b', label: 'Part B', bars: 2 }]);
  assert.deepEqual(song.groups.map((g) => [g.id, g.label, g.instrument, g.figure, g.color]), [
    ['bass', 'Giraffe athletes', 'bass', 'giraffeAthlete', '#f2a03d'],
    ['keys', 'Cat swimmers', 'lead', 'catSwimmer', '#e0457b'],
    ['drums', 'Jackal mummies', 'drums', 'jackalMummy', '#d8c9a8'],
    ['guitar', 'Dino skeletons', 'guitar', 'dinoSkeleton', '#9fb4d9'],
    ['voice', 'Parrot robots', 'voice', 'parrotRobot', '#39c5a0']
  ]);
});

test('the example parts: in range, 6 to 14 notes, reuse, new parts and a resting guitar', () => {
  const { song } = loadSong(example);
  for (const group of song.groups) {
    assert.ok(partOf(song, group.id, 'a'), group.id + ' plays in Part A');
    for (const section of song.sections) {
      const part = partOf(song, group.id, section.id);
      if (!part) continue;
      assert.ok(part.notes.length >= 6 && part.notes.length <= 14, group.id + ' ' + section.id + ' has 6 to 14 notes');
      for (const note of part.notes) assert.ok(note.note >= 41 && note.note <= 72, 'key within 41 to 72');
      if (group.id !== 'drums') {
        assert.ok(part.notes.every((note) => !isBlackKey(note.note)), group.id + ' uses white keys');
      }
    }
  }
  assert.equal(partOf(song, 'guitar', 'b'), null);
  const raw = /** @type {any} */ (example.parts);
  const reused = song.groups.filter((g) => typeof raw[g.id].b === 'string');
  const fresh = song.groups.filter((g) => raw[g.id].b && typeof raw[g.id].b === 'object');
  assert.ok(reused.length >= 1 && fresh.length >= 1);
});

test('the example has a lead-in, a slide, and drums with ghost hats', () => {
  const { song } = loadSong(example);
  const keys = /** @type {any} */ (partOf(song, 'keys', 'a'));
  const phrases = phrasesOf(keys, 4, stepsPerBar(song));
  assert.equal(phrases.length, 2);
  assert.deepEqual(phrases[1].moments.slice(0, 3).map((m) => m.at), [14, 15, 16], 'lead-in before bar 2');

  const bass = /** @type {any} */ (partOf(song, 'bass', 'a'));
  assert.equal(bass.notes.filter((note) => note.slide).length, 1);

  const drums = /** @type {any} */ (partOf(song, 'drums', 'a'));
  const played = drums.notes.filter((note) => !note.ghost).map((note) => pitchClass(note.note));
  const ghosts = drums.notes.filter((note) => note.ghost).map((note) => pitchClass(note.note));
  assert.ok(played.includes(DRUM_KEYS.kick) && played.includes(DRUM_KEYS.clap));
  assert.ok(played.every((pc) => pc === DRUM_KEYS.kick || pc === DRUM_KEYS.clap));
  assert.ok(ghosts.length >= 2 && ghosts.every((pc) => pc === DRUM_KEYS.hat));
  assert.ok(drums.notes.every((note) => note.note >= 57 && note.note <= 67), 'drums around C4');
  assert.ok(momentsOf(drums).length >= 4);
});

/** Fakes for the folder listing and the module loader. */
function fakes(listing, modules) {
  const imported = [];
  return {
    imported,
    options: {
      folder: 'http://test/app/songs/',
      fetch: async (url) => {
        if (listing instanceof Error) throw listing;
        return { ok: listing !== null, text: async () => listing || '' };
      },
      importModule: async (url) => {
        imported.push(url);
        const name = url.split('/').pop();
        const value = modules[name];
        if (value instanceof Error) throw value;
        return value;
      }
    }
  };
}

const ownSong = (id) => Object.assign(JSON.parse(JSON.stringify(example)), { id, title: 'Own ' + id });

test('own songs come first, then the example', async () => {
  const listing = '<ul><li><a href="example.js">example.js</a></li>' +
    '<li><a href="mine.local.js">mine.local.js</a></li><li><a href="two%20songs.local.js">x</a></li>' +
    '<li><a href="index.js">index.js</a></li></ul>';
  const { options, imported } = fakes(listing, {
    'mine.local.js': { default: ownSong('mine') },
    'two%20songs.local.js': { default: [ownSong('one'), ownSong('two')] }
  });
  const { songs, problems } = await loadSongs(options);
  assert.deepEqual(problems, []);
  assert.deepEqual(songs.map((song) => song.id), ['mine', 'one', 'two', 'example']);
  assert.equal(imported.length, 2);
});

test('a broken own song file is reported by name and the others still load', async () => {
  const listing = '<a href="bad.local.js">.</a><a href="empty.local.js">.</a><a href="typo.local.js">.</a>';
  const broken = ownSong('typo');
  broken.tempo = 999;
  const { options } = fakes(listing, {
    'bad.local.js': new SyntaxError('Unexpected token'),
    'empty.local.js': {},
    'typo.local.js': { default: broken }
  });
  const { songs, problems } = await loadSongs(options);
  assert.deepEqual(songs.map((song) => song.id), ['typo', 'example']);
  assert.ok(problems.some((text) => text.includes('bad.local.js') && text.includes('could not be read')));
  assert.ok(problems.some((text) => text.includes('empty.local.js') && text.includes('no song')));
  assert.ok(problems.some((text) => text.startsWith('In typo.local.js') && text.includes('999')));
});

test('with no listing, or no own songs, there is just the example and no problem', async () => {
  for (const listing of [null, new Error('offline'), '<p>nothing here</p>']) {
    const { options } = fakes(listing, {});
    const { songs, problems } = await loadSongs(options);
    assert.deepEqual(songs.map((song) => song.id), ['example']);
    assert.deepEqual(problems, []);
  }
});

test('through the real server, the example is found', async () => {
  const { songs } = await loadSongs();
  assert.equal(songs[songs.length - 1].id, 'example');
});
