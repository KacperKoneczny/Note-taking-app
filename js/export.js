import { FILE_FORMAT, FILE_VERSION, MAX_IMPORT_BYTES, ImportError, pageFromFile } from './import.js';

// The PDF is laid out for A4 paper, which is a little narrower than US Letter,
// so it fits on either. PRINT_MARGIN_MM must match @page in css/print.css.
const PAPER_WIDTH_MM = 210;
const PRINT_MARGIN_MM = 12;
const PX_PER_MM = 96 / 25.4;
const PRINT_WIDTH = (PAPER_WIDTH_MM - 2 * PRINT_MARGIN_MM) * PX_PER_MM;

export function setupExport({
  pdfButton, jsonButton, importButton, fileInput, drawingLayer,
  getOpenPage, getContentArea, addImportedPage,
}) {
  let titleBeforePrint = null;

  pdfButton.addEventListener('click', () => {
    stopTyping();
    if (!getContentArea()) {
      alert('This page is empty, so there is nothing to export yet.');
      return;
    }
    window.print();
  });

  // Also runs when you print with Cmd+P, so that gives the same result
  window.addEventListener('beforeprint', () => {
    stopTyping();
    buildPrintView();
    if (titleBeforePrint === null) titleBeforePrint = document.title;
    document.title = getOpenPage().name; // "Save as PDF" suggests this as the file name
  });

  window.addEventListener('afterprint', () => {
    document.getElementById('print-view')?.remove();
    if (titleBeforePrint !== null) document.title = titleBeforePrint;
    titleBeforePrint = null;
  });

  // A copy of the notes, lined up at the top left and scaled to fit the paper's
  // width. Only shown when printing (see css/print.css).
  function buildPrintView() {
    document.getElementById('print-view')?.remove();
    const area = getContentArea();
    if (!area) return;
    const width = area.right - area.left;
    const height = area.bottom - area.top;

    const view = document.createElement('div');
    view.id = 'print-view';
    view.style.width = `${width}px`;
    view.style.height = `${height}px`;
    // zoom, unlike a transform, changes the layout size, which lets the browser
    // split a tall page across sheets without cutting lines of text in half
    view.style.zoom = String(Math.min(1, PRINT_WIDTH / width));

    for (const box of getOpenPage().textBoxes) {
      const note = document.createElement('div');
      note.className = 'note';
      note.style.left = `${box.x - area.left}px`;
      note.style.top = `${box.y - area.top}px`;
      note.style.width = `${box.width}px`;
      const content = document.createElement('div');
      content.className = 'note-content';
      content.innerHTML = box.html;
      note.append(content);
      view.append(note);
    }

    const drawing = drawingLayer.cloneNode(true);
    drawing.removeAttribute('id');
    drawing.setAttribute('class', 'print-drawing');
    drawing.setAttribute('width', width);
    drawing.setAttribute('height', height);
    drawing.setAttribute('viewBox', `${area.left} ${area.top} ${width} ${height}`);
    // The line styles in css/drawing.css are for #drawing-layer, so they don't reach this copy
    drawing.setAttribute('fill', 'none');
    drawing.setAttribute('stroke-linecap', 'round');
    drawing.setAttribute('stroke-linejoin', 'round');
    view.append(drawing);

    document.body.append(view);
  }

  jsonButton.addEventListener('click', () => {
    stopTyping();
    const { name, view, textBoxes, strokes } = getOpenPage();
    const file = {
      format: FILE_FORMAT,
      version: FILE_VERSION,
      exported: new Date().toISOString(),
      page: { name, view, textBoxes, strokes },
    };
    download(`${fileName(name)}.json`, JSON.stringify(file), 'application/json');
  });

  importButton.addEventListener('click', () => {
    stopTyping();
    fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = ''; // so picking the same file again still counts as a change
    if (!file) return;
    try {
      if (file.size > MAX_IMPORT_BYTES) {
        throw new ImportError(`It's bigger than ${MAX_IMPORT_BYTES / 1_000_000} MB, more than browser storage can hold.`);
      }
      const { page, skipped } = pageFromFile(await file.text());
      if (!addImportedPage(page)) {
        alert(`"${file.name}" couldn't be imported: there isn't enough browser storage left. Delete some pages and try again.`);
        return;
      }
      if (skipped) {
        alert(`"${page.name}" was imported, but ${skipped} damaged ${skipped === 1 ? 'item was' : 'items were'} left out.`);
      }
    } catch (err) {
      if (!(err instanceof ImportError)) console.error('Import failed', err);
      const reason = err instanceof ImportError ? err.message : 'Something went wrong while reading it.';
      alert(`"${file.name}" couldn't be imported. ${reason}`);
    }
  });
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link); // older Firefox versions only download from a link that's on the page
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // the download can start a moment after the click
}

// Characters that aren't allowed in file names on Windows or macOS
function fileName(pageName) {
  return pageName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim() || 'page';
}

// Finishes a rename, or lets an empty text box delete itself, before exporting
function stopTyping() {
  document.activeElement?.blur();
}
