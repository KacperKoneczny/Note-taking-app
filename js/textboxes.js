import { makeId } from './storage.js';

export const DEFAULT_WIDTH = 260;
export const MIN_WIDTH = 60;
const DRAG_TOLERANCE = 3; // pixels the mouse can move before a click becomes a drag

// A new box is shifted by this much so the text cursor lands where you clicked
const CLICK_OFFSET_X = 4;
const CLICK_OFFSET_Y = 14;

export function setupTextBoxes({ world, page: firstPage, getZoom, isTyping, onChange, recordUndo }) {
  const elements = new Map();
  // What each box held when you started typing in it. Leaving the box turns this
  // into one undo step. Kept if you switch apps, because the box is refocused when you come back.
  const edits = new Map();
  let page = null;
  let selectedId = null;
  let drag = null;

  showPage(firstPage);

  function showPage(newPage) {
    for (const note of elements.values()) note.remove();
    elements.clear();
    edits.clear();
    selectedId = null;
    drag = null; // its handle was just removed, so no more mouse events reach it
    page = newPage;

    for (const box of page.textBoxes) addToScreen(box);
    // Clean up any empty boxes left over from last time
    for (const box of [...page.textBoxes]) {
      if (isEmpty(elements.get(box.id))) removeBox(box.id);
    }
  }

  function createAt(x, y) {
    const box = {
      id: makeId(),
      x: Math.round(x - CLICK_OFFSET_X),
      y: Math.round(y - CLICK_OFFSET_Y),
      width: DEFAULT_WIDTH,
      html: '',
    };
    page.textBoxes.push(box);
    edits.set(box.id, { html: '', isNew: true });
    const note = addToScreen(box);
    note.querySelector('.note-content').focus();
    // No save or undo step yet. Those happen once you type something and click away.
  }

  function addToScreen(box, before = null) {
    const note = document.createElement('div');
    note.className = 'note';
    note.dataset.id = box.id;

    const handle = document.createElement('div');
    handle.className = 'note-handle';
    handle.title = 'Drag to move. Click to select, then press Delete to remove.';

    const content = document.createElement('div');
    content.className = 'note-content';
    content.contentEditable = 'true';
    content.innerHTML = box.html;

    const resizer = document.createElement('div');
    resizer.className = 'note-resize';
    resizer.title = 'Drag to change the width';

    note.append(handle, content, resizer);
    world.insertBefore(note, before);
    elements.set(box.id, note);
    placeOnScreen(note, box);

    content.addEventListener('input', () => {
      box.html = content.innerHTML;
      onChange();
    });

    content.addEventListener('focus', () => {
      select(null);
      if (!edits.has(box.id)) edits.set(box.id, { html: box.html, isNew: false });
    });

    content.addEventListener('blur', () => {
      // If you switched to another app, keep the box for when you come back
      if (!document.hasFocus()) return;
      const edit = edits.get(box.id);
      edits.delete(box.id);
      if (isEmpty(note)) {
        const index = removeBox(box.id);
        onChange();
        // Undo brings the box back with the text it had before you cleared it
        if (edit && !edit.isNew) recordRemoval(box, index, edit.html);
      } else if (edit?.isNew) {
        const index = page.textBoxes.indexOf(box);
        recordUndo({
          undo: () => removeBox(box.id),
          redo: () => insertBox(box, index),
        });
      }
    });

    content.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') content.blur();
    });

    // Paste as plain text, so text copied from websites doesn't bring its own fonts and colors
    content.addEventListener('paste', (event) => {
      event.preventDefault();
      const text = event.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, text);
    });

    // Blocking mousedown keeps the text cursor where it is
    handle.addEventListener('mousedown', (event) => event.preventDefault());
    resizer.addEventListener('mousedown', (event) => event.preventDefault());
    handle.addEventListener('pointerdown', (event) => startDrag(event, box, note, 'move'));
    resizer.addEventListener('pointerdown', (event) => startDrag(event, box, note, 'resize'));

    return note;
  }

  function removeBox(id) {
    const index = page.textBoxes.findIndex((box) => box.id === id);
    if (index !== -1) page.textBoxes.splice(index, 1);
    elements.get(id)?.remove();
    elements.delete(id);
    if (selectedId === id) selectedId = null;
    return index;
  }

  // Back at its old place in the list and on screen, so overlapping boxes stack as before
  function insertBox(box, index) {
    const at = Math.min(Math.max(index, 0), page.textBoxes.length);
    page.textBoxes.splice(at, 0, box);
    const next = page.textBoxes[at + 1];
    addToScreen(box, next ? elements.get(next.id) : null);
  }

  function recordRemoval(box, index, html) {
    recordUndo({
      undo: () => {
        box.html = html;
        insertBox(box, index);
      },
      redo: () => removeBox(box.id),
    });
  }

  // For changes made by the AI (js/ai-actions.js), which records its own undo step
  function addBox(box) {
    page.textBoxes.push(box);
    addToScreen(box);
  }

  function updateBox(box, changes) {
    Object.assign(box, changes);
    const note = elements.get(box.id);
    if (!note) return;
    if ('html' in changes) note.querySelector('.note-content').innerHTML = box.html;
    placeOnScreen(note, box);
  }

  function moveTo(box, place) {
    Object.assign(box, place);
    const note = elements.get(box.id);
    if (note) placeOnScreen(note, box);
  }

  function startDrag(event, box, note, mode) {
    if (event.button !== 0) return;
    event.stopPropagation();
    finishDrag();

    const grip = event.currentTarget;
    grip.setPointerCapture(event.pointerId);

    const startX = event.clientX;
    const startY = event.clientY;
    const start = { x: box.x, y: box.y, width: box.width };
    let moved = false;

    function onMove(moveEvent) {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < DRAG_TOLERANCE) return;
      moved = true;

      // Mouse movement is in screen pixels, so divide by zoom to get canvas pixels
      const zoom = getZoom();
      if (mode === 'move') {
        box.x = Math.round(start.x + dx / zoom);
        box.y = Math.round(start.y + dy / zoom);
      } else {
        box.width = Math.max(MIN_WIDTH, Math.round(start.width + dx / zoom));
      }
      placeOnScreen(note, box);
    }

    function finish(released) {
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', onEnd);
      grip.removeEventListener('pointercancel', onEnd);
      drag = null;
      if (moved) {
        onChange();
        const end = { x: box.x, y: box.y, width: box.width };
        recordUndo({
          undo: () => moveTo(box, start),
          redo: () => moveTo(box, end),
        });
      } else if (released && mode === 'move') {
        select(box.id); // a click on the handle selects the box
      }
    }

    function onEnd() {
      finish(true);
    }

    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', onEnd);
    grip.addEventListener('pointercancel', onEnd);
    drag = { finish };
  }

  // Undo during a drag ends the drag first, so undo takes back that move
  function finishDrag() {
    drag?.finish(false);
  }

  function select(id) {
    elements.get(selectedId)?.classList.remove('selected');
    selectedId = null;
    if (!id) return;

    // Stop typing first. This deletes the box you were typing in if it's empty.
    if (document.activeElement?.isContentEditable) document.activeElement.blur();

    const note = elements.get(id);
    if (!note) return;
    note.classList.add('selected');
    selectedId = id;
  }

  document.addEventListener('keydown', (event) => {
    if (!selectedId || isTyping()) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      const box = page.textBoxes.find((each) => each.id === selectedId);
      const index = removeBox(selectedId);
      onChange();
      if (box) recordRemoval(box, index, box.html);
    } else if (event.key === 'Escape') {
      select(null);
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.note')) select(null);
  });

  // In canvas pixels. Uses the boxes on screen, because a box's height depends on its text.
  function areas() {
    return [...elements.values()].map((note) => ({
      id: note.dataset.id,
      left: note.offsetLeft,
      top: note.offsetTop,
      right: note.offsetLeft + note.offsetWidth,
      bottom: note.offsetTop + note.offsetHeight,
    }));
  }

  return {
    createAt, showPage, finishDrag, areas,
    addBox, updateBox, removeBox, restoreBox: insertBox,
  };
}

function placeOnScreen(note, box) {
  note.style.left = `${box.x}px`;
  note.style.top = `${box.y}px`;
  note.style.width = `${box.width}px`;
}

function isEmpty(note) {
  const content = note.querySelector('.note-content');
  return content.textContent.trim() === '' && !content.querySelector('table, .checklist');
}
