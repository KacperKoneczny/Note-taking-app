export const MAX_NOTES_CHARS = 20000; // same as MAX_NOTES_CHARS in ai.py
const CUT_MARK = '\n[The rest of the page was cut because it is too long.]';
const LIST_INDENT = '  ';
const BLOCK_TAGS = new Set(['div', 'p', 'h1', 'h2', 'ul', 'ol', 'table']);
const HEADING_MARKS = { h1: '# ', h2: '## ' };
const NORMAL_TEXT_SIZE = 16; // px, same as --note-font-size in css/themes.css. Not marked.
const TEXT_COLOR = /^var\(--text-([a-z]+)\)$/;
const HIGHLIGHT_COLOR = /^var\(--highlight-([a-z]+)\)$/;
const PX_SIZE = /^(\d+(?:\.\d+)?)px$/;
const PLAIN = withKey({});

// Returns { text, cut, labels }. Boxes are in reading order (top to bottom, then left to right)
// and labelled [box 1], [box 2]… with where they are, so answers and changes can point at them.
// labels[n - 1] is the id of [box n]. Drawings are left out.
// places: box id → { left, top, right, bottom } on screen, because a box's height depends on its
// text. visible: the part of the page on screen, in the same canvas pixels.
export function pageAsText(page, places = new Map(), visible = null) {
  const boxes = [...page.textBoxes].sort((a, b) => a.y - b.y || a.x - b.x);
  const parts = [`Page name: ${page.name}`];
  if (visible) {
    parts.push(`Visible on screen: x ${Math.round(visible.left)} to ${Math.round(visible.right)}, `
      + `y ${Math.round(visible.top)} to ${Math.round(visible.bottom)}`);
  }
  const labels = [];
  for (const box of boxes) {
    const text = htmlAsText(box.html);
    if (!text) continue;
    labels.push(box.id);
    parts.push(`[box ${labels.length}] ${placeText(box, places.get(box.id))}\n${text}`);
  }
  if (!labels.length) parts.push('(This page has no text yet.)');
  const text = parts.join('\n\n');
  if (text.length <= MAX_NOTES_CHARS) return { text, cut: false, labels };
  return { text: text.slice(0, MAX_NOTES_CHARS - CUT_MARK.length) + CUT_MARK, cut: true, labels };
}

function placeText(box, place) {
  const height = place ? `, height ${Math.round(place.bottom - place.top)}` : '';
  return `x ${Math.round(box.x)}, y ${Math.round(box.y)}, width ${Math.round(box.width)}${height}`;
}

function htmlAsText(html) {
  // DOMParser builds the HTML without running scripts or loading anything.
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const out = new Lines();
  readChildren(body, out, 0, PLAIN);
  out.end();
  return out.lines.join('\n');
}

// A list item's marker or a heading mark is held in `prefix` until its first text arrives, so
// an item whose text sits inside a <div> still gets its marker, and empty items are dropped.
// Text is kept as runs with their formatting, and the markers are added when the line ends, so
// bold text that spans two lines is marked on each line.
class Lines {
  lines = [];
  runs = [];
  linePrefix = '';
  prefix = '';

  add(text, format = PLAIN) {
    if (!this.runs.length) {
      text = text.trimStart();
      if (!text) return;
      this.linePrefix = this.prefix;
      this.prefix = '';
    }
    const last = this.runs.at(-1);
    if (last?.format.key === format.key) last.text += text;
    else this.runs.push({ text, format });
  }

  start(prefix = '') {
    this.end();
    if (prefix) this.prefix = prefix;
  }

  end() {
    const line = this.runs.map((run) => withMarks(run.text, run.format)).join('').trimEnd();
    if (line.trim()) this.lines.push(this.linePrefix + line);
    this.runs = [];
    this.linePrefix = '';
  }

  // At the end of an item or heading, so an unused marker doesn't carry over to the next line
  close() {
    this.end();
    this.prefix = '';
  }
}

function readChildren(parent, out, depth, format) {
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out.add(node.textContent.replace(/\s+/g, ' '), format);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      readElement(node, out, depth, formatOf(node, format));
    }
  }
}

function readElement(el, out, depth, format) {
  const tag = el.localName;
  if (tag === 'br') {
    out.end();
  } else if (tag === 'table') {
    out.start();
    for (const row of el.rows) {
      out.add([...row.cells].map((cell) => cellText(cell, formatOf(cell, format))).join(' | '));
      out.end();
    }
  } else if (tag === 'li') {
    out.start(LIST_INDENT.repeat(Math.max(depth - 1, 0)) + listMarker(el));
    readChildren(el, out, depth, format);
    out.close();
  } else if (tag === 'ul' || tag === 'ol') {
    out.start();
    readChildren(el, out, depth + 1, format);
    out.close();
  } else if (BLOCK_TAGS.has(tag)) {
    out.start(HEADING_MARKS[tag]);
    readChildren(el, out, depth, format);
    out.close();
  } else {
    readChildren(el, out, depth, format);
  }
}

// The formatting inside el: what it inherits, plus el's own tag and style.
// Underline and strikethrough only add, because CSS can't take away a parent's line either.
function formatOf(el, inherited) {
  const format = { ...inherited };
  const tag = el.localName;
  const style = el.style;
  if (tag === 'b' || tag === 'strong') format.bold = true;
  if (tag === 'i' || tag === 'em') format.italic = true;
  if (tag === 'u') format.underline = true;
  if (tag === 's' || tag === 'strike' || tag === 'del') format.strike = true;
  const weight = style.fontWeight;
  if (weight) format.bold = weight === 'bold' || weight === 'bolder' || Number(weight) >= 600;
  if (style.fontStyle) format.italic = style.fontStyle === 'italic';
  const lines = style.textDecorationLine || style.textDecoration;
  if (lines.includes('underline')) format.underline = true;
  if (lines.includes('line-through')) format.strike = true;
  const color = TEXT_COLOR.exec(style.color);
  if (color) format.color = color[1];
  const highlight = HIGHLIGHT_COLOR.exec(style.backgroundColor);
  if (highlight) format.highlight = highlight[1];
  const size = PX_SIZE.exec(style.fontSize);
  if (size) format.size = Number(size[1]) === NORMAL_TEXT_SIZE ? undefined : Number(size[1]);
  return withKey(format);
}

function withKey(format) {
  const { key, ...rest } = format;
  return { ...rest, key: JSON.stringify(rest) };
}

// Spaces at either end stay outside the markers, so "**word **" reads as "**word** "
function withMarks(text, format) {
  const [, before, core, after] = /^(\s*)(.*?)(\s*)$/s.exec(text);
  if (!core) return text;
  let marked = core;
  if (format.bold) marked = `**${marked}**`;
  if (format.italic) marked = `*${marked}*`;
  if (format.underline) marked = `__${marked}__`;
  if (format.strike) marked = `~~${marked}~~`;
  if (format.highlight) marked = `==${format.highlight} highlight: ${marked}==`;
  if (format.color) marked = `{${format.color}: ${marked}}`;
  if (format.size) marked = `{size ${format.size}: ${marked}}`;
  return before + marked + after;
}

function listMarker(li) {
  const list = li.parentElement;
  if (list?.classList.contains('checklist')) {
    return li.getAttribute('data-checked') === 'true' ? '[x] ' : '[ ] ';
  }
  if (list?.localName === 'ol') {
    const number = [...list.children].filter((each) => each.localName === 'li').indexOf(li) + 1;
    return `${number}. `;
  }
  return '- ';
}

function cellText(cell, format) {
  const out = new Lines();
  readChildren(cell, out, 0, format);
  out.end();
  return out.lines.join(' / ');
}
