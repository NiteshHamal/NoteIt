/** Theme toggle in the sidebar (system → light → dark). The inline script in the layouts applies it before first paint. */

// Theme: system → light → dark. The inline script in the layout applies it before first paint.
const THEME_KEY = 'noteit.theme';
const THEMES = { system: ['🖥️', 'Theme: system'], light: ['☀️', 'Theme: light'], dark: ['🌙', 'Theme: dark'] };
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function themeChoice() {
    try { return THEMES[localStorage.getItem(THEME_KEY)] ? localStorage.getItem(THEME_KEY) : 'system'; } catch { return 'system'; }
}
function applyTheme() {
    const choice = themeChoice();
    const dark = choice === 'dark' || (choice === 'system' && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const button = document.getElementById('theme-toggle');
    if (button) {
        button.textContent = THEMES[choice][0];
        button.title = THEMES[choice][1] + ' (click to change)';
        button.setAttribute('aria-label', THEMES[choice][1]);
    }
}
darkQuery.addEventListener('change', applyTheme);
document.addEventListener('click', (event) => {
    if (!event.target.closest('#theme-toggle')) return;
    const order = Object.keys(THEMES);
    const next = order[(order.indexOf(themeChoice()) + 1) % order.length];
    try { localStorage.setItem(THEME_KEY, next); } catch { /* private mode: applies to this page only */ }
    applyTheme();
    if (next !== 'system') document.documentElement.dataset.theme = next;
});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyTheme); else applyTheme();
