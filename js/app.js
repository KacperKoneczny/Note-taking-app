import { loadStartupPage, savePage, rememberOpenPage, storageUsed } from './storage.js';
import { setupPages } from './pages.js';
import { setupCanvas, areaAround } from './canvas.js';
import { setupTextBoxes } from './textboxes.js';
import { setupDrawing } from './drawing.js';
import { setupHistory } from './history.js';
import { setupToolbar } from './toolbar.js';
import { setupColors } from './colors.js';
import { setupLists } from './lists.js';
import { setupTables } from './tables.js';
import { setupTheme } from './theme.js';
import { setupExport } from './export.js';
import { setupChat } from './ai-chat.js';
import { setupAiActions } from './ai-actions.js';

const SAVE_DELAY_MS = 500;
const SAVE_ERROR = 'Not saved: browser storage is full or blocked';
const STORAGE_WARNING_AT = 0.8; // warn once browser storage is this full (0 to 1)

const viewport = document.getElementById('viewport');
const world = document.getElementById('world');
const toolbar = document.getElementById('toolbar');
const zoomLabel = document.getElementById('zoom-reset');
const saveStatus = document.getElementById('save-status');
const storageWarning = document.getElementById('storage-warning');

let page = loadStartupPage();
rememberOpenPage(page.id);

let saveTimer = null;
let storagePercent = 0;
let chat = null; // set up last, after the first page is shown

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
    showSavedStatus('Saved');
    return true;
  } catch (err) {
    console.error('Save failed', err);
    showStatus(SAVE_ERROR, 'error');
    return false;
  }
}

// kind is '', 'error' or 'warning'
function showStatus(text, kind = '') {
  saveStatus.textContent = text;
  saveStatus.classList.toggle('error', kind === 'error');
  saveStatus.classList.toggle('warning', kind === 'warning');
  const fullText = { error: text, warning: storageWarning.textContent }[kind];
  saveStatus.title = fullText ?? '';
}

// While storage is nearly full, the warning takes the place of "Saved"
function showSavedStatus(text) {
  const nearlyFull = checkStorage();
  if (nearlyFull) showStatus(`⚠ Storage ${storagePercent}%`, 'warning');
  else showStatus(text);
}

function checkStorage() {
  const used = storageUsed();
  storagePercent = Math.min(100, Math.round(used * 100));
  const nearlyFull = used >= STORAGE_WARNING_AT;
  storageWarning.hidden = !nearlyFull;
  storageWarning.textContent =
    `Browser storage is ${storagePercent}% full. Export the pages you want to keep, then delete pages you don't need.`;
  return nearlyFull;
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

const undoHistory = setupHistory({
  isTyping,
  // Finish a line or box drag that's still going, so undo takes back that one
  beforeUndo: () => {
    drawing.finishGesture();
    textBoxes.finishDrag();
  },
  onChange: scheduleSave,
});

const textBoxes = setupTextBoxes({
  world,
  page,
  getZoom: () => page.view.zoom,
  isTyping,
  onChange: scheduleSave,
  recordUndo: undoHistory.record,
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
  showSavedStatus('');
  page = newPage;
  rememberOpenPage(page.id);
  textBoxes.showPage(page);
  drawing.showPage(page);
  undoHistory.clear(); // undo steps belong to the old page
  canvas.setView(page.view);
  updateZoomLabel();
  chat?.pageOpened();
}

function getContentArea() {
  return areaAround([...textBoxes.areas(), ...drawing.areas()]);
}

const pages = setupPages({
  toggleButton: document.getElementById('sidebar-toggle'),
  pageList: document.getElementById('page-list'),
  newPageButton: document.getElementById('new-page'),
  getOpenPage: () => page,
  saveOpenPage: saveNow,
  showPage,
  onSaveError: () => showStatus(SAVE_ERROR, 'error'),
  // For example after deleting a page: update the warning, but don't hide an error
  onStorageChange: () => {
    checkStorage();
    if (saveStatus.classList.contains('warning')) showSavedStatus('Saved');
  },
});

setupExport({
  pdfButton: document.getElementById('export-pdf'),
  jsonButton: document.getElementById('export-json'),
  importButton: document.getElementById('import-json'),
  fileInput: document.getElementById('import-file'),
  drawingLayer: document.getElementById('drawing-layer'),
  getOpenPage: () => page,
  getContentArea,
  addImportedPage: pages.addImportedPage,
});

showSavedStatus('');

setupToolbar({ toolbar });
setupTheme({ button: document.getElementById('theme-toggle') });
const aiActions = setupAiActions({
  textBoxes,
  pages,
  getOpenPage: () => page,
  getContentArea,
  getVisibleArea: canvas.visibleArea,
  recordUndo: undoHistory.record,
  undoIfLast: undoHistory.undoIfLast,
  onChange: scheduleSave,
});
chat = setupChat({
  getOpenPage: () => page,
  getPlaces: () => new Map(textBoxes.areas().map((area) => [area.id, area])),
  getVisibleArea: canvas.visibleArea,
  actions: aiActions,
  pages,
});

document.getElementById('zoom-in').addEventListener('click', () => canvas.zoomIn());
document.getElementById('zoom-out').addEventListener('click', () => canvas.zoomOut());
zoomLabel.addEventListener('click', () => canvas.resetZoom());
document.getElementById('zoom-fit').addEventListener('click', () => canvas.showArea(getContentArea()));
