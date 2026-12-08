// @ts-check
import { test, assert } from '../harness.js';
import {
  loadSong, stepsPerBar, stepSeconds, partSteps, partOf, momentsOf, phrasesOf
} from '../../app/core/song.js';

function goodSong() {
  return {
    id: 'test',
    title: 'Test',
    tempo: 120,
    sections: [{ id: 'a', label: 'Verse', bars: 2 }, { id: 'b', label: 'Chorus', bars: 2 }],
    groups: [
      { id: 'bass', label: 'Giraffes', instrument: 'bass', figure: 'g', color: '#f2a03d' },
      { id: 'keys', label: 'Cats', instrument: 'lead', figure: 'c', color: '#e0457b', size: 6 }
    ],
    parts: {
      bass: {
        a: { bars: 1, notes: [{ at: 8, note: 48 }, { at: 0, note: 45, len: 3 }, { at: 0, note: 40, ghost: true }] },
        b: 'a'
      },
      keys: { a: { bars: 2, notes: [{ at: 0, note: 64, vel: 80 }, { at: 0, note: 60 }] } }
    }
  };
}

/** Passes when one problem contains every one of these pieces of text. */
function hasProblem(problems, ...pieces) {
  const found = problems.some((text) => pieces.every((piece) => text.includes(piece)));
  assert.ok(found, 'a problem mentioning ' + pieces.join(' + ') + ' among ' + JSON.stringify(problems));
}

test('a good song loads with no problems, defaults filled and notes sorted', () => {
  const { song, problems } = loadSong(goodSong());
  assert.deepEqual(problems, []);
  assert.equal(song.beatsPerBar, 4);
  assert.equal(song.stepsPerBeat, 4);
  assert.equal(song.groups[0].size, 4);
  assert.equal(song.groups[1].size, 6);
  const bass = /** @type {any} */ (song.parts.bass.a);
  assert.deepEqual(bass.notes, [
    { at: 0, note: 40, len: 1, vel: 100, ghost: true },
    { at: 0, note: 45, len: 3, vel: 100 },
    { at: 8, note: 48, len: 1, vel: 100 }
  ]);
  assert.equal(song.parts.bass.b, song.parts.bass.a, 'a part name becomes the part it points to');
});

test('loading never changes what was passed in', () => {
  const raw = goodSong();
  const copy = JSON.parse(JSON.stringify(raw));
  loadSong(raw);
  assert.deepEqual(raw, copy);
});

test('helpers: steps, seconds, parts and resting groups', () => {
  const { song } = loadSong(goodSong());
  assert.equal(stepsPerBar(song), 16);
  assert.near(stepSeconds(song), 0.125, 1e-9);
  const part = /** @type {any} */ (partOf(song, 'keys', 'a'));
  assert.equal(partSteps(song, part), 32);
  assert.equal(partOf(song, 'keys', 'b'), null, 'the cats rest in the chorus');
  assert.equal(partOf(song, 'nobody', 'a'), null);
});

test('moments group keys pressed together, low to high, without ghosts', () => {
  const part = {
    bars: 1,
    notes: [
      { at: 4, note: 64 }, { at: 0, note: 60 }, { at: 4, note: 60 }, { at: 2, note: 66, ghost: true }, { at: 4, note: 64 }
    ]
  };
  assert.deepEqual(momentsOf(part), [{ at: 0, notes: [60] }, { at: 4, notes: [60, 64] }]);
});

test('phrases split at a silence of four steps, held notes counting as sound', () => {
  const part = {
    bars: 2,
    notes: [
      { at: 0, note: 60, len: 4 }, { at: 6, note: 62 },  // a silence of 2: same phrase
      { at: 12, note: 64 },                                // silence of 5 after step 7: new phrase
      { at: 13, note: 65, ghost: true },
      { at: 14, note: 65 }, { at: 15, note: 67 },
      { at: 16, note: 69 }
    ]
  };
  const phrases = phrasesOf(part);
  assert.equal(phrases.length, 2);
  assert.deepEqual(phrases[0].moments.map((m) => m.at), [0, 6]);
  assert.deepEqual(phrases[1].moments.map((m) => m.at), [12, 14, 15, 16]);
  assert.equal(phrases[1].from, 12);
  assert.equal(phrases[1].to, 17);
  assert.ok(phrases[1].notes.some((note) => note.ghost), 'ghost notes come with the phrase for its preview');
});

test('two lead-in notes before a bar line belong to the phrase they lead into', () => {
  const part = {
    bars: 2,
    notes: [
      { at: 0, note: 64, len: 2 }, { at: 2, note: 62, len: 2 }, { at: 4, note: 60, len: 2 },
      { at: 14, note: 60 }, { at: 15, note: 62 }, { at: 16, note: 64 }, { at: 20, note: 67 }
    ]
  };
  const phrases = phrasesOf(part);
  assert.equal(phrases.length, 2);
  assert.deepEqual(phrases[1].moments.map((m) => m.at), [14, 15, 16, 20]);
});

test('lead-in notes alone at the end of a part join the first phrase, before step 0', () => {
  const part = {
    bars: 1,
    notes: [{ at: 0, note: 57, len: 4 }, { at: 4, note: 60, len: 4 }, { at: 14, note: 55 }, { at: 15, note: 56 }]
  };
  const phrases = phrasesOf(part);
  assert.equal(phrases.length, 1);
  assert.deepEqual(phrases[0].moments.map((m) => m.at), [-2, -1, 0, 4]);
  assert.equal(phrases[0].from, -2);
  assert.deepEqual(phrases[0].notes.map((n) => n.at), [-2, -1, 0, 4]);
  assert.equal(part.notes[2].at, 14, 'the part itself is not changed');
});

// ---------- Broken songs ----------

test('a part for an unknown group or section is reported, the rest loads', () => {
  const raw = goodSong();
  /** @type {any} */ (raw.parts).drums = { a: { bars: 1, notes: [{ at: 0, note: 60 }] } };
  /** @type {any} */ (raw.parts.keys).bridge = { bars: 1, notes: [{ at: 0, note: 60 }] };
  const { song, problems } = loadSong(raw);
  hasProblem(problems, '"drums"', 'no such group');
  hasProblem(problems, '"Cats"', '"bridge"', 'no such section');
  assert.ok(partOf(song, 'keys', 'a'));
  assert.equal(problems.length, 2);
});

test('bad notes are reported by group, section and number, and left out', () => {
  const raw = goodSong();
  raw.parts.keys.a.notes.push(
    { at: 32, note: 60 }, { at: 1.5, note: 60 }, { at: 2, note: 128 }, { at: 3, note: 60, vel: 0 }, { at: 4, note: 60, len: -1 }
  );
  const { song, problems } = loadSong(raw);
  hasProblem(problems, 'Note number 3', '"Cats" in "Verse"', 'step 32', 'outside the part');
  hasProblem(problems, 'Note number 4', 'not a whole number');
  hasProblem(problems, 'Note number 5', '0 to 127');
  hasProblem(problems, 'Note number 6', 'strength');
  hasProblem(problems, 'Note number 7', 'length');
  const keys = /** @type {any} */ (partOf(song, 'keys', 'a'));
  assert.deepEqual(keys.notes.map((n) => [n.at, n.note, n.vel, n.len]), [
    [0, 60, 100, 1], [0, 64, 80, 1], [3, 60, 100, 1], [4, 60, 100, 1]
  ]);
});

test('a part with nothing to play is reported and dropped', () => {
  const raw = goodSong();
  /** @type {any} */ (raw.parts.keys).b = { bars: 1, notes: [{ at: 0, note: 60, ghost: true }] };
  /** @type {any} */ (raw.parts.bass).a = { bars: 1, notes: [] };
  const { song, problems } = loadSong(raw);
  hasProblem(problems, '"Cats" in "Chorus"', 'nothing for the player to play');
  hasProblem(problems, '"Giraffes" in "Verse"', 'nothing for the player to play');
  hasProblem(problems, '"Giraffes" in "Chorus"', 'no part there to repeat');
  assert.equal(partOf(song, 'keys', 'b'), null);
  assert.equal(partOf(song, 'bass', 'b'), null);
});

test('part names that point in a circle are reported', () => {
  const raw = goodSong();
  raw.sections.push({ id: 'c', label: 'Bridge', bars: 1 });
  /** @type {any} */ (raw.parts.keys).b = 'c';
  /** @type {any} */ (raw.parts.keys).c = 'b';
  /** @type {any} */ (raw.parts.bass).c = 'missing';
  const { song, problems } = loadSong(raw);
  hasProblem(problems, '"Cats"', 'circle');
  hasProblem(problems, '"Giraffes" in "Bridge"', '"missing"', 'no such section');
  assert.equal(partOf(song, 'keys', 'b'), null);
  assert.ok(partOf(song, 'keys', 'a'));
});

test('a chain of part names is followed', () => {
  const raw = goodSong();
  raw.sections.push({ id: 'c', label: 'Bridge', bars: 1 });
  /** @type {any} */ (raw.parts.bass).c = 'b';
  const { song, problems } = loadSong(raw);
  assert.deepEqual(problems, []);
  assert.equal(partOf(song, 'bass', 'c'), partOf(song, 'bass', 'a'));
});

test('two groups or sections with one id are reported and the second left out', () => {
  const raw = goodSong();
  raw.groups.push({ id: 'bass', label: 'More giraffes', instrument: 'bass', figure: 'g', color: '#ffffff' });
  raw.sections.push({ id: 'a', label: 'Verse again', bars: 1 });
  const { song, problems } = loadSong(raw);
  hasProblem(problems, 'Two groups', '"bass"');
  hasProblem(problems, 'Two sections', '"a"');
  assert.equal(song.groups.length, 2);
  assert.equal(song.sections.length, 2);
});

test('tempo, bar settings, colours and sizes out of range are reported and replaced', () => {
  const raw = /** @type {any} */ (goodSong());
  raw.tempo = 300;
  raw.beatsPerBar = 0;
  raw.groups[0].color = 'orange';
  raw.groups[1].size = 2.5;
  raw.sections[1].bars = 0;
  const { song, problems } = loadSong(raw);
  hasProblem(problems, 'tempo', '300', '40 to 240');
  hasProblem(problems, 'beats in a bar');
  hasProblem(problems, '"Giraffes"', 'colour');
  hasProblem(problems, '"Cats"', 'dancers');
  hasProblem(problems, '"Chorus"', 'bar');
  assert.equal(song.tempo, 240);
  assert.equal(song.beatsPerBar, 4);
  assert.equal(song.groups[0].color, '#cccccc');
  assert.equal(song.groups[1].size, 4);
  assert.equal(song.sections[1].bars, 1);
});

test('a missing tempo, title or id, and a song that is not there at all', () => {
  const raw = /** @type {any} */ (goodSong());
  delete raw.tempo;
  delete raw.title;
  delete raw.id;
  const { song, problems } = loadSong(raw);
  hasProblem(problems, 'no tempo');
  hasProblem(problems, 'no title');
  hasProblem(problems, '"id"');
  assert.equal(song.tempo, 120);
  const empty = loadSong(null);
  hasProblem(empty.problems, 'holds no song');
  assert.deepEqual(empty.song.groups, []);
  assert.deepEqual(empty.song.sections, []);
});

test('every problem is a plain sentence', () => {
  const raw = /** @type {any} */ (goodSong());
  raw.tempo = 'fast';
  raw.parts.keys.a.notes.push({ at: 'x', note: 60 });
  raw.parts.ghosts = {};
  const { problems } = loadSong(raw);
  assert.ok(problems.length >= 3);
  for (const text of problems) {
    assert.ok(/^[A-Z"]/.test(text) && text.endsWith('.'), 'starts with a capital and ends with a full stop: ' + text);
    assert.ok(!/undefined|null|NaN|\[object/.test(text), 'no programming words: ' + text);
  }
});
