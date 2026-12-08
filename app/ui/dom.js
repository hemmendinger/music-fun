// @ts-check
// Small helpers for building the page's controls without innerHTML, and for
// changing them only when something really changed.

/**
 * Makes an element.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, any>} [props]  className, text, attrs, dataset, on, and any element property.
 * @param {(Node | string | null | undefined | false)[]} [children]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (name === 'text') node.textContent = String(value);
    else if (name === 'attrs') for (const [a, v] of Object.entries(value)) node.setAttribute(a, String(v));
    else if (name === 'dataset') Object.assign(node.dataset, value);
    else if (name === 'on') for (const [type, fn] of Object.entries(value)) node.addEventListener(type, fn);
    else /** @type {any} */ (node)[name] = value;
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';

/**
 * Makes an SVG element.
 * @param {string} tag
 * @param {Record<string, string | number>} [attrs]
 * @returns {SVGElement}
 */
export function svg(tag, attrs = {}) {
  const node = /** @type {SVGElement} */ (document.createElementNS(SVG, tag));
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

/** Sets an element's text only when it differs. @param {Node} node @param {string} text */
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/** Sets or removes an attribute only when it differs. @param {Element} node @param {string} name @param {string | null} value */
export function setAttr(node, name, value) {
  if (value === null) {
    if (node.hasAttribute(name)) node.removeAttribute(name);
  } else if (node.getAttribute(name) !== value) {
    node.setAttribute(name, value);
  }
}

/** @param {Element} node @param {string} name @param {boolean} on */
export function setClass(node, name, on) {
  if (node.classList.contains(name) !== on) node.classList.toggle(name, on);
}

/** @param {HTMLElement} node @param {boolean} hidden */
export function setHidden(node, hidden) {
  if (node.hidden !== hidden) node.hidden = hidden;
}

/** @param {HTMLButtonElement | HTMLInputElement | HTMLSelectElement} node @param {boolean} disabled */
export function setDisabled(node, disabled) {
  if (node.disabled !== disabled) node.disabled = disabled;
}

/**
 * A button that shows its computer key in a small box after its words.
 * @param {string} text
 * @param {string | null} keyLabel
 * @param {() => void} onClick
 * @param {Record<string, any>} [props]
 */
export function keyButton(text, keyLabel, onClick, props = {}) {
  const words = h('span', { className: 'words', text });
  const button = h('button', Object.assign({ type: 'button', on: { click: onClick } }, props), [
    words,
    keyLabel ? h('kbd', { text: keyLabel }) : null
  ]);
  return { button, words };
}

/**
 * A folding panel: a <details> with a heading line.
 * @param {string} title
 * @param {string} id
 */
export function foldPanel(title, id) {
  const body = h('div', { className: 'fold-body' });
  const details = h('details', { className: 'fold', id }, [h('summary', { text: title }), body]);
  return { details, body };
}
