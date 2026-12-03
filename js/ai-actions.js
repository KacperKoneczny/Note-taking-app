import { createEmptyPage, makeId } from './storage.js';
import { cleanHtml } from './import.js';
import { COLOR_NAMES } from './colors.js';
import { MAX_NAME_LENGTH } from './pages.js';
import { DEFAULT_WIDTH, MIN_WIDTH } from './textboxes.js';
import { MIN_TEXT_SIZE, MAX_TEXT_SIZE } from './textsize.js';

const MAX_WIDTH = 2000; // canvas px, same as MAX_WIDTH in ai.py
const BOX_GAP = 40; // canvas px between the notes and a box put below everything
const EMPTY_PAGE_MARGIN = 60; // canvas px from the top left of the screen, on an empty page
const NEW_PAGE_BOX = { x: 60, y: 60, width: 500 }; // canvas px
const NEW_PAGE_NAME = 'AI page';
const LIST_INDENT = 2; // spaces per nesting level, same as LIST_INDENT in js/ai-context.js

const LIST_ITEM = /^( *)((?:[-*] )?\[[ xX]\] |[-*] |\d+[.)] )(.*)$/; // '- [ ] ' too
const HEADING = /^(#{1,6}) +(.*)$/;
const TABLE_DIVIDER = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/; // Markdown's |---|---|
const PAIRED_MARKS = [['**', 'b'], ['__', 'u'], ['~~', 'strike']];
const HIGHLIGHT_MARK = /^==([a-z]+) highlight: /;
const BRACE_MARK = /^\{(?:size (\d+(?:\.\d+)?)|([a-z]+)): /;

// Carries out the changes the AI sends back (checked by ai.py first, and again here).
// All the box changes from one reply are one undo step.
export function setupAiActions({
  textBoxes, pages, getOpenPage, getContentArea, getVisibleArea, recordUndo, undoIfLast, onChange,
}) {
  // labels: the ids of [box 1], [box 2]… when the question was sent. pageId: the page that was
  // open then. Returns { done, skipped, newPages, undo }. undo() takes back this reply's box
  // changes if nothing else happened since, and returns whether it did.
  function apply(actions, labels, pageId) {
    // A box being typed in or dragged would fight with the changes
    if (document.activeElement?.isContentEditable) document.activeElement.blur();
    textBoxes.finishDrag();

    const page = getOpenPage();
    const samePage = page.id === pageId;
    const steps = [];
    const done = { added: 0, changed: 0, deleted: 0 };
    const newPages = [];
    let skipped = 0;
    let otherPage = 0;

    const boxFor = (label) => {
      const id = Number.isInteger(label) ? labels[label - 1] : null;
      return id ? page.textBoxes.find((box) => box.id === id) : null;
    };

    for (const action of Array.isArray(actions) ? actions : []) {
      const type = action?.type;
      if (type === 'new_page') {
        const made = addPage(action);
        if (made) newPages.push(made);
        else skipped++;
        continue;
      }
      if (!samePage && ['add_box', 'edit_box', 'delete_box'].includes(type)) {
        otherPage++;
        continue;
      }
      let step = null;
      if (type === 'add_box') step = addBox(page, action);
      else if (type === 'edit_box') step = editBox(boxFor(action.box), action);
      else if (type === 'delete_box') step = deleteBox(boxFor(action.box));
      if (!step) {
        skipped++;
        continue;
      }
      steps.push(step);
      done[step.kind]++;
    }

    let undo = () => false;
    if (steps.length) {
      const step = {
        undo: () => [...steps].reverse().forEach((each) => each.undo()),
        redo: () => steps.forEach((each) => each.redo()),
      };
      recordUndo(step);
      undo = () => undoIfLast(step);
      onChange();
    }
    return { done, skipped, otherPage, newPages, undo };
  }

  function addBox(page, action) {
    const html = textAsHtml(action.text);
    if (!html) return null;
    const below = placeBelowEverything(); // before the new box is there, so it isn't counted
    const box = { id: makeId(), ...below, width: widthOf(action.width) ?? DEFAULT_WIDTH, html };
    const wanted = isNumber(action.x) && isNumber(action.y);
    if (wanted) Object.assign(box, { x: Math.round(action.x), y: Math.round(action.y) });
    textBoxes.addBox(box);
    // The AI picks a place from the numbers in the notes, which it can get wrong
    if (wanted && overlapsAnotherBox(box.id)) textBoxes.updateBox(box, below);
    const index = page.textBoxes.indexOf(box);
    return {
      kind: 'added',
      undo: () => textBoxes.removeBox(box.id),
      redo: () => textBoxes.restoreBox(box, index),
    };
  }

  function editBox(box, action) {
    if (!box) return null;
    const before = { html: box.html, x: box.x, y: box.y, width: box.width };
    const after = { ...before };
    if (typeof action.text === 'string') {
      after.html = textAsHtml(action.text);
      if (!after.html) return null;
    }
    if (isNumber(action.x)) after.x = Math.round(action.x);
    if (isNumber(action.y)) after.y = Math.round(action.y);
    after.width = widthOf(action.width) ?? after.width;
    textBoxes.updateBox(box, after);
    return {
      kind: 'changed',
      undo: () => textBoxes.updateBox(box, before),
      redo: () => textBoxes.updateBox(box, after),
    };
  }

  function deleteBox(box) {
    if (!box) return null;
    const index = textBoxes.removeBox(box.id);
    return {
      kind: 'deleted',
      undo: () => textBoxes.restoreBox(box, index),
      redo: () => textBoxes.removeBox(box.id),
    };
  }

  // Not part of the undo step: undo history is per page. The chat offers Open and Delete instead.
  function addPage(action) {
    const html = textAsHtml(action.text);
    if (!html) return null;
    const name = typeof action.name === 'string' ? action.name.trim().slice(0, MAX_NAME_LENGTH) : '';
    const page = createEmptyPage(name || NEW_PAGE_NAME);
    page.textBoxes.push({ id: makeId(), ...NEW_PAGE_BOX, html });
    if (!pages.addPageInBackground(page)) return null;
    return { id: page.id, name: page.name };
  }

  function placeBelowEverything() {
    const area = getContentArea();
    if (area) return { x: Math.round(area.left), y: Math.round(area.bottom + BOX_GAP) };
    const visible = getVisibleArea();
    return {
      x: Math.round(visible.left + EMPTY_PAGE_MARGIN),
      y: Math.round(visible.top + EMPTY_PAGE_MARGIN),
    };
  }

  function overlapsAnotherBox(id) {
    const areas = textBoxes.areas();
    const own = areas.find((area) => area.id === id);
    return !!own && areas.some((area) => area.id !== id
      && area.left < own.right && own.left < area.right
      && area.top < own.bottom && own.top < area.bottom);
  }

  return { apply };
}

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function widthOf(value) {
  return isNumber(value) ? Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, value))) : null;
}

// The AI writes text the way js/ai-context.js shows the notes to it: '# ' headings, '- ' / '1. '
// / '[ ] ' list items indented by LIST_INDENT, table rows with |, and the formatting marks.
// This turns that back into the HTML the toolbar makes, then through the same cleaner as
// imported files, so the AI can never put its own HTML on the page. '' if there's no text.
export function textAsHtml(text) {
  if (typeof text !== 'string') return '';
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/\s+$/, ''));
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines.at(-1)) lines.pop();

  const root = document.createElement('div');
  let lists = []; // the lists the last item is in, outermost first: { el, kind }
  let tableBody = null;

  for (const line of lines) {
    const item = LIST_ITEM.exec(line);
    const isRow = !item && isTableRow(line);
    if (!item) lists = [];
    if (!isRow) tableBody = null;

    if (item) {
      const [, indent, marker, rest] = item;
      const kind = marker.includes('[') ? 'check' : /^\d/.test(marker) ? 'ol' : 'ul';
      const level = Math.min(Math.floor(indent.length / LIST_INDENT), lists.length);
      lists.length = Math.min(lists.length, level + 1);
      if (lists[level]?.kind !== kind) {
        const el = document.createElement(kind === 'ol' ? 'ol' : 'ul');
        if (kind === 'check') el.className = 'checklist';
        // Nested lists sit next to the items, as the browser's indent command makes them
        (level ? lists[level - 1].el : root).append(el);
        lists[level] = { el, kind };
        lists.length = level + 1;
      }
      const li = document.createElement('li');
      if (kind === 'check' && /\[[xX]\]/.test(marker)) li.setAttribute('data-checked', 'true');
      li.innerHTML = inlineHtml(rest) || '<br>';
      lists[level].el.append(li);
    } else if (isRow) {
      if (TABLE_DIVIDER.test(line)) continue;
      if (!tableBody) {
        const table = document.createElement('table');
        tableBody = document.createElement('tbody');
        table.append(tableBody);
        root.append(table);
      }
      const row = document.createElement('tr');
      for (const cellText of line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|')) {
        const cell = document.createElement('td');
        cell.innerHTML = inlineHtml(cellText.trim()) || '<br>';
        row.append(cell);
      }
      tableBody.append(row);
    } else {
      const heading = HEADING.exec(line);
      const el = document.createElement(heading ? (heading[1].length === 1 ? 'h1' : 'h2') : 'div');
      el.innerHTML = inlineHtml(heading ? heading[2] : line) || '<br>';
      root.append(el);
    }
  }
  // Like an inserted table, so there's somewhere to keep typing after it
  if (root.lastElementChild?.localName === 'table') {
    const after = document.createElement('div');
    after.innerHTML = '<br>';
    root.append(after);
  }

  const hasContent = root.textContent.trim() || root.querySelector('table, .checklist');
  return hasContent ? cleanHtml(root.innerHTML) : '';
}

function isTableRow(line) {
  return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').includes('|');
}

function inlineHtml(text) {
  let html = '';
  let plain = '';
  let i = 0;
  while (i < text.length) {
    const mark = markAt(text, i);
    if (mark) {
      html += escapeHtml(plain) + mark.html;
      plain = '';
      i = mark.end;
    } else {
      plain += text[i++];
    }
  }
  return html + escapeHtml(plain);
}

// The formatted run that starts at text[i], as { html, end }, or null if none starts there
function markAt(text, i) {
  if (text.startsWith('***', i)) {
    const end = text.indexOf('***', i + 3);
    if (end > i + 3) return wrapped('<i><b>', '</b></i>', text.slice(i + 3, end), end + 3);
  }
  for (const [mark, tag] of PAIRED_MARKS) {
    if (!text.startsWith(mark, i)) continue;
    const end = text.indexOf(mark, i + mark.length);
    if (end > i + mark.length) {
      return wrapped(`<${tag}>`, `</${tag}>`, text.slice(i + mark.length, end), end + mark.length);
    }
  }
  if (text[i] === '*' && /[^\s*]/.test(text[i + 1] ?? '')) {
    const end = italicEnd(text, i + 1);
    if (end !== -1) return wrapped('<i>', '</i>', text.slice(i + 1, end), end + 1);
  }
  const highlight = text.startsWith('==', i) && HIGHLIGHT_MARK.exec(text.slice(i));
  if (highlight && COLOR_NAMES.includes(highlight[1])) {
    const start = i + highlight[0].length;
    const end = text.indexOf('==', start);
    if (end > start) {
      const open = `<span style="background-color: var(--highlight-${highlight[1]})">`;
      return wrapped(open, '</span>', text.slice(start, end), end + 2);
    }
  }
  const brace = text[i] === '{' && BRACE_MARK.exec(text.slice(i));
  if (brace) {
    const start = i + brace[0].length;
    const end = closingBrace(text, start);
    const size = Number(brace[1]);
    let style = null;
    if (brace[1] && size >= MIN_TEXT_SIZE && size <= MAX_TEXT_SIZE) style = `font-size: ${size}px`;
    if (COLOR_NAMES.includes(brace[2])) style = `color: var(--text-${brace[2]})`;
    if (end > start && style) return wrapped(`<span style="${style}">`, '</span>', text.slice(start, end), end + 1);
  }
  return null;
}

function wrapped(open, close, inner, end) {
  return { html: open + inlineHtml(inner) + close, end };
}

// The * that ends an italic run started just before `from`. Skips ** so bold can sit inside.
function italicEnd(text, from) {
  for (let j = from; j < text.length; j++) {
    if (text[j] !== '*') continue;
    if (text[j + 1] === '*') {
      j++;
      continue;
    }
    if (!/\s/.test(text[j - 1])) return j;
  }
  return -1;
}

function closingBrace(text, start) {
  let depth = 1;
  for (let j = start; j < text.length; j++) {
    if (text[j] === '{') depth++;
    else if (text[j] === '}' && --depth === 0) return j;
  }
  return -1;
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
