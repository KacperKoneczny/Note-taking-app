/*
 * history.js
 * Undo and redo for changes on the canvas.
 *
 *   Cmd+Z (Ctrl+Z on Windows)                       undo
 *   Cmd+Shift+Z (Ctrl+Shift+Z or Ctrl+Y on Windows) redo
 *
 * These only work while you're not typing. Inside a text box (or the page
 * name or text size fields), the browser's own undo works as usual, so
 * Cmd+Z undoes your typing there.
 *
 * Right now, drawing and erasing lines can be undone (see drawing.js).
 * A file that makes a change calls record({ undo, redo }) with two functions:
 * one that takes the change back, and one that makes it again.
 *
 * The history isn't saved, and it's cleared when you open another page
 * (app.js calls clear), so undo never changes a page you can't see.
 */

const MAX_STEPS = 100; // how many changes you can undo, counting back from the latest

/**
 *   isTyping     true while typing, so the browser's own undo is left alone
 *   beforeUndo   called before each undo or redo, so a line still being drawn is finished first
 *   onChange     called after each undo or redo, so the page gets saved
 */
export function setupHistory({ isTyping, beforeUndo, onChange }) {
  let undoSteps = []; // oldest first
  let redoSteps = []; // steps you undid, most recent last

  /** Adds a change that can be undone. Making a new change means the undone ones can't be redone. */
  function record(step) {
    undoSteps.push(step);
    if (undoSteps.length > MAX_STEPS) undoSteps.shift();
    redoSteps = [];
  }

  /** Takes back the latest change. */
  function undo() {
    beforeUndo();
    const step = undoSteps.pop();
    if (!step) return;
    step.undo();
    redoSteps.push(step);
    onChange();
  }

  /** Makes the latest undone change again. */
  function redo() {
    beforeUndo();
    const step = redoSteps.pop();
    if (!step) return;
    step.redo();
    undoSteps.push(step);
    onChange();
  }

  /** Forgets everything. Called when you open another page. */
  function clear() {
    undoSteps = [];
    redoSteps = [];
  }

  // Cmd works on a Mac and Ctrl elsewhere (like the other shortcuts in toolbar.js)
  document.addEventListener('keydown', (event) => {
    if (isTyping() || event.altKey || !(event.metaKey || event.ctrlKey)) return;
    const key = event.key?.toLowerCase();
    const wantsUndo = key === 'z' && !event.shiftKey;
    const wantsRedo = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.metaKey);
    if (!wantsUndo && !wantsRedo) return;

    // Stop the browser's own undo. Without this, it would change the text
    // in a box you clicked out of earlier.
    event.preventDefault();
    if (wantsUndo) undo();
    else redo();
  });

  return { record, undo, redo, clear };
}
