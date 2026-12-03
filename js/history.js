const MAX_STEPS = 100;

// Each step is { undo, redo }: two functions that take a change back and make it again.
// Only used while you're not typing. Inside a text box or field, the browser's own undo works.
export function setupHistory({ isTyping, beforeUndo, onChange }) {
  let undoSteps = [];
  let redoSteps = [];

  function record(step) {
    undoSteps.push(step);
    if (undoSteps.length > MAX_STEPS) undoSteps.shift();
    redoSteps = [];
  }

  function undo() {
    beforeUndo();
    const step = undoSteps.pop();
    if (!step) return;
    step.undo();
    redoSteps.push(step);
    onChange();
  }

  function redo() {
    beforeUndo();
    const step = redoSteps.pop();
    if (!step) return;
    step.redo();
    undoSteps.push(step);
    onChange();
  }

  // For the chat's Undo button: only while nothing else has happened since, so it can't undo
  // something else by mistake
  function undoIfLast(step) {
    if (undoSteps.at(-1) !== step) return false;
    undo();
    return true;
  }

  function clear() {
    undoSteps = [];
    redoSteps = [];
  }

  document.addEventListener('keydown', (event) => {
    if (isTyping() || event.altKey || !(event.metaKey || event.ctrlKey)) return;
    const key = event.key?.toLowerCase();
    const wantsUndo = key === 'z' && !event.shiftKey;
    // Ctrl+Y only: Cmd+Y opens the browser's history on a Mac
    const wantsRedo = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.metaKey);
    if (!wantsUndo && !wantsRedo) return;

    // Stop the browser's own undo. Without this, it would change the text
    // in a box you clicked out of earlier.
    event.preventDefault();
    if (wantsUndo) undo();
    else redo();
  });

  return { record, undo, redo, undoIfLast, clear };
}
