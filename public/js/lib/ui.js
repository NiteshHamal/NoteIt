/** Small UI pieces: the toast, delete-with-Undo, debounce, and the sidebar on small screens. */

let toastTimer = null;
/** Short message at the bottom of the page, optionally with one action button (e.g. Undo). */
export function toast(message, action, ms = 2500) {
    const node = document.getElementById('toast');
    if (!node) return;
    node.textContent = message;
    if (action) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'toast-action';
        button.textContent = action.label;
        button.addEventListener('click', () => { node.hidden = true; action.onClick(); });
        node.append(' ', button);
    }
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, ms);
}

/**
 * Delete with Undo instead of "Are you sure?": the item disappears at once and the real request is
 * sent after a few seconds, unless Undo is pressed. Leaving the page sends it straight away (keepalive).
 *   undoable('Deleted "x"', { commit: (keepalive) => api.del(…, { keepalive }), undo: () => … })
 */
const pendingDeletes = new Set();
export function undoable(message, { commit, undo }, ms = 6000) {
    let settled = false;
    const job = {
        run(keepalive) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            pendingDeletes.delete(job);
            Promise.resolve(commit(keepalive)).catch((error) => {
                undo();
                toast(error.message || 'Could not delete.');
            });
        },
    };
    const timer = setTimeout(() => job.run(false), ms);
    pendingDeletes.add(job);
    toast(message, {
        label: 'Undo',
        onClick() {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            pendingDeletes.delete(job);
            undo();
            toast('Restored');
        },
    }, ms);
}
// Leaving the page: send what is still waiting. pageswap fires first, while the page is still alive (with a
// cross-document view transition a request sent only from pagehide can be lost); pagehide covers the rest.
const flushPending = () => pendingDeletes.forEach((job) => job.run(true));
window.addEventListener('pageswap', flushPending);
window.addEventListener('pagehide', flushPending);

export function debounce(fn, ms) {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), ms);
    };
}

// Sidebar open/close on small screens.
document.addEventListener('click', (event) => {
    if (event.target.closest('#sb-open')) document.body.classList.add('sb-visible');
    else if (event.target.closest('#sb-close, #sb-backdrop')) document.body.classList.remove('sb-visible');
});
