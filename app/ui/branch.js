// @ts-check
// Which branch of the project this page is showing. Several copies of the
// project can be open at once, each on its own branch and its own port, and
// they look alike: the branch's name in the tab's title and beside the
// heading tells them apart.
//
// The name comes from the local server (tools/serve.py, at /__branch), which
// reads it from the folder it serves. Nobody types it, so it cannot be wrong.
// On main, or behind any server that does not answer, nothing is shown.

/**
 * What to show for a branch: its name, or nothing for main and for no answer.
 * @param {unknown} branch
 */
export function branchLabel(branch) {
  const name = typeof branch === 'string' ? branch.trim() : '';
  return name === 'main' ? '' : name;
}

/**
 * The tab's title. The branch comes first, because a narrow tab shows only
 * the start of its title, and without what stands before its last slash
 * ("claude/" is the same for every session's branch).
 * @param {unknown} branch
 * @param {string} title  the page's own title
 */
export function branchTitle(branch, title) {
  const label = branchLabel(branch);
  if (!label) return title;
  const short = label.slice(label.lastIndexOf('/') + 1) || label;
  return short + ' · ' + title;
}

/**
 * Asks the server which branch its folder is on. '' when it does not say.
 * @param {(url: string) => Promise<any>} [fetcher]
 * @returns {Promise<string>}
 */
export async function askBranch(fetcher = (url) => fetch(url)) {
  try {
    const response = await fetcher('/__branch');
    if (!response || !response.ok) return '';
    const answer = await response.json();
    return answer && typeof answer.branch === 'string' ? answer.branch : '';
  } catch (err) {
    return '';
  }
}

/**
 * Puts the branch in the tab's title and in the tag beside the heading
 * ("branch: dev").
 * @param {Document} doc
 * @param {HTMLElement} tag
 * @param {unknown} branch
 * @param {string} title  the page's own title
 */
export function showBranch(doc, tag, branch, title) {
  const label = branchLabel(branch);
  tag.textContent = label ? 'branch: ' + label : '';
  tag.hidden = !label;
  if (label) tag.title = 'This page is showing the "' + label + '" branch of the project.';
  else tag.removeAttribute('title');
  doc.title = branchTitle(branch, title);
}
