import { esc } from './format.js';

// ---------------------------------------------------------------------------------------------
// Keyboard shortcuts: one registry for every page, plus a "?" help sheet that lists them.
//   shortcut('n', 'New page', () => …)        single key
//   shortcut('g n', 'Go to Notes', () => …)   g, then n (within a second)
//   shortcut('⌘ B', 'Bold', null, 'Editor')    listed in the help only (handled elsewhere)
// Single keys are ignored while typing in a field and while a dialog is open.
// ---------------------------------------------------------------------------------------------
const shortcuts = [];
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function shortcut(keys, label, run, group = 'This page') {
    shortcuts.push({ keys, label, run, group });
}

/** "g n" -> g then n; "⌘ K" -> ⌘ K (Ctrl K off the Mac). */
function keysHtml(keys) {
    const kbd = (k) => `<kbd class="kbd">${esc(k === '⌘' && !isMac ? 'Ctrl' : ({ ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc' }[k] || k))}</kbd>`;
    const parts = keys.split(' ');
    return keys.startsWith('g ') ? parts.map(kbd).join('<span class="then">then</span>') : parts.map(kbd).join('');
}

export function showShortcuts() {
    let sheet = document.getElementById('shortcut-sheet');
    if (!sheet) {
        sheet = document.createElement('dialog');
        sheet.id = 'shortcut-sheet';
        sheet.className = 'modal shortcut-sheet';
        sheet.setAttribute('aria-label', 'Keyboard shortcuts');
        sheet.addEventListener('click', (event) => {
            if (event.target === sheet || event.target.closest('[data-close]')) sheet.close();
        });
        document.body.append(sheet);
    }
    const groups = [...new Set(shortcuts.map((s) => s.group))];
    sheet.innerHTML = `<div class="modal-head"><strong>Keyboard shortcuts</strong>
            <button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
        <div class="shortcut-groups">${groups.map((group) => `
            <section><h3>${esc(group)}</h3><dl>${shortcuts.filter((s) => s.group === group).map((s) => `
                <div><dt>${esc(s.label)}</dt><dd>${keysHtml(s.keys)}</dd></div>`).join('')}
            </dl></section>`).join('')}</div>`;
    if (!sheet.open) sheet.showModal();
}

let gPressedAt = 0;
document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
    if (document.querySelector('dialog[open]')) return;

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    let combo = event.key === '?' ? '?' : key;
    if (gPressedAt && Date.now() - gPressedAt < 1000) {
        combo = 'g ' + key;
        gPressedAt = 0;
    } else if (key === 'g' && shortcuts.some((s) => s.keys.startsWith('g '))) {
        gPressedAt = Date.now();
        return;
    }

    const match = shortcuts.find((s) => s.run && s.keys === combo);
    if (match) {
        event.preventDefault();
        match.run(event);
    }
});

shortcut('?', 'Show keyboard shortcuts', showShortcuts, 'Anywhere');
shortcut('⌘ K', 'Search, or run a command', null, 'Anywhere');
shortcut('g d', 'Go to Dashboard', () => { location.href = '/dashboard'; }, 'Anywhere');
shortcut('g n', 'Go to Notes', () => { location.href = '/notes'; }, 'Anywhere');
shortcut('g t', 'Go to To-dos', () => { location.href = '/todos'; }, 'Anywhere');
shortcut('g c', 'Go to Calendar', () => { location.href = '/calendar'; }, 'Anywhere');
