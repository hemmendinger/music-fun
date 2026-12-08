// @ts-check
// The test page: finds every test file in tests/unit/, runs them, shows the
// results, and posts them back when "python tools/run_tests.py" asked for that.

import { runFile, takenShots } from './harness.js';

const params = new URLSearchParams(location.search);
const only = params.get('only') || '';
const token = params.get('report') || '';
const sendShots = params.has('shots');

const summary = /** @type {HTMLElement} */ (document.getElementById('summary'));
const filesBox = /** @type {HTMLElement} */ (document.getElementById('files'));
const picturesBox = /** @type {HTMLElement} */ (document.getElementById('pictures'));

/** Things that went wrong outside any single test. */
const problems = [];
window.addEventListener('error', (event) => {
  problems.push('Error outside a test: ' + event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  problems.push('A promise failed with nobody listening: ' + (reason && reason.message ? reason.message : String(reason)));
});

// The local server lists a folder's files as links; the test files are read from that list.
async function findFiles() {
  const response = await fetch('unit/');
  if (!response.ok) throw new Error('the server answered ' + response.status + ' for tests/unit/');
  const html = await response.text();
  const names = [...html.matchAll(/href="([^"?#/]+\.test\.js)"/g)].map((match) => decodeURIComponent(match[1]));
  return [...new Set(names)].sort();
}

function showFile(file) {
  const section = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = 'tests/unit/' + file;
  const list = document.createElement('ul');
  section.append(heading, list);
  filesBox.append(section);
  return list;
}

function showResult(list, result) {
  const item = document.createElement('li');
  item.className = result.ok ? 'ok' : 'bad';
  item.textContent = result.name + (result.ok ? '' : ' (failed)');
  list.append(item);
  if (!result.ok) {
    const detail = document.createElement('pre');
    detail.textContent = result.error || 'no details';
    list.append(detail);
  }
}

function showPictures() {
  for (const picture of takenShots()) {
    const figure = document.createElement('figure');
    const image = document.createElement('img');
    image.src = picture.canvas.toDataURL('image/png');
    image.alt = picture.name;
    const caption = document.createElement('figcaption');
    caption.textContent = picture.name + (picture.test ? ' (from "' + picture.test + '")' : '');
    figure.append(image, caption);
    picturesBox.append(figure);
  }
}

async function post(path, body, type) {
  await fetch(path, { method: 'POST', headers: type ? { 'Content-Type': type } : {}, body });
}

async function sendReport(results) {
  if (sendShots) {
    for (const picture of takenShots()) {
      const blob = await new Promise((resolve) => picture.canvas.toBlob(resolve, 'image/png'));
      if (blob) await post('/__shot/' + token + '/' + picture.name + '.png', blob, 'image/png');
    }
  }
  await post('/__report/' + token, JSON.stringify({ results, problems }), 'application/json');
}

async function main() {
  const results = [];
  try {
    const files = (await findFiles()).filter((file) => !only || file.includes(only));
    if (!files.length) {
      problems.push(only
        ? 'No test file in tests/unit/ has "' + only + '" in its name.'
        : 'No test files were found in tests/unit/.');
    }
    for (const file of files) {
      const list = showFile(file);
      summary.textContent = 'Running ' + file + '…';
      results.push(...await runFile(file, { onResult: (result) => showResult(list, result) }));
    }
  } catch (err) {
    problems.push('Could not run the tests: ' + (err && err.message ? err.message : String(err)));
  }

  const failed = results.filter((result) => !result.ok).length;
  const good = !failed && !problems.length;
  summary.className = good ? 'good' : 'bad';
  summary.textContent = (results.length - failed) + ' passed, ' + failed + ' failed' +
    (problems.length ? '. ' + problems.join(' ') : '');
  document.title = 'Tests: ' + (results.length - failed) + ' passed, ' + failed + ' failed';
  showPictures();
  if (token) await sendReport(results);
}

main();
