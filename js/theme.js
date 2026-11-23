export function setupTheme({ button }) {
  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    // The button shows the mode you'd switch to
    button.textContent = theme === 'dark' ? '☀' : '☾';
    button.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  }

  apply('dark');
  button.addEventListener('click', () => apply(getTheme() === 'dark' ? 'light' : 'dark'));
}

export function getTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}
