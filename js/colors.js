import { getActiveContent, notifyChanged } from './editing.js';

// Each name needs --text-<name>, --highlight-<name> and --pen-<name> in BOTH
// themes in css/themes.css. Colors are saved by name, like
// style="color: var(--text-red)", so each mode can use its own shade.
export const COLOR_NAMES = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];

// The browser's color command only accepts real colors, not names. So we
// apply an unusual "marker" color first, then swap it for the named color.
// Letting the browser do the first step means it correctly handles
// selections that cross bold text, several lines, list items and so on.
const NAMES_WITH_NONE = ['none', ...COLOR_NAMES];
const TEXT_MARKERS = new Map(NAMES_WITH_NONE.map((name, i) => [`rgb(1, 2, ${i + 1})`, name]));
const HIGHLIGHT_MARKERS = new Map(NAMES_WITH_NONE.map((name, i) => [`rgb(1, 3, ${i + 1})`, name]));

// kind is 'text' or 'highlight'. name 'none' removes the color.
export function applyColor(kind, name) {
  const content = getActiveContent();
  if (!content || window.getSelection().isCollapsed) return;

  const markers = kind === 'text' ? TEXT_MARKERS : HIGHLIGHT_MARKERS;
  const marker = [...markers].find(([, markerName]) => markerName === name)?.[0];
  if (!marker) return;

  document.execCommand('styleWithCSS', false, true); // style="..." rather than <font> tags
  document.execCommand(kind === 'text' ? 'foreColor' : 'hiliteColor', false, marker);
  document.execCommand('styleWithCSS', false, false);

  tidyColors(content);
  notifyChanged(content);
}

// Swaps marker colors for named ones, and removes any other fixed colors the
// browser adds by itself (for example when two lines get joined). A fixed
// color wouldn't change when you switch modes, and could become unreadable.
export function tidyColors(content) {
  for (const el of content.querySelectorAll('[style]')) {
    tidyProperty(el, 'color', TEXT_MARKERS, 'text');
    tidyProperty(el, 'backgroundColor', HIGHLIGHT_MARKERS, 'highlight');
    if (!el.getAttribute('style')) el.removeAttribute('style');
  }
}

function tidyProperty(el, property, markers, prefix) {
  const value = el.style[property];
  if (!value || value.startsWith(`var(--${prefix}-`)) return;
  const name = markers.get(value);
  el.style[property] = name && name !== 'none' ? `var(--${prefix}-${name})` : '';
}

export function setupColors({ world }) {
  world.addEventListener('input', (event) => {
    if (event.target.classList?.contains('note-content')) tidyColors(event.target);
  }, true); // capture phase: runs before textboxes.js saves the HTML
}
