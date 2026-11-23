import { loadStartupPage, savePage, rememberOpenPage } from './storage.js';
import { setupPages } from './pages.js';
import { setupCanvas } from './canvas.js';
import { setupTextBoxes } from './textboxes.js';
import { setupDrawing } from './drawing.js';
import { setupHistory } from './history.js';
import { setupToolbar } from './toolbar.js';
import { setupColors } from './colors.js';
import { setupLists } from './lists.js';
import { setupTables } from './tables.js';
import { setupTheme } from './theme.js';

const SAVE_DELAY_MS = 500;
const SAVE_ERROR = 'Not saved: browser storage is full or blocked';

const viewport = document.getElementById('viewport');
const world = document.getElementById('world');
const toolbar = document.getElementById('toolbar');
const zoomLabel = document.getElementById('zoom-reset');
const saveStatus = document.getElementById('save-status');

let page = loadStartupPage();
rememberOpenPage(page.id);

let saveTimer = null;

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DELAY_MS);
  showStatus('Saving…');
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    savePage(page);
    showStatus('Saved');
    return true;
  } catch (err) {
    console.error('Save failed', err);
    showStatus(SAVE_ERROR, true);
    return false;
  }
}

function showStatus(text, isError = false) {
  saveStatus.textContent = text;
  saveStatus.classList.toggle('error', isError);
}

// Save straight away when the tab is closed, hidden or reloaded.
// Live Preview reloads the page every time you edit the code.
window.addEventListener('pagehide', () => {
  if (saveTimer) saveNow();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && saveTimer) saveNow();
});

function isTyping() {
  const el = document.activeElement;
  return !!el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}

function updateZoomLabel() {
  zoomLabel.textContent = `${Math.round(page.view.zoom * 100)}%`;
}

setupColors({ world });
setupLists({ world });
setupTables({ world });

const textBoxes = setupTextBoxes({
  world,
  page,
  getZoom: () => page.view.zoom,
  isTyping,
  onChange: scheduleSave,
});

const canvas = setupCanvas({
  viewport,
  world,
  view: page.view, // canvas.js changes this object in place, which is how the view gets saved
  isTyping,
  isDrawMode: () => drawing.isActive(),
  onViewChange: () => {
    updateZoomLabel();
    scheduleSave();
  },
  onEmptyClick: (x, y) => textBoxes.createAt(x, y),
});

const undoHistory = setupHistory({
  isTyping,
  beforeUndo: () => drawing.finishGesture(), // finish a line you're still drawing, so undo takes back that line
  onChange: scheduleSave,
});

const drawing = setupDrawing({
  viewport,
  layer: document.getElementById('drawing-layer'),
  toggleButton: document.getElementById('draw-toggle'),
  tools: document.getElementById('draw-tools'),
  page,
  screenToWorld: canvas.screenToWorld,
  getZoom: () => page.view.zoom,
  isTyping,
  onChange: scheduleSave,
  recordUndo: undoHistory.record,
});

updateZoomLabel();

// pages.js has already saved (or deleted) the old page, so a save still
// waiting belongs to the old page and is dropped.
function showPage(newPage) {
  clearTimeout(saveTimer);
  saveTimer = null;
  showStatus('');
  page = newPage;
  rememberOpenPage(page.id);
  textBoxes.showPage(page);
  drawing.showPage(page);
  undoHistory.clear(); // undo steps belong to the old page
  canvas.setView(page.view);
  updateZoomLabel();
}

setupPages({
  toggleButton: document.getElementById('sidebar-toggle'),
  pageList: document.getElementById('page-list'),
  newPageButton: document.getElementById('new-page'),
  nameLabel: document.getElementById('page-name'),
  getOpenPage: () => page,
  saveOpenPage: saveNow,
  showPage,
  onSaveError: () => showStatus(SAVE_ERROR, true),
});

setupToolbar({ toolbar });
setupTheme({ button: document.getElementById('theme-toggle') });

document.getElementById('zoom-in').addEventListener('click', () => canvas.zoomIn());
document.getElementById('zoom-out').addEventListener('click', () => canvas.zoomOut());
zoomLabel.addEventListener('click', () => canvas.resetZoom());
