(() => {
  const key = 'rain-watch.theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  let choice;
  try { choice = localStorage.getItem(key); } catch {}
  function apply() {
    const mode = choice || (system.matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = mode;
    document.querySelectorAll('[data-mode]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    });
  }
  apply();
  system.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.querySelectorAll('[data-mode]').forEach(button => {
      button.onclick = () => {
        choice = button.dataset.mode;
        apply();
        try { localStorage.setItem(key, choice); } catch {}
      };
    });
  });
})();
