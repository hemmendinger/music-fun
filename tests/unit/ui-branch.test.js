// @ts-check
// The branch's name on the page: what is shown for which branch, what the
// server answers, and that the real page shows what the server said.

import { test, assert } from '../harness.js';
import { branchLabel, branchTitle, askBranch, showBranch } from '../../app/ui/branch.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('every branch but main is shown by its name', () => {
  assert.equal(branchLabel('dev'), 'dev');
  assert.equal(branchLabel('claude/kitten-colours'), 'claude/kitten-colours');
  assert.equal(branchLabel('  dev\n'), 'dev');
  assert.equal(branchLabel('main'), '', 'main is the finished version and shows nothing');
  assert.equal(branchLabel(''), '');
  assert.equal(branchLabel(null), '');
  assert.equal(branchLabel(undefined), '');
  assert.equal(branchLabel(7), '');
});

test('the tab’s title starts with the branch, without what stands before its last slash', () => {
  assert.equal(branchTitle('dev', 'music-fun'), 'dev · music-fun');
  assert.equal(branchTitle('claude/kitten-colours', 'music-fun'), 'kitten-colours · music-fun');
  assert.equal(branchTitle('odd/', 'music-fun'), 'odd/ · music-fun', 'a name ending in a slash is kept whole');
  assert.equal(branchTitle('main', 'music-fun'), 'music-fun');
  assert.equal(branchTitle('', 'music-fun'), 'music-fun');
});

test('asking the server: its answer is used, and anything else counts as no answer', async () => {
  /** @type {string[]} */
  const asked = [];
  const answer = (/** @type {any} */ value, ok = true) => async (/** @type {string} */ url) => {
    asked.push(url);
    return { ok, json: async () => value };
  };
  assert.equal(await askBranch(answer({ branch: 'dev' })), 'dev');
  assert.deepEqual(asked, ['/__branch']);
  assert.equal(await askBranch(answer({ branch: 'dev' }, false)), '', 'a server that answers "not found"');
  assert.equal(await askBranch(answer({ branch: 12 })), '', 'a branch that is not words');
  assert.equal(await askBranch(answer({})), '');
  assert.equal(await askBranch(answer(null)), '');
  assert.equal(await askBranch(async () => { throw new Error('no server'); }), '', 'no server at all');
  assert.equal(await askBranch(async () => ({ ok: true, json: async () => { throw new Error('not JSON'); } })), '');
});

test('showing a branch fills the tag and the title, and main clears them again', () => {
  const doc = document.implementation.createHTMLDocument('music-fun');
  const tag = doc.createElement('span');
  tag.hidden = true;
  doc.body.append(tag);

  showBranch(doc, tag, 'claude/kitten-colours', 'music-fun');
  assert.equal(tag.textContent, 'branch: claude/kitten-colours');
  assert.equal(tag.hidden, false);
  assert.ok(tag.title.includes('claude/kitten-colours'), 'the tag says what it is when pointed at');
  assert.equal(doc.title, 'kitten-colours · music-fun');

  showBranch(doc, tag, 'main', 'music-fun');
  assert.equal(tag.textContent, '');
  assert.equal(tag.hidden, true);
  assert.equal(tag.hasAttribute('title'), false);
  assert.equal(doc.title, 'music-fun');
});

test('the local server says which branch its folder is on', async () => {
  const response = await fetch('/__branch');
  assert.equal(response.ok, true);
  assert.ok((response.headers.get('Content-Type') || '').startsWith('application/json'));
  const answer = await response.json();
  assert.equal(typeof answer.branch, 'string');
  assert.equal(answer.branch, answer.branch.trim(), 'no stray spaces or line ends');
});

test('the real page shows the branch the server reports', async () => {
  const branch = await askBranch();
  const frame = document.createElement('iframe');
  frame.style.width = '1600px';
  frame.style.height = '1000px';
  frame.style.position = 'absolute';
  frame.style.left = '-2000px';
  document.body.append(frame);
  try {
    await new Promise((resolve, reject) => {
      frame.addEventListener('load', resolve, { once: true });
      frame.addEventListener('error', reject, { once: true });
      frame.src = '/index.html';
    });
    const doc = /** @type {Document} */ (frame.contentDocument);
    const wanted = branchTitle(branch, 'music-fun');
    const start = performance.now();
    while (!(doc.body.dataset.ready === 'true' && doc.title === wanted)) {
      if (performance.now() - start > 8000) throw new Error('waited 8000 ms for the title "' + wanted + '", it is "' + doc.title + '"');
      await wait(20);
    }
    const tag = /** @type {HTMLElement} */ (doc.querySelector('.top .branch-tag'));
    assert.ok(tag, 'the tag is in the top line');
    assert.equal(tag.textContent, branchLabel(branch) ? 'branch: ' + branchLabel(branch) : '');
    assert.equal(tag.hidden, branchLabel(branch) === '');
    assert.equal(tag.previousElementSibling && tag.previousElementSibling.tagName, 'H1', 'right after the heading');
  } finally {
    frame.remove();
  }
});
