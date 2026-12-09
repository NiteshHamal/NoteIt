/**
 * Notes page: a Notion-style workspace.
 *   - sidebar page tree with sub-pages, pinned pages, search and tag filter
 *   - page view with emoji icon, inline title, tags, block editor and sub-page list
 *   - autosave (no Save button); the URL hash (#12) is the open page
 */
(function () {
    'use strict';

    const { api, esc, toast, undoable, shortcut, debounce, fmtDateTime } = NoteIt;
    const $ = (id) => document.getElementById(id);

    const DEFAULT_ICON = '📄';
    const EMOJIS = ['📄', '📝', '📘', '📗', '📕', '📙', '📓', '📒', '📚', '🗂️', '📁', '📌', '⭐', '💡', '🧠', '🎯',
        '✅', '📅', '⏰', '🚀', '🛠️', '💻', '☁️', '🔒', '🧪', '📊', '📈', '💬', '✏️', '🎓', '🏠', '❤️',
        '🔥', '🌱', '🎨', '🎵', '✈️', '🍕', '☕', '💰', '🧾', '🏃', '🐞', '🔗', '🧩', '📷', '🌍', '🙂'];

    const EXPANDED_KEY = 'noteit.expanded';

    let pages = new Map();          // id -> note (all of the user's notes, loaded once)
    let current = null;             // the open note
    let freshId = null;             // a page just created: show an empty title for it
    let filterText = '';
    let activeTag = '';
    const expanded = new Set(readExpanded());

    // pending autosave for the open page: which fields changed
    let dirty = null;               // { id, title: bool, body: bool }
    let saveTimer = null;
    let queue = Promise.resolve();  // saves run one after another, in order
    let failed = false;

    const editor = NoteEditor($('editor'), {
        slashMenu: $('slash-menu'),
        onChange: () => markDirty('body'),
        onExitTop: () => placeCaretAtEnd($('page-title')),
    });

    // ---------------------------------------------------------------------------------------------
    // helpers
    // ---------------------------------------------------------------------------------------------

    function readExpanded() {
        try {
            return JSON.parse(localStorage.getItem(EXPANDED_KEY) || '[]');
        } catch (e) {
            return [];
        }
    }

    function saveExpanded() {
        localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]));
    }

    const titleOf = (note) => (note && note.title && note.title.trim()) || 'Untitled';
    const iconOf = (note) => (note && note.icon) || DEFAULT_ICON;

    function childrenOf(id) {
        return [...pages.values()]
            .filter((n) => (n.parent_id ?? null) === id || (id === null && n.parent_id && !pages.has(n.parent_id)))
            .sort((a, b) => a.id - b.id);
    }

    function ancestorsOf(note) {
        const chain = [];
        let parent = note && pages.get(note.parent_id);
        while (parent && !chain.includes(parent)) {
            chain.unshift(parent);
            parent = pages.get(parent.parent_id);
        }
        return chain;
    }

    function descendantIds(id) {
        const ids = [];
        const walk = (pid) => childrenOf(pid).forEach((c) => { ids.push(c.id); walk(c.id); });
        walk(id);
        return ids;
    }

    function placeCaretAtEnd(el) {
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }

    function titleText() {
        return $('page-title').textContent.replace(/\s+/g, ' ').trim().slice(0, 150);
    }

    function setStatus(state, message) {
        const node = $('save-status');
        node.className = 'save-status ' + state;
        node.textContent = { saving: 'Saving…', saved: 'Saved', error: 'Not saved – click to retry', idle: '' }[state] || '';
        node.title = message || '';
    }

    // ---------------------------------------------------------------------------------------------
    // saving
    // ---------------------------------------------------------------------------------------------

    function markDirty(field) {
        if (!current) return;
        if (!dirty || dirty.id !== current.id) dirty = { id: current.id, title: false, body: false };
        dirty[field] = true;
        setStatus('saving');
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flush, 700);
    }

    /** Send the pending title/body change now. Resolves once every queued save has finished. */
    function flush() {
        clearTimeout(saveTimer);
        if (dirty) {
            const { id, title, body } = dirty;
            const payload = {};
            if (title) payload.title = titleText() || 'Untitled';
            if (body) payload.body = editor.getMarkdown();
            dirty = null;
            send(id, payload, () => {
                // on failure, mark the same fields dirty again so a retry resends them
                if (current && current.id === id) {
                    dirty = dirty || { id, title: false, body: false };
                    dirty.title = dirty.title || title;
                    dirty.body = dirty.body || body;
                }
            });
        }
        return queue;
    }

    /** PATCH one page; updates the local copy and the sidebar. */
    function send(id, payload, onFail) {
        setStatus('saving');
        queue = queue.then(async () => {
            try {
                const response = await api.patch('/notes/' + id, payload);
                pages.set(id, response.data);
                if (current && current.id === id) current = response.data;
                failed = false;
                if (!dirty) setStatus('saved');
                renderSidebar();
                renderPageChrome();
                return response.data;
            } catch (error) {
                failed = true;
                setStatus('error', error.message);
                toast(error.message);
                if (onFail) onFail();
                return null;
            }
        });
        return queue;
    }

    // Last chance to save when the tab closes or navigates away.
    window.addEventListener('pagehide', () => {
        if (!dirty) return;
        const payload = {};
        if (dirty.title) payload.title = titleText() || 'Untitled';
        if (dirty.body) payload.body = editor.getMarkdown();
        api.patch('/notes/' + dirty.id, payload, { keepalive: true }).catch(() => {});
        dirty = null;
    });
    window.addEventListener('beforeunload', (event) => {
        if (failed) event.preventDefault();
    });

    $('save-status').addEventListener('click', () => {
        if (failed) flush();
    });

    // ---------------------------------------------------------------------------------------------
    // sidebar
    // ---------------------------------------------------------------------------------------------

    function rowHtml(note, depth, withChildren) {
        const kids = withChildren ? childrenOf(note.id) : [];
        const open = expanded.has(note.id);
        const active = current && current.id === note.id;

        return `
            <li>
                <div class="tree-row ${active ? 'active' : ''}" data-id="${note.id}" style="--depth:${depth}" title="${esc(titleOf(note))}">
                    <button type="button" class="tree-caret ${open ? 'open' : ''} ${kids.length || !withChildren ? '' : 'leaf'}" data-toggle="${note.id}" aria-label="${open ? 'Collapse' : 'Expand'}" ${withChildren ? '' : 'hidden'}>▸</button>
                    <span class="tree-icon">${esc(iconOf(note))}</span>
                    <span class="tree-title">${esc(titleOf(note))}</span>
                    <button type="button" class="tree-act" data-add="${note.id}" title="Add a page inside" aria-label="Add a page inside">＋</button>
                </div>
                ${withChildren && open ? (kids.length
                    ? '<ul>' + kids.map((k) => rowHtml(k, depth + 1, true)).join('') + '</ul>'
                    : `<div class="tree-empty" style="--depth:${depth + 1}">No pages inside</div>`) : ''}
            </li>`;
    }

    function renderSidebar() {
        // tag chips
        const tags = [...new Set([...pages.values()].flatMap((n) => n.tags || []))].sort();
        const chip = (tag, label) => `<button type="button" class="chip ${tag === activeTag ? 'active' : ''}" data-tag="${esc(tag)}">${esc(label)}</button>`;
        $('tag-filter').innerHTML = tags.length ? chip('', 'All') + tags.map((t) => chip(t, '#' + t)).join('') : '';
        $('tag-options').innerHTML = tags.map((t) => `<option value="${esc(t)}">`).join('');

        const filtering = filterText || activeTag;
        const tree = $('page-tree');

        // pinned
        const pinned = [...pages.values()].filter((n) => n.is_pinned).sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
        $('pinned-section').hidden = !pinned.length || !!filtering;
        $('pinned-list').innerHTML = pinned.map((n) => rowHtml(n, 0, false)).join('');

        if (filtering) {
            const q = filterText.toLowerCase();
            const results = [...pages.values()]
                .filter((n) => !activeTag || (n.tags || []).includes(activeTag))
                .filter((n) => !q || titleOf(n).toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q))
                .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
            $('tree-label').textContent = results.length + (results.length === 1 ? ' result' : ' results');
            tree.innerHTML = results.length
                ? results.map((n) => rowHtml(n, 0, false)).join('')
                : '<li class="tree-empty">No pages match.</li>';
            return;
        }

        $('tree-label').textContent = 'Pages';
        const roots = childrenOf(null);
        tree.innerHTML = roots.length
            ? roots.map((n) => rowHtml(n, 0, true)).join('')
            : '<li class="tree-empty">No pages yet.</li>';
    }

    function onTreeClick(event) {
        const toggle = event.target.closest('[data-toggle]');
        if (toggle) {
            const id = Number(toggle.dataset.toggle);
            expanded.has(id) ? expanded.delete(id) : expanded.add(id);
            saveExpanded();
            renderSidebar();
            return;
        }
        const add = event.target.closest('[data-add]');
        if (add) {
            createPage(Number(add.dataset.add));
            return;
        }
        const row = event.target.closest('.tree-row');
        if (row) go(Number(row.dataset.id));
    }

    $('page-tree').addEventListener('click', onTreeClick);
    $('pinned-list').addEventListener('click', onTreeClick);

    $('tag-filter').addEventListener('click', (event) => {
        const chip = event.target.closest('[data-tag]');
        if (!chip) return;
        activeTag = chip.dataset.tag === activeTag ? '' : chip.dataset.tag;
        renderSidebar();
    });

    $('note-search').addEventListener('input', debounce(() => {
        filterText = $('note-search').value.trim();
        renderSidebar();
    }, 120));

    // ---------------------------------------------------------------------------------------------
    // page view
    // ---------------------------------------------------------------------------------------------

    /** Everything around the editor: breadcrumb, icon, pin, tags, sub-pages, menu info. */
    function renderPageChrome() {
        if (!current) return;
        const note = current;

        const crumbs = [...ancestorsOf(note), note];
        $('crumbs').innerHTML = crumbs.map((n, i) => `
            ${i ? '<span class="crumb-sep">/</span>' : ''}
            <a href="#${n.id}" class="crumb">${esc(iconOf(n))} ${esc(n.id === note.id && document.activeElement === $('page-title') ? (titleText() || 'Untitled') : titleOf(n))}</a>`).join('');

        $('page-icon').textContent = note.icon || '';
        $('page-icon').hidden = !note.icon;
        $('add-icon').hidden = !!note.icon;

        $('pin-btn').textContent = note.is_pinned ? '★' : '☆';
        $('pin-btn').classList.toggle('on', !!note.is_pinned);
        $('pin-btn').title = note.is_pinned ? 'Unpin from sidebar' : 'Pin to sidebar';
        $('pin-btn').setAttribute('aria-pressed', String(!!note.is_pinned));

        $('page-tags').innerHTML = (note.tags || []).map((t) => `
            <span class="chip tag">#${esc(t)}<button type="button" data-remove-tag="${esc(t)}" aria-label="Remove tag ${esc(t)}">×</button></span>`).join('');

        const kids = childrenOf(note.id);
        $('subpages').hidden = !kids.length;
        $('subpage-list').innerHTML = kids.map((k) => `<li><a href="#${k.id}">${esc(iconOf(k))} <span>${esc(titleOf(k))}</span></a></li>`).join('');

        $('page-meta').innerHTML = `Created ${esc(fmtDateTime(note.created_at))}<br>Last edited ${esc(fmtDateTime(note.updated_at))}`;

        if (document.activeElement !== $('page-title')) document.title = titleOf(note) + ' · NoteIt';
    }

    function showEmpty() {
        current = null;
        $('page').hidden = true;
        $('empty-state').hidden = false;
        $('page-skeleton').hidden = true;
        $('pin-btn').hidden = true;
        $('menu-btn').hidden = true;
        $('crumbs').innerHTML = '';
        setStatus('idle');
        document.title = 'Notes · NoteIt';
        renderSidebar();
    }

    async function openPage(id) {
        await flush();
        const note = pages.get(id);
        if (!note) {
            showEmpty();
            return;
        }

        current = note;
        failed = false;
        setStatus('idle');
        closePopovers();

        $('empty-state').hidden = true;
        $('page-skeleton').hidden = true;
        $('page').hidden = false;
        $('pin-btn').hidden = false;
        $('menu-btn').hidden = false;

        const isFresh = freshId === id;
        $('page-title').textContent = isFresh && note.title === 'Untitled' ? '' : note.title;
        editor.setMarkdown(note.body || '');

        ancestorsOf(note).forEach((a) => expanded.add(a.id));
        saveExpanded();
        renderPageChrome();
        renderSidebar();
        document.body.classList.remove('sb-visible');
        document.querySelector('.main').scrollTop = 0;
        window.scrollTo(0, 0);

        if (isFresh) {
            freshId = null;
            $('page-title').focus();
        }
    }

    /** Navigate to a page (the hash drives openPage so back/forward work). */
    function go(id) {
        if (String(id) === location.hash.slice(1)) openPage(id);
        else location.hash = id;
    }

    window.addEventListener('hashchange', () => {
        const id = Number(location.hash.slice(1));
        id ? openPage(id) : showEmpty();
    });

    async function createPage(parentId = null) {
        await flush();
        try {
            const response = await api.post('/notes', { title: 'Untitled', parent_id: parentId });
            pages.set(response.data.id, response.data);
            if (parentId) {
                expanded.add(parentId);
                saveExpanded();
            }
            freshId = response.data.id;
            go(response.data.id);
        } catch (error) {
            toast(error.message);
        }
    }

    // ---- title -------------------------------------------------------------------------------

    const title = $('page-title');

    title.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || (event.key === 'ArrowDown')) {
            event.preventDefault();
            editor.enterFromTitle();
        }
    });
    title.addEventListener('paste', (event) => {
        event.preventDefault();
        const text = event.clipboardData.getData('text/plain').replace(/\s+/g, ' ');
        document.execCommand('insertText', false, text);
    });
    title.addEventListener('input', () => {
        if (title.textContent === '') title.innerHTML = '';
        markDirty('title');
        if (current) {
            const live = titleText() || 'Untitled';
            document.title = live + ' · NoteIt';
            document.querySelectorAll(`.tree-row[data-id="${current.id}"] .tree-title`).forEach((n) => { n.textContent = live; });
            const crumb = $('crumbs').querySelector('.crumb:last-child');
            if (crumb) crumb.textContent = iconOf(current) + ' ' + live;
        }
    });
    title.addEventListener('blur', () => flush());

    // ---- icon --------------------------------------------------------------------------------

    $('emoji-grid').innerHTML = EMOJIS.map((e) => `<button type="button" data-emoji="${e}" aria-label="${e}">${e}</button>`).join('');

    function openEmojiPicker(anchor) {
        togglePopover($('emoji-picker'), anchor);
    }

    $('page-icon').addEventListener('click', (event) => openEmojiPicker(event.currentTarget));
    $('add-icon').addEventListener('click', (event) => openEmojiPicker(event.currentTarget));
    $('emoji-grid').addEventListener('click', (event) => {
        const button = event.target.closest('[data-emoji]');
        if (!button || !current) return;
        closePopovers();
        current.icon = button.dataset.emoji;
        renderPageChrome();
        send(current.id, { icon: button.dataset.emoji });
    });
    $('emoji-remove').addEventListener('click', () => {
        if (!current) return;
        closePopovers();
        current.icon = null;
        renderPageChrome();
        send(current.id, { icon: null });
    });

    // ---- pin ---------------------------------------------------------------------------------

    $('pin-btn').addEventListener('click', () => {
        if (!current) return;
        const pinned = !current.is_pinned;
        current.is_pinned = pinned;
        renderPageChrome();
        send(current.id, { is_pinned: pinned }).then(() => toast(pinned ? 'Pinned to sidebar' : 'Unpinned'));
    });

    // ---- tags --------------------------------------------------------------------------------

    function saveTags(tags) {
        current.tags = tags;
        renderPageChrome();
        send(current.id, { tags });
    }

    $('tag-input').addEventListener('keydown', (event) => {
        const input = event.currentTarget;
        if ((event.key === 'Enter' || event.key === ',') && current) {
            event.preventDefault();
            const tag = input.value.trim().replace(/^#/, '').toLowerCase();
            const tags = current.tags || [];
            if (!tag) return;
            if (tags.length >= 10) { toast('A page can have at most 10 tags.'); return; }
            input.value = '';
            if (!tags.includes(tag)) saveTags([...tags, tag].sort());
        } else if (event.key === 'Backspace' && input.value === '' && current && (current.tags || []).length) {
            saveTags(current.tags.slice(0, -1));
        }
    });

    $('page-tags').addEventListener('click', (event) => {
        const button = event.target.closest('[data-remove-tag]');
        if (button && current) saveTags((current.tags || []).filter((t) => t !== button.dataset.removeTag));
    });

    // ---- page menu: sub-page, move, delete ---------------------------------------------------

    $('menu-btn').addEventListener('click', (event) => togglePopover($('page-menu'), event.currentTarget, 'right'));

    $('page-menu').addEventListener('click', (event) => {
        const action = event.target.closest('[data-action]')?.dataset.action;
        if (!action || !current) return;
        closePopovers();
        if (action === 'subpage') createPage(current.id);
        if (action === 'move') openMoveMenu();
        if (action === 'delete') deletePage();
    });

    $('add-subpage').addEventListener('click', () => current && createPage(current.id));

    function openMoveMenu() {
        $('move-search').value = '';
        renderMoveList();
        togglePopover($('move-menu'), $('menu-btn'), 'right');
        $('move-search').focus();
    }

    function renderMoveList() {
        const blocked = new Set([current.id, ...descendantIds(current.id)]);
        const q = $('move-search').value.trim().toLowerCase();
        const options = [...pages.values()]
            .filter((n) => !blocked.has(n.id) && (!q || titleOf(n).toLowerCase().includes(q)))
            .sort((a, b) => titleOf(a).localeCompare(titleOf(b)));

        const top = !current.parent_id ? '' : '<button type="button" data-move="">🏠 Top level (no parent)</button>';
        $('move-list').innerHTML = top + (options.length
            ? options.map((n) => `<button type="button" data-move="${n.id}" class="${n.id === current.parent_id ? 'current' : ''}">${esc(iconOf(n))} ${esc(titleOf(n))}</button>`).join('')
            : '<div class="menu-empty">No other pages</div>');
    }

    $('move-search').addEventListener('input', renderMoveList);
    $('move-list').addEventListener('click', (event) => {
        const button = event.target.closest('[data-move]');
        if (!button || !current) return;
        const parentId = button.dataset.move ? Number(button.dataset.move) : null;
        closePopovers();
        if (parentId) {
            expanded.add(parentId);
            saveExpanded();
        }
        send(current.id, { parent_id: parentId }).then((note) => {
            if (note) toast('Moved to ' + (parentId ? titleOf(pages.get(parentId)) : 'top level'));
        });
    });

    async function deletePage() {
        const note = current;
        const ids = [note.id, ...descendantIds(note.id)];
        const message = ids.length > 1
            ? `Deleted "${titleOf(note)}" and ${ids.length - 1} sub-page${ids.length === 2 ? '' : 's'}`
            : `Deleted "${titleOf(note)}"`;

        // finish any pending save first, then hide the page (and its sub-pages) until the delete is final
        await flush();
        const removed = ids.map((id) => pages.get(id)).filter(Boolean);
        const wasExpanded = ids.filter((id) => expanded.has(id));
        ids.forEach((id) => { pages.delete(id); expanded.delete(id); });
        saveExpanded();
        current = null;
        const next = pages.get(note.parent_id) || childrenOf(null)[0];
        if (next) go(next.id);
        else {
            history.replaceState(null, '', location.pathname);
            showEmpty();
        }

        undoable(message, {
            commit: (keepalive) => api.del('/notes/' + note.id, { keepalive }),
            undo: () => {
                removed.forEach((page) => pages.set(page.id, page));
                wasExpanded.forEach((id) => expanded.add(id));
                saveExpanded();
                go(note.id);
            },
        });
    }

    // ---- popovers ----------------------------------------------------------------------------

    function closePopovers() {
        ['page-menu', 'move-menu', 'emoji-picker'].forEach((id) => { $(id).hidden = true; });
    }

    function togglePopover(menu, anchor, align = 'left') {
        const wasOpen = !menu.hidden;
        closePopovers();
        if (wasOpen) return;
        menu.hidden = false;
        const rect = anchor.getBoundingClientRect();
        menu.style.top = Math.min(rect.bottom + 6, window.innerHeight - menu.offsetHeight - 8) + 'px';
        const left = align === 'right' ? rect.right - menu.offsetWidth : rect.left;
        menu.style.left = Math.max(8, Math.min(left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    }

    document.addEventListener('mousedown', (event) => {
        if (!event.target.closest('.menu, #menu-btn, #page-icon, #add-icon')) closePopovers();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closePopovers();
        // Cmd/Ctrl + S: save now (the page also saves by itself)
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's' && !event.shiftKey) {
            event.preventDefault();
            flush().then(() => current && !failed && toast('Saved'));
        }
    });

    // ---- new page buttons --------------------------------------------------------------------

    ['note-new', 'note-new-bottom', 'empty-new'].forEach((id) => $(id).addEventListener('click', () => createPage(null)));

    shortcut('n', 'New page', () => createPage(null), 'Notes');
    shortcut('e', 'Continue writing (caret at the end)', () => current && editor.focusEnd(), 'Notes');
    shortcut('⌘ S', 'Save now', null, 'Notes');
    shortcut('/', 'Block menu (on an empty line)', null, 'Editor');
    shortcut('⌘ B', 'Bold', null, 'Editor');
    shortcut('⌘ I', 'Italic', null, 'Editor');
    shortcut('⌘ E', 'Inline code', null, 'Editor');
    shortcut('⌘ K', 'Link (with text selected)', null, 'Editor');
    shortcut('⌘ ⇧ S', 'Strikethrough', null, 'Editor');

    // ---------------------------------------------------------------------------------------------
    // start
    // ---------------------------------------------------------------------------------------------

    (async function start() {
        try {
            const response = await api.get('/notes?per_page=500');
            pages = new Map(response.data.map((n) => [n.id, n]));
        } catch (error) {
            toast(error.message);
        }

        // /notes?new=1 (quick search "New page") starts a new top-level page
        if (new URLSearchParams(location.search).has('new')) {
            history.replaceState(null, '', location.pathname);
            createPage(null);
            return;
        }

        const fromHash = Number(location.hash.slice(1));
        if (fromHash && pages.has(fromHash)) {
            openPage(fromHash);
        } else {
            const first = [...pages.values()].find((n) => n.is_pinned) || childrenOf(null)[0];
            if (first) {
                history.replaceState(null, '', '#' + first.id);
                openPage(first.id);
            } else {
                showEmpty();
            }
        }
    })();
})();
