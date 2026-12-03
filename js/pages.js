import {
  createEmptyPage, loadPage, savePage, deletePage as deletePageData,
  loadPageList, savePageList,
} from './storage.js';

export const MAX_NAME_LENGTH = 100;
const DRAG_TOLERANCE = 4; // pixels the mouse can move before a click becomes a drag

export function setupPages({
  toggleButton, pageList, newPageButton,
  getOpenPage, saveOpenPage, showPage, onSaveError, onStorageChange,
}) {
  const pages = loadPageList();
  let ignoreClick = false; // true for a moment after a drag, so letting go doesn't also open the page

  // The open page must always be in the list
  const firstPage = getOpenPage();
  if (!findEntry(firstPage.id)) {
    pages.push({ id: firstPage.id, name: firstPage.name });
    saveList();
  }

  render();
  setSidebarOpen(true);

  toggleButton.addEventListener('click', () => {
    setSidebarOpen(document.body.classList.contains('sidebar-closed'));
  });
  newPageButton.addEventListener('click', addPage);

  function setSidebarOpen(open) {
    document.body.classList.toggle('sidebar-closed', !open);
    toggleButton.title = open ? 'Hide pages' : 'Show pages';
    toggleButton.setAttribute('aria-expanded', String(open));
  }

  function render() {
    pageList.replaceChildren(...pages.map(buildItem));
    highlightOpenPage();
  }

  function buildItem(entry) {
    const item = document.createElement('li');
    item.className = 'page-item';
    item.dataset.id = entry.id;

    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'page-item-name';

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'page-item-delete';
    remove.textContent = '✕';
    remove.title = 'Delete page';

    item.append(name, remove);
    showName(item, entry.name);

    name.addEventListener('click', () => {
      if (ignoreClick) return;
      if (entry.id === getOpenPage().id) editName(name, entry.id);
      else openPage(entry.id);
    });
    name.addEventListener('dblclick', () => editName(name, entry.id));
    remove.addEventListener('click', () => removePage(entry.id));
    item.addEventListener('pointerdown', (event) => startReorder(event, item));
    return item;
  }

  function showName(item, name) {
    item.querySelector('.page-item-name').textContent = name;
  }

  function highlightOpenPage() {
    const openId = getOpenPage().id;
    for (const item of pageList.children) {
      const isOpen = item.dataset.id === openId;
      item.classList.toggle('current', isOpen);
      const name = findEntry(item.dataset.id)?.name ?? '';
      item.querySelector('.page-item-name').title =
        `${name}\n${isOpen ? 'Click to rename' : 'Click to open'}, drag to move`;
      if (isOpen) item.scrollIntoView({ block: 'nearest' });
    }
  }

  function openPage(id) {
    if (ignoreClick || id === getOpenPage().id) return;
    stopTyping();
    // If saving fails, stay on this page so the changes that weren't saved aren't lost
    if (!saveOpenPage()) return;

    const page = loadPage(id);
    if (!page) {
      alert('This page could not be opened. Its saved data is missing or damaged.');
      return;
    }
    showPage(page);
    highlightOpenPage();
  }

  function addPage() {
    stopTyping();
    if (!saveOpenPage()) return;
    showPage(makeNewPage());
    saveList();
    render();
  }

  // Unlike a new empty page, an imported page is only opened once it's saved,
  // so its notes can't quietly go missing when storage is full
  function addImportedPage(page) {
    stopTyping();
    if (!saveOpenPage()) return false;
    try {
      savePage(page);
    } catch (err) {
      console.error('The imported page could not be saved', err);
      return false;
    }
    pages.push({ id: page.id, name: page.name });
    showPage(page);
    saveList();
    render();
    return true;
  }

  // A page made by the AI goes at the bottom of the list without opening, so the open page
  // (and its undo history) stays as it is
  function addPageInBackground(page) {
    try {
      savePage(page);
    } catch (err) {
      console.error('The new page could not be saved', err);
      return false;
    }
    pages.push({ id: page.id, name: page.name });
    saveList();
    render();
    return true;
  }

  function makeNewPage() {
    const page = createEmptyPage();
    pages.push({ id: page.id, name: page.name });
    try {
      savePage(page);
    } catch (err) {
      console.error('The new page could not be saved', err);
      onSaveError();
    }
    return page;
  }

  function removePage(id) {
    const entry = findEntry(id);
    if (!entry || !confirm(`Delete "${entry.name}"? This can't be undone.`)) return;

    const index = pages.indexOf(entry);
    const wasOpen = id === getOpenPage().id;
    if (wasOpen) stopTyping();
    pages.splice(index, 1);
    deletePageData(id);

    if (wasOpen) {
      // showPage drops any save still waiting for the deleted page, so it doesn't come back
      const next = pages[index] ?? pages[index - 1];
      showPage((next && loadPage(next.id)) || makeNewPage());
    }
    saveList();
    render();
  }

  function editName(label, id) {
    const entry = findEntry(id);
    if (!entry || label.hidden) return; // label.hidden: already renaming, for example the second click of a double-click

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'rename-input';
    input.value = entry.name;
    input.maxLength = MAX_NAME_LENGTH;
    input.setAttribute('aria-label', 'Page name');

    let finished = false;
    function finish(save) {
      if (finished) return; // Enter removes the field, which can also count as clicking away
      finished = true;
      const typed = input.value;
      input.remove();
      label.hidden = false;
      if (save) renamePage(id, typed);
    }

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    // In the sidebar, the first click of a double-click already opened this field, and the
    // second would select one word. Select the whole name, as double-click always did.
    input.addEventListener('dblclick', () => input.select());

    label.hidden = true;
    label.after(input);
    input.focus();
    input.select();
  }

  function renamePage(id, typedName) {
    const entry = findEntry(id);
    const name = typedName.trim().slice(0, MAX_NAME_LENGTH);
    if (!entry || !name || name === entry.name) return;

    entry.name = name;
    const openPage = getOpenPage();
    if (id === openPage.id) {
      openPage.name = name;
      saveOpenPage();
    } else {
      // The name is also kept inside the page itself, so update it there too
      const page = loadPage(id);
      if (page) {
        page.name = name;
        try {
          savePage(page);
        } catch (err) {
          console.error('The renamed page could not be saved', err);
          onSaveError();
        }
      }
    }
    saveList();

    const item = [...pageList.children].find((li) => li.dataset.id === id);
    if (item) showName(item, name);
    highlightOpenPage();
  }

  function startReorder(event, item) {
    if (event.button !== 0 || event.target.closest('.page-item-delete, input')) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;

    function onMove(moveEvent) {
      if (moveEvent.pointerId !== event.pointerId) return;
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < DRAG_TOLERANCE) return;
        dragging = true;
        item.classList.add('dragging');
        document.body.classList.add('reordering');
      }

      const others = [...pageList.children].filter((li) => li !== item);
      const below = others.find((li) => {
        const rect = li.getBoundingClientRect();
        return moveEvent.clientY < rect.top + rect.height / 2;
      });
      if (below) {
        if (item.nextElementSibling !== below) pageList.insertBefore(item, below);
      } else if (pageList.lastElementChild !== item) {
        pageList.append(item);
      }
    }

    function onEnd(endEvent) {
      if (endEvent.pointerId !== event.pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (!dragging) return; // it was a click, so the page opens as usual

      item.classList.remove('dragging');
      document.body.classList.remove('reordering');
      ignoreClick = true;
      setTimeout(() => { ignoreClick = false; });

      if (endEvent.type === 'pointercancel') {
        render(); // put everything back where it was
        return;
      }
      const order = [...pageList.children].map((li) => li.dataset.id);
      pages.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      saveList();
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  function findEntry(id) {
    return pages.find((entry) => entry.id === id);
  }

  function saveList() {
    try {
      savePageList(pages);
    } catch (err) {
      console.error('The page list could not be saved', err);
      onSaveError();
    }
    onStorageChange();
  }

  return {
    addImportedPage,
    addPageInBackground,
    openPage,
    removePage,
    hasPage: (id) => !!findEntry(id),
  };
}

// Finishes a rename, or lets an empty text box delete itself, before the page is saved
function stopTyping() {
  document.activeElement?.blur();
}
