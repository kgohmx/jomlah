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
    const menu = document.getElementById('travel-menu');
    menu.addEventListener('beforetoggle', event => {
      if (event.newState !== 'open') return;
      const button = document.querySelector('.site-toggle').getBoundingClientRect();
      menu.style.right = Math.min(innerWidth - button.right, innerWidth - 248) + 'px';
      menu.style.top = Math.min(button.bottom + 8, Math.max(8, innerHeight - 224)) + 'px';
    });
    menu.addEventListener('click', event => {
      if (event.target.closest('a')) menu.hidePopover();
    });
    document.querySelectorAll('[data-mode]').forEach(button => {
      button.onclick = () => {
        choice = button.dataset.mode;
        apply();
        try { localStorage.setItem(key, choice); } catch {}
      };
    });
  });
})();
