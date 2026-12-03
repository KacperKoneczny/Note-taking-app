import { pageAsText } from './ai-context.js';

const API_URL = '/api/ask';
const MAX_HISTORY = 12;          // must not be more than MAX_HISTORY in ai.py
const MAX_MESSAGE_CHARS = 4000;  // same as MAX_MESSAGE_CHARS in ai.py
// The server already gives up after 120 s (MAX_REQUEST_SECONDS in ai.py) and may retry once.
const REQUEST_TIMEOUT_MS = 150000;
const MAX_INPUT_HEIGHT = 146; // px, about 5 lines. Longer questions scroll inside the box.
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
        <span id="chat-title" class="chat-title">${SPARKLE_ICON}Ask the AI</span>
        <button type="button" class="chat-close" aria-label="Close chat" title="Close (Escape)">×</button>
      </div>
      <div class="chat-messages" role="log" aria-live="polite"></div>
      <form class="chat-form">
        <textarea class="chat-input" rows="1" aria-label="Type a message" placeholder="Type your question"
          autocomplete="off" maxlength="${MAX_MESSAGE_CHARS}"></textarea>
        <button type="submit" class="chat-send" aria-label="Send" title="Send (Enter)">${SEND_ICON}</button>
      </form>
      <p class="chat-disclaimer">The AI can be wrong, and can change this page. Your question and the open page are sent to OpenRouter.</p>
    </div>`);

  const toggle = document.getElementById('chat-toggle');
  const panel = document.getElementById('chat-panel');
  const list = panel.querySelector('.chat-messages');
  const form = panel.querySelector('.chat-form');
  const input = panel.querySelector('.chat-input');
  const sendButton = panel.querySelector('.chat-send');

  const history = []; // this visit's conversation, cleared on reload
  let request = null; // AbortController of the question waiting for an answer
  let typing = null;
  let cutNoticeShown = false;

  // role is 'user', 'assistant', 'error' or 'note' (app messages that aren't sent to the AI)
  function addMessage(role, text) {
    const msg = document.createElement('div');
    msg.className = `chat-msg chat-msg--${role}`;
    msg.textContent = text; // never HTML: replies come from the model and could contain anything
    list.append(msg);
    list.scrollTop = list.scrollHeight;
  }

  function addNote(text, buttons = []) {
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
    list.append(msg);
    list.scrollTop = list.scrollHeight;
  }

  function showChanges(result) {
    const { added, changed, deleted } = result.done;
    const parts = [
      added && `added ${count(added, 'box', 'boxes')}`,
      changed && `changed ${count(changed, 'box', 'boxes')}`,
      deleted && `deleted ${count(deleted, 'box', 'boxes')}`,
    ].filter(Boolean);
    if (parts.length) {
      const text = `${capitalize(parts.join(', '))}. Press Undo, or close the chat and press ${UNDO_KEY}.`;
      addNote(text, [['Undo', ({ label, button }) => {
        if (result.undo()) {
          label.textContent = `Undid: ${parts.join(', ')}.`;
        } else {
          label.textContent = `Something else changed after this, so close the chat and use ${UNDO_KEY} instead.`;
        }
        button.remove();
      }]]);
    }
    for (const made of result.newPages) {
      addNote(`Made the page "${made.name}" at the bottom of the page list.`, [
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
      addNote(`${count(result.otherPage, 'change was', 'changes were')} for the page you were on when you asked, so ${result.otherPage === 1 ? 'it was' : 'they were'} left out.`);
    }
    if (result.skipped) {
      addNote(`${count(result.skipped, 'change', 'changes')} couldn't be made, for example because the box wasn't there any more.`);
    }
  }

  function showTyping() {
    typing = document.createElement('div');
    typing.className = 'chat-msg chat-msg--assistant chat-msg--typing';
    typing.innerHTML = '<span class="visually-hidden">The AI is typing…</span>'
      + '<span aria-hidden="true"><span class="chat-typing-dot"></span>'
      + '<span class="chat-typing-dot"></span><span class="chat-typing-dot"></span></span>';
    list.append(typing);
    list.scrollTop = list.scrollHeight;
  }

  function hideTyping() {
    typing?.remove();
    typing = null;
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
    if (request) {
      request.abort(); // the Send button is the Stop button while waiting
      return;
    }
    const text = input.value.trim();
    if (!text) return;

    addMessage('user', text);
    history.push({ role: 'user', content: text });
    input.value = '';
    fitInput();
    // Read for every question, so the AI sees edits made since the last one
    const page = getOpenPage();
    const notes = pageAsText(page, getPlaces(), getVisibleArea());
    if (notes.cut && !cutNoticeShown) addMessage('note', CUT_NOTICE);
    cutNoticeShown = notes.cut;

    const controller = new AbortController();
    request = controller;
    setWaiting(true);
    showTyping();
    try {
      const reply = await askServer(history.slice(-MAX_HISTORY), notes.text, notes.labels.length, controller);
      hideTyping();
      const answer = reply.answer.trim() || (reply.actions.length ? 'Done.' : GENERIC_ERROR);
      addMessage('assistant', answer);
      history.push({ role: 'assistant', content: answer.slice(0, MAX_MESSAGE_CHARS) });
      if (reply.actions.length) showChanges(actions.apply(reply.actions, notes.labels, page.id));
    } catch (err) {
      hideTyping();
      history.pop(); // so a retry doesn't send the failed question twice (it stays on screen)
      if (err?.name === 'AbortError') addMessage('note', STOPPED);
      else addMessage('error', err.message || GENERIC_ERROR);
    } finally {
      request = null;
      setWaiting(false);
      if (!panel.hidden) input.focus();
    }
  });

  // isComposing: the Enter that confirms a character in an input method (accents, Chinese,
  // Japanese) shouldn't send the question.
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!request) form.requestSubmit();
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
  // Only while the chat has focus, so Escape still leaves Draw mode and closes menus elsewhere.
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeChat();
  });
}

function count(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function capitalize(text) {
  return text[0].toUpperCase() + text.slice(1);
}
