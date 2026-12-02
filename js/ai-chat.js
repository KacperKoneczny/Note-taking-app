import { pageAsText } from './ai-context.js';

const API_URL = '/api/ask';
const MAX_HISTORY = 12;          // must not be more than MAX_HISTORY in ai.py
const MAX_MESSAGE_CHARS = 4000;  // same as MAX_MESSAGE_CHARS in ai.py
// The server already gives up after 120 s (MAX_REQUEST_SECONDS in ai.py) and may retry once.
const REQUEST_TIMEOUT_MS = 150000;
const MAX_INPUT_HEIGHT = 120; // px, about 5 lines. Longer questions scroll inside the box.
const GREETING = 'Hi! Ask me about the notes on this page.';
const CUT_NOTICE = 'This page is long, so only the first part of it was sent to the AI.';
const STOPPED = 'Stopped.';
const GENERIC_ERROR = 'Sorry, something went wrong. Please try again.';
const NO_SERVER_ERROR =
  'The AI only works when the app is opened through server.py, at http://127.0.0.1:5001.';

const SPARKLE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L14 9L20 11L14 13L12 19L10 13L4 11L10 9L12 3Z"/></svg>';
const SEND_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12L20 4L14 20L11 13L4 12Z"/></svg>';
const STOP_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1"/></svg>';

export function setupChat({ getOpenPage }) {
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
      <p class="chat-disclaimer">AI answers can be wrong. Your question and the open page are sent to OpenRouter.</p>
    </div>`);

  const toggle = document.getElementById('chat-toggle');
  const panel = document.getElementById('chat-panel');
  const list = panel.querySelector('.chat-messages');
  const form = panel.querySelector('.chat-form');
  const input = panel.querySelector('.chat-input');
  const sendButton = panel.querySelector('.chat-send');

  const history = []; // this visit's conversation, cleared on reload
  let request = null; // AbortController of the question waiting for an answer
  let greeted = false;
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
  async function askServer(messages, notes, controller) {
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
          body: JSON.stringify({ messages, notes }),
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
      return data.answer;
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
    const notes = pageAsText(getOpenPage());
    if (notes.cut && !cutNoticeShown) addMessage('note', CUT_NOTICE);
    cutNoticeShown = notes.cut;

    const controller = new AbortController();
    request = controller;
    setWaiting(true);
    showTyping();
    try {
      const answer = await askServer(history.slice(-MAX_HISTORY), notes.text, controller);
      hideTyping();
      addMessage('assistant', answer);
      history.push({ role: 'assistant', content: answer.slice(0, MAX_MESSAGE_CHARS) });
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
    if (!greeted) {
      greeted = true;
      addMessage('assistant', GREETING); // shown only, not sent to the AI
    }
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
