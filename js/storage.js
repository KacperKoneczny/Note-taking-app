const PREFIX = 'freeform-notes';
const PAGES_KEY = `${PREFIX}:pages`;
const LAST_PAGE_KEY = `${PREFIX}:last-page`;
const PAGE_KEY_START = `${PREFIX}:page:`;

const DEFAULT_PAGE_NAME = 'Untitled page';

// Browsers give each site about 5 MB of localStorage, counted in characters.
// The exact limit isn't something a page can ask for, so this is an estimate.
const STORAGE_LIMIT_CHARS = 5_000_000;

function pageKey(id) {
  return PAGE_KEY_START + id;
}

export function makeId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export function createEmptyPage(name = DEFAULT_PAGE_NAME) {
  return {
    id: makeId(),
    name,
    view: { x: 0, y: 0, zoom: 1 },
    textBoxes: [],
    strokes: [],
  };
}

export function loadPage(id) {
  const raw = localStorage.getItem(pageKey(id));
  if (!raw) return null;
  try {
    return withDefaults(JSON.parse(raw));
  } catch (err) {
    console.error(`Page ${id} could not be read`, err);
    return null;
  }
}

// Throws if the browser refuses (for example when storage is full), so the caller can show an error
export function savePage(page) {
  localStorage.setItem(pageKey(page.id), JSON.stringify(page));
}

export function deletePage(id) {
  localStorage.removeItem(pageKey(id));
}

// If the list is missing or damaged (for example, notes saved before the
// sidebar existed), it's rebuilt from the pages that are saved, oldest first.
export function loadPageList() {
  const raw = localStorage.getItem(PAGES_KEY);
  if (raw) {
    try {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        return list
          .filter((entry) => entry && typeof entry.id === 'string')
          .map((entry) => ({
            id: entry.id,
            name: typeof entry.name === 'string' ? entry.name : DEFAULT_PAGE_NAME,
          }));
      }
    } catch (err) {
      console.error('The page list could not be read, so it was rebuilt', err);
    }
  }

  const list = buildPageList();
  try {
    savePageList(list);
  } catch (err) {
    console.error('The rebuilt page list could not be saved', err);
  }
  return list;
}

export function savePageList(list) {
  localStorage.setItem(PAGES_KEY, JSON.stringify(list));
}

function buildPageList() {
  const list = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key.startsWith(PAGE_KEY_START)) continue;
    const id = key.slice(PAGE_KEY_START.length);
    const page = loadPage(id);
    if (page) list.push({ id, name: page.name });
  }
  list.sort((a, b) => createdTime(a.id) - createdTime(b.id));
  return list;
}

// The first part of an id is the time it was made (see makeId)
function createdTime(id) {
  return parseInt(id, 36) || 0;
}

export function loadStartupPage() {
  const list = loadPageList();
  const inList = (id) => list.some((entry) => entry.id === id);

  const lastId = localStorage.getItem(LAST_PAGE_KEY);
  const candidates = [lastId, ...list.map((entry) => entry.id)].filter(inList);
  for (const id of candidates) {
    const page = loadPage(id);
    if (page) return page;
  }

  const page = createEmptyPage();
  list.push({ id: page.id, name: page.name });
  try {
    savePage(page);
    savePageList(list);
  } catch (err) {
    console.error('The new page could not be saved', err);
  }
  return page;
}

// 0 = empty, 1 = full. Counts everything this address keeps in localStorage,
// because other sites served from the same address share the same space.
export function storageUsed() {
  let chars = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    chars += key.length + (localStorage.getItem(key)?.length ?? 0);
  }
  return chars / STORAGE_LIMIT_CHARS;
}

export function rememberOpenPage(id) {
  try {
    localStorage.setItem(LAST_PAGE_KEY, id);
  } catch (err) {
    console.error('Could not remember the open page', err);
  }
}

function withDefaults(page) {
  const empty = createEmptyPage();
  return {
    ...empty,
    ...page,
    view: { ...empty.view, ...page.view },
    textBoxes: Array.isArray(page.textBoxes) ? page.textBoxes : [],
    strokes: Array.isArray(page.strokes) ? page.strokes : [],
  };
}
