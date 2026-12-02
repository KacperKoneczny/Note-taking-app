const API_URL = '/api/ask';
const MAX_HISTORY = 12;          // must not be more than MAX_HISTORY in ai.py
const MAX_MESSAGE_CHARS = 4000;  // same as MAX_MESSAGE_CHARS in ai.py
// The server already gives up after 120 s (MAX_REQUEST_SECONDS in ai.py) and may retry once.
const REQUEST_TIMEOUT_MS = 150000;
const GREETING = 'Hi! Ask me anything.';
const GENERIC_ERROR = 'Sorry, something went wrong. Please try again.';
const NO_SERVER_ERROR =
  'The AI only works when the app is opened through server.py, at http://127.0.0.1:5001.';

const SPARKLE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L14 9L20 11L14 13L12 19L10 13L4 11L10 9L12 3Z"/></svg>';
const SEND_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12L20 4L14 20L11 13L4 12Z"/></svg>';

export function setupChat() {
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
        <input type="text" class="chat-input" aria-label="Type a message" placeholder="Type your question"
          autocomplete="off" maxlength="${MAX_MESSAGE_CHARS}">
        <button type="submit" class="chat-send" aria-label="Send" title="Send (Enter)">${SEND_ICON}</button>
      </form>
      <p class="chat-disclaimer">AI answers can be wrong. Messages are sent to OpenRouter.</p>
    </div>`);

  const toggle = document.getElementById('chat-toggle');
  const panel = document.getElementById('chat-panel');
  const list = panel.querySelector('.chat-messages');
  const form = panel.querySelector('.chat-form');
  const input = panel.querySelector('.chat-input');
  const sendButton = panel.querySelector('.chat-send');

  const history = []; // this visit's conversation, cleared on reload
  let pending = false;
  let greeted = false;
  let typing = null;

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

  async function readError(res) {
    try {
      const data = await res.json();
      if (typeof data?.error === 'string' && data.error) return data.error;
    } catch { /* not JSON */ }
    return GENERIC_ERROR;
  }

  async function askServer(messages) {
    if (!csrfToken) throw new Error(NO_SERVER_ERROR);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken },
        body: JSON.stringify({ messages }),
        signal: controller.signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw new Error('The AI took too long to answer. Try again.');
      throw new Error("Couldn't reach the server. Is server.py still running?");
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(await readError(res));
    const data = await res.json().catch(() => null);
    if (typeof data?.answer !== 'string') throw new Error(GENERIC_ERROR);
    return data.answer;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (pending || !text) return;

    addMessage('user', text);
    history.push({ role: 'user', content: text });
    input.value = '';
    pending = true;
    sendButton.disabled = true;
    showTyping();
    try {
      const answer = await askServer(history.slice(-MAX_HISTORY));
      hideTyping();
      addMessage('assistant', answer);
      history.push({ role: 'assistant', content: answer.slice(0, MAX_MESSAGE_CHARS) });
    } catch (err) {
      hideTyping();
      history.pop(); // so a retry doesn't send the failed question twice (it stays on screen)
      addMessage('error', err.message || GENERIC_ERROR);
    } finally {
      pending = false;
      sendButton.disabled = false;
      if (!panel.hidden) input.focus();
    }
  });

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
