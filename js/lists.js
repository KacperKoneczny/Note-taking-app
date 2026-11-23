import { runCommand, closestAtCursor, getActiveContent, notifyChanged } from './editing.js';

// Clicking within this many "em" of an item's left edge counts as clicking its checkbox
const CHECKBOX_CLICK_WIDTH = 1.6;

export function toggleBulletList() {
  const checklist = closestAtCursor('.checklist');
  if (checklist) {
    checklist.classList.remove('checklist');
    if (!checklist.classList.length) checklist.removeAttribute('class');
    checklist.querySelectorAll('[data-checked]').forEach((li) => li.removeAttribute('data-checked'));
    notifyChanged(getActiveContent());
    return;
  }
  runCommand('insertUnorderedList');
}

export function toggleNumberedList() {
  runCommand('insertOrderedList');
}

// A checklist is a bullet list with class="checklist". A ticked item has data-checked="true".
export function toggleChecklist() {
  const content = getActiveContent();
  if (!content) return;

  if (closestAtCursor('.checklist')) {
    runCommand('insertUnorderedList');
    return;
  }
  if (!closestAtCursor('ul')) runCommand('insertUnorderedList');
  const list = closestAtCursor('ul');
  if (list) {
    list.classList.add('checklist');
    notifyChanged(content);
  }
}

export function setupLists({ world }) {
  world.addEventListener('mousedown', (event) => {
    const item = event.target.closest?.('.checklist li');
    const content = item?.closest('.note-content');
    if (!content || !isOnCheckbox(event, item)) return;

    event.preventDefault(); // don't move the text cursor
    if (item.dataset.checked === 'true') item.removeAttribute('data-checked');
    else item.dataset.checked = 'true';
    notifyChanged(content);
  });

  // Pressing Enter after a ticked item copies the tick to the new, empty item. Remove it.
  // Capture phase: runs before textboxes.js saves the HTML.
  world.addEventListener('input', (event) => {
    if (event.inputType !== 'insertParagraph') return;
    const item = closestAtCursor('.checklist li');
    if (item && item.textContent === '') item.removeAttribute('data-checked');
  }, true);

  // tables.js handles Tab inside tables
  world.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || closestAtCursor('td, th') || !closestAtCursor('li')) return;
    event.preventDefault();
    runCommand(event.shiftKey ? 'outdent' : 'indent');
  });
}

function isOnCheckbox(event, item) {
  const rect = item.getBoundingClientRect();
  const scale = rect.width / item.offsetWidth || 1; // the canvas zoom level
  const fontSize = parseFloat(getComputedStyle(item).fontSize);
  return event.clientX - rect.left < CHECKBOX_CLICK_WIDTH * fontSize * scale;
}
