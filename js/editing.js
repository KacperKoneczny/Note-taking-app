export function getActiveContent() {
  const el = document.activeElement;
  return el?.classList?.contains('note-content') ? el : null;
}

export function runCommand(name, value = null) {
  if (!getActiveContent()) return false;
  return document.execCommand(name, false, value);
}

export function elementAtCursor() {
  const selection = window.getSelection();
  if (!selection.rangeCount) return null;
  const range = selection.getRangeAt(0);

  // The browser sometimes reports the cursor as "inside the box, before child N"
  // instead of inside that child, so step into the child at the cursor.
  let node = range.startContainer;
  if (node.nodeType === Node.ELEMENT_NODE && node.childNodes.length) {
    node = node.childNodes[Math.min(range.startOffset, node.childNodes.length - 1)];
  }
  return node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
}

export function closestAtCursor(selector) {
  const content = getActiveContent();
  const match = content && elementAtCursor()?.closest(selector);
  return match && content.contains(match) ? match : null;
}

// The browser's own commands fire "input" by themselves. Call this after
// changing the HTML yourself, so the text box saves it.
export function notifyChanged(content) {
  content?.dispatchEvent(new Event('input', { bubbles: true }));
}

export function placeCursor(el, atEnd = false) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(!atEnd);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}
