import { createEmptyPage, makeId } from './storage.js';
import { COLOR_NAMES } from './colors.js';
import { MIN_ZOOM, MAX_ZOOM } from './canvas.js';
import { MAX_NAME_LENGTH } from './pages.js';
import { MIN_TEXT_SIZE, MAX_TEXT_SIZE } from './textsize.js';

export const FILE_FORMAT = 'freeform-notes-page';
export const FILE_VERSION = 1;
// Browser storage holds about 5 MB in total, so a bigger file could never be saved
export const MAX_IMPORT_BYTES = 5_000_000;

const IMPORTED_NAME = 'Imported page';

// Only what the formatting buttons make. Any other tag is replaced by its
// contents, so the text stays but the tag goes.
const ALLOWED_TAGS = new Set([
  'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'span', 'div', 'p', 'br',
  'h1', 'h2', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th',
]);
// Removed together with everything inside them
const REMOVED_TAGS = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'template',
  'noscript', 'title', 'textarea', 'select', 'link', 'meta', 'base', 'img', 'video',
  'audio', 'picture', 'source', 'canvas', 'input', 'form', 'button',
]);
const HTML_NS = 'http://www.w3.org/1999/xhtml';

const namedColor = (prefix) => new RegExp(`^var\\(--${prefix}-(${COLOR_NAMES.join('|')})\\)$`);
const TEXT_COLOR = namedColor('text');
const HIGHLIGHT_COLOR = namedColor('highlight');

// Each check must match the whole value, which also keeps out url(...) and the like
const ALLOWED_STYLES = {
  'color': (value) => TEXT_COLOR.test(value),
  'background-color': (value) => HIGHLIGHT_COLOR.test(value),
  'font-size': (value) => {
    const px = /^(\d+(\.\d+)?)px$/.exec(value);
    return !!px && Number(px[1]) >= MIN_TEXT_SIZE && Number(px[1]) <= MAX_TEXT_SIZE;
  },
  'font-weight': (value) => /^(normal|bold|[1-9]00)$/.test(value),
  'font-style': (value) => /^(normal|italic)$/.test(value),
  'text-decoration-line': (value) => /^(none|underline|line-through|underline line-through)$/.test(value),
};

export class ImportError extends Error {}

// Returns { page, skipped }: a new page (new id, so it never replaces an
// existing one) and how many damaged boxes and lines were left out.
export function pageFromFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError("It isn't a valid JSON file.");
  }
  // Also accepts a page copied straight out of the browser's storage
  const source = data?.format === FILE_FORMAT ? data.page : data;
  if (!isObject(source) || !(Array.isArray(source.textBoxes) || Array.isArray(source.strokes))) {
    throw new ImportError("It isn't a Freeform Notes page.");
  }

  const page = createEmptyPage(cleanName(source.name));
  page.view = cleanView(source.view);
  let skipped = 0;
  for (const box of source.textBoxes ?? []) {
    const clean = cleanBox(box);
    if (clean) page.textBoxes.push(clean);
    else skipped++;
  }
  for (const stroke of source.strokes ?? []) {
    const clean = cleanStroke(stroke);
    if (clean) page.strokes.push(clean);
    else skipped++;
  }
  return { page, skipped };
}

function cleanName(name) {
  const trimmed = typeof name === 'string' ? name.trim().slice(0, MAX_NAME_LENGTH) : '';
  return trimmed || IMPORTED_NAME;
}

function cleanView(view) {
  const { x, y, zoom } = isObject(view) ? view : {};
  if (![x, y, zoom].every(Number.isFinite) || zoom <= 0) return { x: 0, y: 0, zoom: 1 };
  return { x, y, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) };
}

function cleanBox(box) {
  if (!isObject(box) || typeof box.html !== 'string') return null;
  if (![box.x, box.y, box.width].every(Number.isFinite) || box.width <= 0) return null;
  return { id: makeId(), x: box.x, y: box.y, width: box.width, html: cleanHtml(box.html) };
}

function cleanStroke(stroke) {
  if (!isObject(stroke) || !Number.isFinite(stroke.size) || stroke.size <= 0) return null;
  const { points } = stroke;
  if (!Array.isArray(points) || !points.length) return null;
  if (!points.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
  return {
    id: makeId(),
    color: COLOR_NAMES.includes(stroke.color) ? stroke.color : 'default',
    size: stroke.size,
    points: points.map(([x, y]) => [x, y]),
  };
}

// Keeps only the tags, attributes and styles the app itself makes, so a file
// can't run scripts, load things from the internet or cover up the app.
// DOMParser builds the HTML without running or loading anything.
export function cleanHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  cleanChildren(doc.body);
  return doc.body.innerHTML;
}

function cleanChildren(parent) {
  for (const node of [...parent.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) continue;
    if (node.nodeType !== Node.ELEMENT_NODE) {
      node.remove(); // comments and the like
      continue;
    }
    const tag = node.localName;
    // SVG and maths elements are a different kind of element that can hide scripts and links
    if (node.namespaceURI !== HTML_NS || REMOVED_TAGS.has(tag)) {
      node.remove();
      continue;
    }
    cleanChildren(node);
    if (ALLOWED_TAGS.has(tag)) cleanAttributes(node);
    else node.replaceWith(...node.childNodes);
  }
}

function cleanAttributes(el) {
  const style = cleanStyle(el);
  const isChecklist = el.localName === 'ul' && el.classList.contains('checklist');
  const isTicked = el.localName === 'li' && el.getAttribute('data-checked') === 'true';

  for (const name of el.getAttributeNames()) el.removeAttribute(name);

  if (style) el.setAttribute('style', style);
  if (isChecklist) el.className = 'checklist';
  if (isTicked) el.setAttribute('data-checked', 'true');
}

function cleanStyle(el) {
  return Object.entries(ALLOWED_STYLES)
    .map(([property, isAllowed]) => {
      const value = el.style.getPropertyValue(property).trim();
      return value && isAllowed(value) ? `${property}: ${value};` : '';
    })
    .filter(Boolean)
    .join(' ');
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
