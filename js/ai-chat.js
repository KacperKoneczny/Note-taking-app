import { pageAsText } from './ai-context.js';

const API_URL = '/api/ask';
const MAX_HISTORY = 12;          // must not be more than MAX_HISTORY in ai.py
const MAX_MESSAGE_CHARS = 4000;  // same as MAX_MESSAGE_CHARS in ai.py
// The server already gives up after 120 s (MAX_REQUEST_SECONDS in ai.py) and may retry once.
const REQUEST_TIMEOUT_MS = 150000;
const MAX_INPUT_HEIGHT = 146; // px, about 5 lines. Longer questions scroll inside the box.
const MAX_TITLE_CHARS = 60; // a chat is named after its first question, cut to this length
const CUT_NOTICE = 'This page is long, so only the first part of it was sent to the AI.';
const STOPPED = 'Stopped.';
const GENERIC_ERROR = 'Sorry, something went wrong. Please try again.';
const UNDO_KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd+Z' : 'Ctrl+Z';
const NO_SERVER_ERROR =
  'The AI only works when the app is opened through server.py, at http://127.0.0.1:5001.';

const SPARKLE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L14 9L20 11L14 13L12 19L10 13L4 11L10 9L12 3Z"/></svg>';
const SEND_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12L20 4L14 20L11 13L4 12Z"/></svg>';
const LIST_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6H20M4 12H20M4 18H20"/></svg>';
const STOP_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1"/></svg>';

// getPlaces: box id → { left, top, right, bottom } of each box on screen.
// actions: js/ai-actions.js. pages: js/pages.js, for the Open and Delete buttons of new pages.
export function setupChat({ getOpenPage, getPlaces, getVisibleArea, actions, pages }) {
  // server.py adds this tag. Without it (for example in Live Preview) there's no AI to talk to.
  const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content;

  document.body.insertAdjacentHTML('beforeend', `
    <button type="button" id="chat-toggle" aria-label="Open AI chat" aria-expanded="false"
      aria-controls="chat-panel" title="Ask the AI">${SPARKLE_ICON}</button>
    <div id="chat-panel" role="dialog" aria-labelledby="chat-title" hidden>
      <div class="chat-header">
        <button type="button" class="chat-header-button chat-list-toggle" aria-label="Chats on this page"
          aria-expanded="false" aria-controls="chat-list" title="Chats on this page">${LIST_ICON}</button>
        <span id="chat-title" class="chat-title">${SPARKLE_ICON}Ask the AI</span>
        <button type="button" class="chat-header-button chat-new" title="Start a new chat">New chat</button>
        <button type="button" class="chat-header-button chat-close" aria-label="Close chat" title="Close (Escape)">×</button>
      </div>
      <div id="chat-list" class="chat-list" hidden>
        <p class="chat-list-heading">Chats on this page</p>
        <div class="chat-list-items"></div>
      </div>
      <form class="chat-form">
        <textarea class="chat-input" rows="1" aria-label="Type a message" placeholder="Type your question"
          autocomplete="off" maxlength="${MAX_MESSAGE_CHARS}"></textarea>
        <button type="submit" class="chat-send" aria-label="Send" title="Send (Enter)">${SEND_ICON}</button>
      </form>
      <p class="chat-disclaimer">The AI can be wrong, and can change this page. Your question and the open page are sent to OpenRouter.</p>
    </div>`);

  const toggle = document.getElementById('chat-toggle');
  const panel = document.getElementById('chat-panel');
  const listToggle = panel.querySelector('.chat-list-toggle');
  const chatList = panel.querySelector('.chat-list');
  const chatListItems = panel.querySelector('.chat-list-items');
  const form = panel.querySelector('.chat-form');
  const input = panel.querySelector('.chat-input');
  const sendButton = panel.querySelector('.chat-send');
  // page id → that page's chats, oldest first. Kept for this visit only, cleared on reload.
  const chatsByPage = new Map();
  let current = null;

  // Each chat keeps its own message list element, so an answer that arrives while you're
  // in another chat (or on another page) still lands in the chat it was asked in, and its
  // Undo / Open / Delete buttons keep working.
  function makeChat(pageId) {
    const view = document.createElement('div');
    view.className = 'chat-messages';
    view.setAttribute('role', 'log');
    view.setAttribute('aria-live', 'polite');
    view.hidden = true;
    form.before(view);
    const chat = { pageId, title: '', history: [], view, request: null, typing: null, cutNoticeShown: false };
    if (!chatsByPage.has(pageId)) chatsByPage.set(pageId, []);
    chatsByPage.get(pageId).push(chat);
    return chat;
  }

  function isEmpty(chat) {
    return !chat.title;
  }

  // An empty chat isn't worth keeping in the list once you leave it.
  function dropIfEmpty(chat) {
    if (!chat || !isEmpty(chat) || chat.request) return;
    chat.view.remove();
    const chats = chatsByPage.get(chat.pageId);
    chats.splice(chats.indexOf(chat), 1);
  }

  function showChat(chat) {
    if (current && current !== chat) {
      current.view.hidden = true;
      dropIfEmpty(current);
    }
    current = chat;
    chat.view.hidden = false;
    chat.view.scrollTop = chat.view.scrollHeight;
    setWaiting(Boolean(chat.request));
    setListOpen(false);
  }

  function startNewChat() {
    if (current && isEmpty(current) && current.pageId === getOpenPage().id) return;
    showChat(makeChat(getOpenPage().id));
  }

  function setListOpen(open) {
    chatList.hidden = !open;
    current.view.hidden = open; // the list takes the messages' place
    listToggle.setAttribute('aria-expanded', String(open));
    if (open) renderList();
  }

  function renderList() {
    const chats = (chatsByPage.get(getOpenPage().id) ?? []).filter((chat) => !isEmpty(chat));
    chatListItems.replaceChildren();
    if (!chats.length) {
      const empty = document.createElement('p');
      empty.className = 'chat-list-empty';
      empty.textContent = 'No chats on this page yet.';
      chatListItems.append(empty);
    }
    for (const chat of [...chats].reverse()) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'chat-list-item';
      item.textContent = chat.title; // never HTML: it's the question as typed
      if (chat.request) item.textContent += ' (answering…)';
      if (chat === current) item.setAttribute('aria-current', 'true');
      item.addEventListener('click', () => {
        showChat(chat);
        input.focus();
      });
      chatListItems.append(item);
    }
  }

  // role is 'user', 'assistant', 'error' or 'note' (app messages that aren't sent to the AI)
  function addMessage(chat, role, text) {
    const msg = document.createElement('div');
    msg.className = `chat-msg chat-msg--${role}`;
    msg.textContent = text; // never HTML: replies come from the model and could contain anything
    chat.view.append(msg);
    chat.view.scrollTop = chat.view.scrollHeight;
  }

  function addNote(chat, text, buttons = []) {
    const msg = document.createElement('div');
    msg.className = 'chat-msg chat-msg--note';
    const label = document.createElement('span');
    label.textContent = text;
    msg.append(label);
    for (const [name, onClick] of buttons) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chat-note-button';
      button.textContent = name;
      button.addEventListener('click', () => onClick({ label, button, msg }));
      msg.append(button);
    }
    chat.view.append(msg);
    chat.view.scrollTop = chat.view.scrollHeight;
  }

  function showChanges(chat, result) {
    const { added, changed, deleted } = result.done;
    const parts = [
      added && `added ${count(added, 'box', 'boxes')}`,
      changed && `changed ${count(changed, 'box', 'boxes')}`,
      deleted && `deleted ${count(deleted, 'box', 'boxes')}`,
    ].filter(Boolean);
    if (parts.length) {
      const text = `${capitalize(parts.join(', '))}. Press Undo, or close the chat and press ${UNDO_KEY}.`;
      addNote(chat, text, [['Undo', ({ label, button }) => {
        if (result.undo()) {
          label.textContent = `Undid: ${parts.join(', ')}.`;
        } else {
          label.textContent = `Something else changed after this, so close the chat and use ${UNDO_KEY} instead.`;
        }
        button.remove();
      }]]);
    }
    for (const made of result.newPages) {
      addNote(chat, `Made the page "${made.name}" at the bottom of the page list.`, [
        ['Open', () => {
          if (pages.hasPage(made.id)) pages.openPage(made.id);
        }],
        ['Delete', ({ label, msg }) => {
          if (pages.hasPage(made.id)) pages.removePage(made.id);
          if (pages.hasPage(made.id)) return; // cancelled
          label.textContent = `Deleted the page "${made.name}".`;
          msg.querySelectorAll('button').forEach((button) => button.remove());
        }],
      ]);
    }
    if (result.otherPage) {
      addNote(chat, `${count(result.otherPage, 'change was', 'changes were')} for the page you were on when you asked, so ${result.otherPage === 1 ? 'it was' : 'they were'} left out.`);
    }
    if (result.skipped) {
      addNote(chat, `${count(result.skipped, 'change', 'changes')} couldn't be made, for example because the box wasn't there any more.`);
    }
  }

  function showTyping(chat) {
    chat.typing = document.createElement('div');
    chat.typing.className = 'chat-msg chat-msg--assistant chat-msg--typing';
    chat.typing.innerHTML = '<span class="visually-hidden">The AI is typing…</span>'
      + '<span aria-hidden="true"><span class="chat-typing-dot"></span>'
      + '<span class="chat-typing-dot"></span><span class="chat-typing-dot"></span></span>';
    chat.view.append(chat.typing);
    chat.view.scrollTop = chat.view.scrollHeight;
  }

  function hideTyping(chat) {
    chat.typing?.remove();
    chat.typing = null;
  }

  function setWaiting(waiting) {
    sendButton.innerHTML = waiting ? STOP_ICON : SEND_ICON;
    sendButton.classList.toggle('chat-send--stop', waiting);
    sendButton.setAttribute('aria-label', waiting ? 'Stop' : 'Send');
    sendButton.title = waiting ? 'Stop waiting for the answer' : 'Send (Enter)';
  }

  function fitInput() {
    input.style.height = 'auto';
    const borders = input.offsetHeight - input.clientHeight; // scrollHeight leaves them out
    input.style.height = `${Math.min(input.scrollHeight + borders, MAX_INPUT_HEIGHT)}px`;
  }

  async function readError(res) {
    try {
      const data = await res.json();
      if (typeof data?.error === 'string' && data.error) return data.error;
    } catch { /* not JSON */ }
    return GENERIC_ERROR;
  }

  // Throws an AbortError when Stop is pressed, or an Error with a message to show.
  async function askServer(messages, notes, boxCount, controller) {
    if (!csrfToken) throw new Error(NO_SERVER_ERROR);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);
    try {
      let res;
      try {
        res = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken },
          body: JSON.stringify({ messages, notes, boxCount }),
          signal: controller.signal,
        });
      } catch (err) {
        if (err?.name === 'AbortError' && !timedOut) throw err;
        if (timedOut) throw new Error('The AI took too long to answer. Try again.');
        throw new Error("Couldn't reach the server. Is server.py still running?");
      }
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json().catch((err) => {
        if (err?.name === 'AbortError' && !timedOut) throw err; // Stop while the body arrived
        return null;
      });
      if (typeof data?.answer !== 'string') throw new Error(GENERIC_ERROR);
      return { answer: data.answer, actions: Array.isArray(data.actions) ? data.actions : [] };
    } finally {
      clearTimeout(timer);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const chat = current;
    if (chat.request) {
      chat.request.abort(); // the Send button is the Stop button while waiting
      return;
    }
    const text = input.value.trim();
    if (!text) return;
    if (!chat.title) chat.title = text.length > MAX_TITLE_CHARS ? `${text.slice(0, MAX_TITLE_CHARS)}…` : text;
    addMessage(chat, 'user', text);
    chat.history.push({ role: 'user', content: text });
    input.value = '';
    fitInput();

    // Read for every question, so the AI sees edits made since the last one
    const page = getOpenPage();
    const notes = pageAsText(page, getPlaces(), getVisibleArea());
    if (notes.cut && !chat.cutNoticeShown) addMessage(chat, 'note', CUT_NOTICE);
    chat.cutNoticeShown = notes.cut;

    const controller = new AbortController();
    chat.request = controller;
    setWaiting(true);
    showTyping(chat);
    try {
      const reply = await askServer(chat.history.slice(-MAX_HISTORY), notes.text, notes.labels.length, controller);
      hideTyping(chat);
      const answer = reply.answer.trim() || (reply.actions.length ? 'Done.' : GENERIC_ERROR);
      addMessage(chat, 'assistant', answer);
      chat.history.push({ role: 'assistant', content: answer.slice(0, MAX_MESSAGE_CHARS) });
      if (reply.actions.length) showChanges(chat, actions.apply(reply.actions, notes.labels, page.id));
    } catch (err) {
      hideTyping(chat);
      chat.history.pop(); // so a retry doesn't send the failed question twice (it stays on screen)
      if (err?.name === 'AbortError') addMessage(chat, 'note', STOPPED);
      else addMessage(chat, 'error', err.message || GENERIC_ERROR);
    } finally {
      chat.request = null;
      if (chat === current) {
        setWaiting(false);
        if (!panel.hidden) input.focus();
      }
      if (!chatList.hidden) renderList(); // drop the "(answering…)"
    }
  });

  // isComposing: the Enter that confirms a character in an input method (accents, Chinese,
  // Japanese) shouldn't send the question.
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!current.request) form.requestSubmit();
    }
  });
  input.addEventListener('input', fitInput);

  function openChat() {
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-label', 'Close AI chat');
    input.focus();
  }

  function closeChat() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open AI chat');
    toggle.focus();
  }

  toggle.addEventListener('click', () => (panel.hidden ? openChat() : closeChat()));
  panel.querySelector('.chat-close').addEventListener('click', closeChat);
  panel.querySelector('.chat-new').addEventListener('click', () => {
    startNewChat();
    setListOpen(false);
    input.focus();
  });
  listToggle.addEventListener('click', () => setListOpen(chatList.hidden));

  // Only while the chat has focus, so Escape still leaves Draw mode and closes menus elsewhere.
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!chatList.hidden) {
      setListOpen(false);
      listToggle.focus();
    } else {
      closeChat();
    }
  });

  startNewChat();
  // app.js calls this whenever another page opens: every page starts with a new chat.
  return { pageOpened: startNewChat };
}

function count(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function capitalize(text) {
  return text[0].toUpperCase() + text.slice(1);
}
