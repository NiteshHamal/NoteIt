/**
 * NoteEditor - a small Notion-style block editor with no dependencies.
 *
 * The page is a list of blocks (paragraph, headings, lists, to-dos, quote, code, divider).
 * Notes are still stored as Markdown, so the API, the tests and the server-side preview are unchanged:
 *   setMarkdown(md)  parses Markdown into blocks
 *   getMarkdown()    serialises the blocks back to Markdown
 *
 * Editing features: "/" command menu, Markdown shortcuts ("# ", "- ", "1. ", "[] ", "> ", "```", "---"),
 * Enter / Backspace splitting and merging, arrow-key navigation between blocks, drag handle to reorder,
 * floating format toolbar, Cmd/Ctrl + B / I / E / K / Shift+S, plain-text paste.
 */
(function (global) {
    'use strict';

    const LIST_TYPES = ['ul', 'ol', 'todo'];

    const PLACEHOLDERS = {
        p: "Type '/' for commands",
        h1: 'Heading 1',
        h2: 'Heading 2',
        h3: 'Heading 3',
        ul: 'List',
        ol: 'List',
        todo: 'To-do',
        quote: 'Quote',
        code: 'Code',
    };

    const COMMANDS = [
        { type: 'p', label: 'Text', hint: 'Plain paragraph', icon: 'Aa', keys: 'text paragraph plain' },
        { type: 'h1', label: 'Heading 1', hint: 'Big section heading', icon: 'H1', keys: 'heading title h1 big' },
        { type: 'h2', label: 'Heading 2', hint: 'Medium section heading', icon: 'H2', keys: 'heading subtitle h2 medium' },
        { type: 'h3', label: 'Heading 3', hint: 'Small section heading', icon: 'H3', keys: 'heading h3 small' },
        { type: 'ul', label: 'Bulleted list', hint: 'A simple bulleted list', icon: '•', keys: 'bullet list unordered ul' },
        { type: 'ol', label: 'Numbered list', hint: 'A list with numbering', icon: '1.', keys: 'numbered ordered list ol' },
        { type: 'todo', label: 'To-do list', hint: 'Track tasks with a checkbox', icon: '☑', keys: 'todo task checkbox check' },
        { type: 'quote', label: 'Quote', hint: 'Capture a quote', icon: '❝', keys: 'quote blockquote citation' },
        { type: 'code', label: 'Code', hint: 'Capture a code snippet', icon: '</>', keys: 'code snippet pre' },
        { type: 'hr', label: 'Divider', hint: 'Visually divide blocks', icon: '—', keys: 'divider line hr separator rule' },
    ];

    // ---------------------------------------------------------------------------------------------
    // Inline Markdown <-> HTML
    // ---------------------------------------------------------------------------------------------

    function escHtml(text) {
        return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /** Allow http(s), mailto and relative links; block javascript:, data: and other schemes. */
    function safeHref(url) {
        const value = String(url || '').trim();
        if (!value) return null;
        if (/^(https?:|mailto:)/i.test(value)) return value;
        if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
        return value;
    }

    /** Inline Markdown (bold, italic, strike, code, links) -> safe HTML for a block. */
    function inlineToHtml(md) {
        const slots = [];
        const keep = (html) => '\u0000' + (slots.push(html) - 1) + '\u0000';

        let s = String(md || '');
        s = s.replace(/`([^`]+)`/g, (_, code) => keep('<code>' + escHtml(code) + '</code>'));
        s = s.replace(/\\([\\`*_{}[\]()#+\-.!~>|])/g, (_, ch) => keep(escHtml(ch)));
        s = escHtml(s);
        s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) => {
            const href = safeHref(url.replace(/&amp;/g, '&'));
            return href ? `<a href="${escHtml(href)}" target="_blank" rel="noopener">${text}</a>` : text;
        });
        s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*(?!\*)/g, '<b>$1</b>');
        s = s.replace(/__(?=\S)([\s\S]*?\S)__(?!_)/g, '<b>$1</b>');
        s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>');
        s = s.replace(/(^|[^*\w])\*(?=\S)([^*]*?\S)\*(?!\*)/g, '$1<i>$2</i>');
        s = s.replace(/(^|[^_\w])_(?=\S)([^_]*?\S)_(?![_\w])/g, '$1<i>$2</i>');

        return s.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[+i]);
    }

    function escMd(text) {
        return text.replace(/([\\`*_~[\]])/g, '\\$1');
    }

    /** Put a Markdown marker around text, keeping surrounding spaces outside the marker. */
    function wrapMark(text, mark) {
        const lead = text.match(/^\s*/)[0];
        const trail = text.match(/\s*$/)[0];
        return lead + mark + text.trim() + mark + trail;
    }

    /** Block HTML (whatever the browser produced) -> inline Markdown. */
    function htmlToInline(node) {
        let out = '';

        node.childNodes.forEach((child) => {
            if (child.nodeType === Node.TEXT_NODE) {
                out += escMd(child.nodeValue.replace(/ /g, ' '));
                return;
            }
            if (child.nodeType !== Node.ELEMENT_NODE) return;

            const tag = child.tagName;
            if (tag === 'BR') {
                out += ' ';
                return;
            }
            if (tag === 'CODE') {
                const code = child.textContent.replace(/`/g, "'");
                if (code) out += '`' + code + '`';
                return;
            }

            let inner = htmlToInline(child);
            if (!inner.trim()) {
                out += inner;
                return;
            }

            const style = child.style || {};
            const weight = style.fontWeight;
            if (tag === 'B' || tag === 'STRONG' || weight === 'bold' || Number(weight) >= 600) inner = wrapMark(inner, '**');
            if (tag === 'I' || tag === 'EM' || style.fontStyle === 'italic') inner = wrapMark(inner, '*');
            if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') inner = wrapMark(inner, '~~');
            if (tag === 'A' && safeHref(child.getAttribute('href'))) {
                const href = child.getAttribute('href').replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20');
                inner = '[' + inner + '](' + href + ')';
            }
            out += inner;
        });

        return out;
    }

    /** A paragraph whose text starts like Markdown block syntax gets escaped so it stays a paragraph. */
    function escapeBlockStart(text) {
        if (/^\d+[.)](\s|$)/.test(text)) return text.replace(/^(\d+)([.)])/, '$1\\$2');
        if (/^(#{1,6}(\s|$)|[-+](\s|$)|>|~~~|-{3,}\s*$)/.test(text)) return '\\' + text;
        return text;
    }

    // ---------------------------------------------------------------------------------------------
    // Block-level Markdown parsing
    // ---------------------------------------------------------------------------------------------

    /** Markdown -> [{type, md|text, checked}] */
    function parseMarkdown(md) {
        const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
        const blocks = [];
        let para = null;
        const flush = () => {
            if (para !== null) blocks.push({ type: 'p', md: para });
            para = null;
        };

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            let m;

            if ((m = line.match(/^\s*(```|~~~)\s*([\w+#.-]*)\s*$/))) {
                flush();
                const code = [];
                i++;
                while (i < lines.length && !lines[i].trim().startsWith(m[1])) code.push(lines[i++]);
                blocks.push({ type: 'code', text: code.join('\n'), lang: m[2] });
                continue;
            }
            if (!line.trim()) { flush(); continue; }
            if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/))) { flush(); blocks.push({ type: 'h' + Math.min(m[1].length, 3), md: m[2] }); continue; }
            if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); blocks.push({ type: 'hr' }); continue; }
            if ((m = line.match(/^\s*[-*+]\s+\[([ xX])\](?:\s+(.*))?$/))) { flush(); blocks.push({ type: 'todo', checked: m[1] !== ' ', md: m[2] || '' }); continue; }
            if ((m = line.match(/^\s*[-*+](?:\s+(.*))?$/))) { flush(); blocks.push({ type: 'ul', md: m[1] || '' }); continue; }
            if ((m = line.match(/^\s*\d{1,9}[.)](?:\s+(.*))?$/))) { flush(); blocks.push({ type: 'ol', md: m[1] || '' }); continue; }
            if ((m = line.match(/^\s{0,3}>\s?(.*)$/))) { flush(); blocks.push({ type: 'quote', md: m[1] }); continue; }

            para = para === null ? line.trim() : para + ' ' + line.trim();
        }
        flush();

        return blocks;
    }

    // ---------------------------------------------------------------------------------------------
    // Caret helpers (work for contenteditable blocks and the <textarea> used by code blocks)
    // ---------------------------------------------------------------------------------------------

    const isTextarea = (el) => el && el.tagName === 'TEXTAREA';
    const textOf = (el) => (isTextarea(el) ? el.value : el.textContent);

    function caretOffset(el) {
        if (isTextarea(el)) return el.selectionStart;
        const sel = getSelection();
        if (!sel.rangeCount) return -1;
        const range = sel.getRangeAt(0);
        if (!el.contains(range.startContainer)) return -1;
        const pre = document.createRange();
        pre.selectNodeContents(el);
        pre.setEnd(range.startContainer, range.startOffset);
        return pre.toString().length;
    }

    function selectionCollapsed(el) {
        if (isTextarea(el)) return el.selectionStart === el.selectionEnd;
        const sel = getSelection();
        return sel.rangeCount > 0 && sel.isCollapsed;
    }

    /** Text position -> DOM position inside a contenteditable element. */
    function pointAt(el, offset) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let remaining = offset;
        let node;
        while ((node = walker.nextNode())) {
            if (remaining <= node.length) return { node, offset: remaining };
            remaining -= node.length;
        }
        return { node: el, offset: el.childNodes.length };
    }

    function setCaret(el, offset) {
        el.focus({ preventScroll: false });
        if (isTextarea(el)) {
            const pos = offset === 'end' ? el.value.length : Math.min(offset, el.value.length);
            el.setSelectionRange(pos, pos);
            return;
        }
        const range = document.createRange();
        if (offset === 'end') {
            range.selectNodeContents(el);
            range.collapse(false);
        } else {
            const p = pointAt(el, offset);
            range.setStart(p.node, p.offset);
            range.collapse(true);
        }
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }

    function selectText(el, start, end) {
        const a = pointAt(el, start);
        const b = pointAt(el, end);
        const range = document.createRange();
        range.setStart(a.node, a.offset);
        range.setEnd(b.node, b.offset);
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        return range;
    }

    function caretRect() {
        const sel = getSelection();
        if (!sel.rangeCount) return null;
        const range = sel.getRangeAt(0).cloneRange();
        range.collapse(true);
        const rect = range.getClientRects()[0];
        return rect && (rect.width || rect.height) ? rect : null;
    }

    function lineHeight(el) {
        return parseFloat(getComputedStyle(el).lineHeight) || 24;
    }

    function onFirstLine(el) {
        if (isTextarea(el)) return !el.value.slice(0, el.selectionStart).includes('\n');
        const rect = caretRect();
        if (!rect) return caretOffset(el) <= 0;
        return rect.top - el.getBoundingClientRect().top < lineHeight(el) * 0.8;
    }

    function onLastLine(el) {
        if (isTextarea(el)) return !el.value.slice(el.selectionEnd).includes('\n');
        const rect = caretRect();
        if (!rect) return caretOffset(el) >= el.textContent.length;
        return el.getBoundingClientRect().bottom - rect.bottom < lineHeight(el) * 0.8;
    }

    /** Remove leftovers such as <br> or empty <b></b> so the :empty placeholder shows. */
    function tidy(el) {
        if (!isTextarea(el) && el.textContent === '' && !el.querySelector('img')) el.innerHTML = '';
    }

    function autosize(textarea) {
        textarea.style.height = 'auto';
        textarea.style.height = textarea.scrollHeight + 'px';
    }

    // ---------------------------------------------------------------------------------------------
    // The editor
    // ---------------------------------------------------------------------------------------------

    function NoteEditor(root, options = {}) {
        const onChange = options.onChange || (() => {});
        const onExitTop = options.onExitTop || (() => {});
        const slashMenu = options.slashMenu;
        let toolbar = null;
        let slash = null; // { block, start, index, items }
        let dragBlock = null;

        root.classList.add('editor');

        const changed = () => onChange();
        const blocks = () => [...root.children].filter((n) => n.classList.contains('block'));
        const contentOf = (block) => block && block.querySelector('.block-content');
        const blockOf = (node) => node && (node.nodeType === 1 ? node : node.parentElement)?.closest('.block');

        // ---- building blocks -----------------------------------------------------------------

        function makeBlock(type, data = {}) {
            const block = document.createElement('div');
            block.className = 'block';
            block.dataset.type = type;

            const handle = document.createElement('div');
            handle.className = 'block-handle';
            handle.contentEditable = 'false';
            handle.innerHTML = '<button type="button" class="bh-add" tabindex="-1" title="Click to add a block below">+</button>'
                + '<span class="bh-drag" draggable="true" title="Drag to move">⋮⋮</span>';
            block.appendChild(handle);

            if (type === 'hr') {
                const hr = document.createElement('div');
                hr.className = 'block-hr';
                hr.tabIndex = 0;
                hr.innerHTML = '<hr>';
                block.appendChild(hr);
                return block;
            }

            if (type === 'todo') {
                const box = document.createElement('input');
                box.type = 'checkbox';
                box.className = 'block-check';
                box.tabIndex = -1;
                box.setAttribute('aria-label', 'Done');
                box.checked = !!data.checked;
                block.classList.toggle('checked', box.checked);
                block.appendChild(box);
            }

            let content;
            if (type === 'code') {
                content = document.createElement('textarea');
                content.spellcheck = false;
                content.rows = 1;
                content.value = data.text || '';
                content.setAttribute('aria-label', 'Code');
                requestAnimationFrame(() => autosize(content));
            } else {
                content = document.createElement('div');
                content.contentEditable = 'true';
                content.innerHTML = data.html || '';
            }
            content.className = 'block-content';
            content.dataset.placeholder = PLACEHOLDERS[type] || '';
            block.appendChild(content);

            return block;
        }

        function blockFromParsed(item) {
            if (item.type === 'code') return makeBlock('code', { text: item.text });
            if (item.type === 'hr') return makeBlock('hr');
            return makeBlock(item.type, { html: inlineToHtml(item.md), checked: item.checked });
        }

        /** Change a block's type, keeping its text. */
        function setType(block, type) {
            const content = contentOf(block);
            const old = block.dataset.type;
            let data = {};
            if (type === 'code') data.text = content ? textOf(content) : '';
            else if (old === 'code') data.html = escHtml(content.value);
            else if (content) data.html = content.innerHTML;

            const next = makeBlock(type, data);
            block.replaceWith(next);
            changed();
            return next;
        }

        function insertAfter(block, type, data) {
            const next = makeBlock(type, data);
            if (block) block.after(next);
            else root.appendChild(next);
            return next;
        }

        function focusBlock(block, where = 'end') {
            if (!block) return;
            const content = contentOf(block);
            if (content) setCaret(content, where);
            else block.querySelector('.block-hr')?.focus();
        }

        /** Insert a divider, then put the caret in the block after it (creating one if needed). */
        function insertDivider(block, replace) {
            const hr = makeBlock('hr');
            if (replace) block.replaceWith(hr);
            else block.after(hr);
            let next = hr.nextElementSibling;
            if (!next || next.dataset.type === 'hr') next = insertAfter(hr, 'p');
            focusBlock(next, 0);
            changed();
        }

        // ---- public: load / save -------------------------------------------------------------

        function setMarkdown(md) {
            closeSlash();
            root.innerHTML = '';
            const parsed = parseMarkdown(md);
            if (!parsed.length) parsed.push({ type: 'p', md: '' });
            parsed.forEach((item) => root.appendChild(blockFromParsed(item)));
        }

        function getMarkdown() {
            const out = [];
            let prevType = null;
            let number = 0;

            blocks().forEach((block) => {
                const type = block.dataset.type;
                const content = contentOf(block);
                let text = '';
                let line = null;

                if (type === 'hr') line = '---';
                else if (type === 'code') line = '```\n' + content.value.replace(/\n+$/, '') + '\n```';
                else {
                    text = htmlToInline(content).replace(/\s+/g, ' ').trim();
                    switch (type) {
                        case 'h1': case 'h2': case 'h3':
                            line = text ? '#'.repeat(Number(type[1])) + ' ' + text : null;
                            break;
                        case 'ul': line = '- ' + text; break;
                        case 'ol':
                            number = prevType === 'ol' ? number + 1 : 1;
                            line = number + '. ' + text;
                            break;
                        case 'todo': line = '- [' + (block.querySelector('.block-check').checked ? 'x' : ' ') + '] ' + text; break;
                        case 'quote': line = '> ' + text; break;
                        default: line = text ? escapeBlockStart(text) : null;
                    }
                }

                if (line !== null) {
                    const family = (t) => (t === 'ul' || t === 'todo' ? 'bullet' : t === 'ol' ? 'ol' : null);
                    const tight = out.length && family(type) && family(type) === family(prevType);
                    if (out.length) out.push(tight ? '\n' : '\n\n');
                    out.push(line);
                }
                prevType = line === null ? 'p' : type;
            });

            return out.join('');
        }

        // ---- keyboard ------------------------------------------------------------------------

        function splitBlock(block) {
            const content = contentOf(block);
            const type = block.dataset.type;
            const nextType = LIST_TYPES.includes(type) ? type : 'p';

            // Enter at the very start of a non-empty block: open an empty block above, like Notion.
            if (caretOffset(content) === 0 && textOf(content) !== '' && selectionCollapsed(content)) {
                const above = makeBlock(type === 'quote' || type.startsWith('h') ? 'p' : nextType);
                block.before(above);
                changed();
                return;
            }

            const sel = getSelection();
            const range = sel.getRangeAt(0);
            range.deleteContents();
            const tail = document.createRange();
            tail.setStart(range.startContainer, range.startOffset);
            tail.setEnd(content, content.childNodes.length);
            const fragment = tail.extractContents();

            const next = insertAfter(block, nextType);
            contentOf(next).appendChild(fragment);
            tidy(content);
            tidy(contentOf(next));
            setCaret(contentOf(next), 0);
            changed();
        }

        /** Backspace at the start of a block. Returns true when handled. */
        function mergeBackward(block) {
            const type = block.dataset.type;
            const content = contentOf(block);

            if (type !== 'p') {
                if (type === 'code' && content.value !== '') return false;
                const p = setType(block, 'p');
                setCaret(contentOf(p), 0);
                return true;
            }

            const prev = block.previousElementSibling;
            if (!prev) return false;

            if (prev.dataset.type === 'hr') {
                prev.remove();
                changed();
                return true;
            }

            const target = contentOf(prev);
            const joinAt = textOf(target).length;
            if (isTextarea(target)) {
                target.value += content.textContent;
                autosize(target);
            } else {
                while (content.firstChild) target.appendChild(content.firstChild);
                target.normalize();
            }
            block.remove();
            setCaret(target, joinAt);
            changed();
            return true;
        }

        /** Delete at the end of a block: pull the next block's text up. */
        function mergeForward(block) {
            const next = block.nextElementSibling;
            if (!next) return false;
            if (next.dataset.type === 'hr') {
                next.remove();
                changed();
                return true;
            }
            const content = contentOf(block);
            const source = contentOf(next);
            if (isTextarea(content) || isTextarea(source)) return false;
            const at = content.textContent.length;
            while (source.firstChild) content.appendChild(source.firstChild);
            content.normalize();
            next.remove();
            setCaret(content, at);
            changed();
            return true;
        }

        function wrapInlineCode() {
            const sel = getSelection();
            if (!sel.rangeCount || sel.isCollapsed) return;
            const range = sel.getRangeAt(0);
            const code = document.createElement('code');
            code.textContent = range.toString();
            range.deleteContents();
            range.insertNode(code);
            range.setStartAfter(code);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
            changed();
        }

        function addLink() {
            const sel = getSelection();
            if (!sel.rangeCount || sel.isCollapsed) return;
            const saved = sel.getRangeAt(0).cloneRange();
            const url = prompt('Link address (https://…)');
            sel.removeAllRanges();
            sel.addRange(saved);
            if (url === null) return;
            if (url.trim() === '') document.execCommand('unlink');
            else if (safeHref(url)) document.execCommand('createLink', false, url.trim());
            changed();
        }

        function format(command) {
            if (command === 'code') wrapInlineCode();
            else if (command === 'link') addLink();
            else {
                document.execCommand(command);
                changed();
            }
            updateToolbar();
        }

        function handleKeydown(event) {
            if (event.isComposing) return;

            // Divider blocks are focusable but not editable.
            const hr = event.target.closest('.block-hr');
            if (hr) {
                const block = hr.parentElement;
                if (event.key === 'Backspace' || event.key === 'Delete') {
                    event.preventDefault();
                    const prev = block.previousElementSibling;
                    const next = block.nextElementSibling;
                    block.remove();
                    focusBlock(prev || next, prev ? 'end' : 0);
                    changed();
                } else if (event.key === 'Enter') {
                    event.preventDefault();
                    focusBlock(insertAfter(block, 'p'), 0);
                    changed();
                } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    block.previousElementSibling ? focusBlock(block.previousElementSibling, 'end') : onExitTop();
                } else if (event.key === 'ArrowDown' && block.nextElementSibling) {
                    event.preventDefault();
                    focusBlock(block.nextElementSibling, 0);
                }
                return;
            }

            const content = event.target.closest('.block-content');
            if (!content) return;
            const block = content.closest('.block');
            const type = block.dataset.type;
            const mod = event.metaKey || event.ctrlKey;

            if (slash && slashKeydown(event)) return;

            // ---- formatting shortcuts (text blocks only)
            if (mod && type !== 'code') {
                const key = event.key.toLowerCase();
                if (key === 'b' || key === 'i') { event.preventDefault(); format(key === 'b' ? 'bold' : 'italic'); return; }
                if (key === 'u') { event.preventDefault(); return; } // no underline in Markdown
                if (key === 'e') { event.preventDefault(); format('code'); return; }
                // ⌘K makes a link from selected text; with nothing selected it falls through to quick search
                if (key === 'k' && !window.getSelection().isCollapsed) { event.preventDefault(); format('link'); return; }
                if (key === 's' && event.shiftKey) { event.preventDefault(); format('strikeThrough'); return; }
            }

            // ---- code block: Enter is a newline, Tab indents, Enter on an empty last line (or Cmd+Enter) leaves the block
            if (type === 'code') {
                if (event.key === 'Tab') {
                    event.preventDefault();
                    content.setRangeText('    ', content.selectionStart, content.selectionEnd, 'end');
                    autosize(content);
                    changed();
                    return;
                }
                if (event.key === 'Enter') {
                    const atEnd = content.selectionStart === content.value.length;
                    if (mod || (atEnd && content.value.endsWith('\n'))) {
                        event.preventDefault();
                        content.value = content.value.replace(/\n+$/, '');
                        autosize(content);
                        focusBlock(insertAfter(block, 'p'), 0);
                        changed();
                    }
                    return;
                }
            }

            if (event.key === 'Enter' && !event.shiftKey && type !== 'code') {
                event.preventDefault();
                const empty = content.textContent === '';
                if (empty && type !== 'p') {
                    // Enter on an empty list item / quote / heading leaves the list, like Notion.
                    setCaret(contentOf(setType(block, 'p')), 0);
                    return;
                }
                splitBlock(block);
                return;
            }
            if (event.key === 'Enter' && event.shiftKey && type !== 'code') {
                event.preventDefault(); // soft line breaks are not kept in Markdown; start a new block instead
                splitBlock(block);
                return;
            }

            if (event.key === 'Backspace' && selectionCollapsed(content) && caretOffset(content) === 0) {
                if (mergeBackward(block)) event.preventDefault();
                return;
            }
            if (event.key === 'Delete' && selectionCollapsed(content) && caretOffset(content) === textOf(content).length) {
                if (mergeForward(block)) event.preventDefault();
                return;
            }

            if (event.key === 'ArrowUp' && !event.shiftKey && onFirstLine(content)) {
                event.preventDefault();
                const prev = block.previousElementSibling;
                prev ? focusBlock(prev, 'end') : onExitTop();
                return;
            }
            if (event.key === 'ArrowDown' && !event.shiftKey && onLastLine(content)) {
                const next = block.nextElementSibling;
                if (next) {
                    event.preventDefault();
                    focusBlock(next, 0);
                }
                return;
            }
            if (event.key === 'ArrowLeft' && selectionCollapsed(content) && caretOffset(content) === 0 && block.previousElementSibling) {
                event.preventDefault();
                focusBlock(block.previousElementSibling, 'end');
                return;
            }
            if (event.key === 'ArrowRight' && selectionCollapsed(content) && caretOffset(content) === textOf(content).length && block.nextElementSibling) {
                event.preventDefault();
                focusBlock(block.nextElementSibling, 0);
                return;
            }
            if (event.key === 'Tab') event.preventDefault(); // keep focus in the editor
        }

        // ---- typing: Markdown shortcuts and the slash menu ---------------------------------

        function handleInput(event) {
            const content = event.target.closest('.block-content');
            if (!content) return;
            const block = content.closest('.block');
            const type = block.dataset.type;

            if (isTextarea(content)) {
                autosize(content);
                changed();
                return;
            }
            tidy(content);

            if (slash) {
                updateSlash();
            } else if (event.inputType === 'insertText' && event.data === '/') {
                const at = caretOffset(content) - 1;
                const before = content.textContent.slice(0, at);
                if (at === 0 || /\s$/.test(before)) openSlash(block, at);
            }

            // Markdown shortcuts typed at the start of a paragraph
            if (type === 'p' && event.inputType === 'insertText') {
                const typed = content.textContent.slice(0, caretOffset(content)).replace(/ /g, ' ');
                const shortcuts = { '# ': 'h1', '## ': 'h2', '### ': 'h3', '- ': 'ul', '* ': 'ul', '+ ': 'ul', '1. ': 'ol', '1) ': 'ol', '[] ': 'todo', '[ ] ': 'todo', '> ': 'quote', '" ': 'quote' };
                const newType = shortcuts[typed] || (typed === '```' ? 'code' : null);

                if (newType) {
                    closeSlash();
                    selectText(content, 0, typed.length).deleteContents();
                    const next = setType(block, newType);
                    setCaret(contentOf(next), 0);
                    return;
                }
                if (typed === '---' && content.textContent.replace(/ /g, ' ').trim() === '---') {
                    insertDivider(block, true);
                    return;
                }
            }

            changed();
        }

        function handlePaste(event) {
            const content = event.target.closest('.block-content');
            if (!content || isTextarea(content)) return;
            event.preventDefault();

            const text = (event.clipboardData || window.clipboardData).getData('text/plain').replace(/\r\n?/g, '\n');
            const lines = text.split('\n');
            if (lines.length === 1) {
                document.execCommand('insertText', false, text);
                return;
            }

            // Multi-line paste: first line goes into this block, the rest becomes new blocks (Markdown understood).
            document.execCommand('insertText', false, lines.shift());
            let last = content.closest('.block');
            parseMarkdown(lines.join('\n')).forEach((item) => {
                const block = blockFromParsed(item);
                last.after(block);
                last = block;
            });
            focusBlock(last, 'end');
            changed();
        }

        // ---- slash menu ----------------------------------------------------------------------

        function openSlash(block, start) {
            if (!slashMenu) return;
            slash = { block, start, index: 0, items: COMMANDS };
            renderSlash();
        }

        function closeSlash() {
            slash = null;
            if (slashMenu) slashMenu.hidden = true;
        }

        function slashQuery() {
            const content = contentOf(slash.block);
            if (!content || !content.isConnected || isTextarea(content)) return null;
            const text = content.textContent;
            const caret = caretOffset(content);
            if (text[slash.start] !== '/' || caret <= slash.start) return null;
            return text.slice(slash.start + 1, caret);
        }

        function updateSlash() {
            const query = slashQuery();
            if (query === null || query.length > 24 || /\s{2}/.test(query)) { closeSlash(); return; }
            const q = query.trim().toLowerCase();
            slash.items = COMMANDS.filter((c) => !q || c.label.toLowerCase().includes(q) || c.keys.includes(q));
            if (!slash.items.length && q.length > 3) { closeSlash(); return; }
            slash.index = Math.min(slash.index, Math.max(slash.items.length - 1, 0));
            renderSlash();
        }

        function renderSlash() {
            const items = slash.items;
            slashMenu.innerHTML = '<div class="menu-title">Basic blocks</div>' + (items.length
                ? items.map((c, i) => `
                    <button type="button" role="option" class="slash-item ${i === slash.index ? 'active' : ''}" data-index="${i}" aria-selected="${i === slash.index}">
                        <span class="slash-icon">${escHtml(c.icon)}</span>
                        <span><strong>${escHtml(c.label)}</strong><small>${escHtml(c.hint)}</small></span>
                    </button>`).join('')
                : '<div class="menu-empty">No results</div>');

            const rect = caretRect() || contentOf(slash.block).getBoundingClientRect();
            slashMenu.hidden = false;
            const height = slashMenu.offsetHeight;
            const below = rect.bottom + 6;
            const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : below;
            slashMenu.style.top = top + 'px';
            slashMenu.style.left = Math.min(rect.left, window.innerWidth - slashMenu.offsetWidth - 8) + 'px';
            slashMenu.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
        }

        function slashKeydown(event) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const n = slash.items.length || 1;
                slash.index = (slash.index + (event.key === 'ArrowDown' ? 1 : n - 1)) % n;
                renderSlash();
                return true;
            }
            if ((event.key === 'Enter' || event.key === 'Tab') && slash.items.length) {
                event.preventDefault();
                applyCommand(slash.items[slash.index]);
                return true;
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                closeSlash();
                return true;
            }
            return false;
        }

        function applyCommand(command) {
            const block = slash.block;
            const content = contentOf(block);
            const end = caretOffset(content);
            selectText(content, slash.start, end).deleteContents();
            tidy(content);
            closeSlash();

            const empty = content.textContent.trim() === '';
            if (command.type === 'hr') {
                insertDivider(block, empty);
                return;
            }
            const target = empty ? setType(block, command.type) : insertAfter(block, command.type);
            focusBlock(target, 0);
            changed();
        }

        if (slashMenu) {
            slashMenu.addEventListener('mousedown', (event) => {
                event.preventDefault(); // keep the caret in the block
                const item = event.target.closest('[data-index]');
                if (item && slash) applyCommand(slash.items[Number(item.dataset.index)]);
            });
        }

        // ---- floating format toolbar ----------------------------------------------------------

        function ensureToolbar() {
            if (toolbar) return toolbar;
            toolbar = document.createElement('div');
            toolbar.className = 'format-bar';
            toolbar.hidden = true;
            toolbar.innerHTML = [
                ['bold', '<b>B</b>', 'Bold (⌘B)'],
                ['italic', '<i>i</i>', 'Italic (⌘I)'],
                ['strikeThrough', '<s>S</s>', 'Strikethrough (⌘⇧S)'],
                ['code', '&lt;/&gt;', 'Inline code (⌘E)'],
                ['link', '🔗', 'Link (⌘K)'],
            ].map(([cmd, label, title]) => `<button type="button" data-cmd="${cmd}" title="${title}">${label}</button>`).join('');
            toolbar.addEventListener('mousedown', (event) => {
                event.preventDefault();
                const button = event.target.closest('[data-cmd]');
                if (button) format(button.dataset.cmd);
            });
            document.body.appendChild(toolbar);
            return toolbar;
        }

        function updateToolbar() {
            const bar = ensureToolbar();
            const sel = getSelection();
            if (!sel.rangeCount || sel.isCollapsed) { bar.hidden = true; return; }
            const range = sel.getRangeAt(0);
            const content = (range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest('.block-content');
            if (!content || !root.contains(content) || isTextarea(content) || !range.toString().trim()) { bar.hidden = true; return; }

            const rect = range.getBoundingClientRect();
            bar.hidden = false;
            bar.style.top = Math.max(8, rect.top - bar.offsetHeight - 8) + 'px';
            bar.style.left = Math.max(8, Math.min(rect.left + rect.width / 2 - bar.offsetWidth / 2, window.innerWidth - bar.offsetWidth - 8)) + 'px';
        }

        document.addEventListener('selectionchange', () => requestAnimationFrame(updateToolbar));

        // ---- mouse: handles, checkboxes, empty space, drag to reorder -----------------------

        root.addEventListener('mousedown', (event) => {
            if (event.target.closest('.bh-add')) event.preventDefault();
        });

        root.addEventListener('click', (event) => {
            const add = event.target.closest('.bh-add');
            if (add) {
                const block = add.closest('.block');
                const next = insertAfter(block, 'p', { html: '/' });
                setCaret(contentOf(next), 'end');
                openSlash(next, 0);
                return;
            }

            if (event.target === root) {
                // Click in the empty area below the blocks: continue in the last empty paragraph or add one.
                const last = blocks().pop();
                if (last && last.dataset.type === 'p' && contentOf(last).textContent === '') focusBlock(last, 0);
                else focusBlock(insertAfter(last, 'p'), 0);
            }
        });

        root.addEventListener('change', (event) => {
            if (!event.target.classList.contains('block-check')) return;
            event.target.closest('.block').classList.toggle('checked', event.target.checked);
            changed();
        });

        root.addEventListener('dragstart', (event) => {
            const handle = event.target.closest && event.target.closest('.bh-drag');
            if (!handle) return;
            dragBlock = handle.closest('.block');
            dragBlock.classList.add('dragging');
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', '');
            event.dataTransfer.setDragImage(dragBlock, 0, 0);
        });

        function clearDropMarks() {
            root.querySelectorAll('.drop-before, .drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'));
        }

        function dropTarget(event) {
            const list = blocks().filter((b) => b !== dragBlock);
            for (const block of list) {
                const rect = block.getBoundingClientRect();
                if (event.clientY < rect.top + rect.height / 2) return { block, before: true };
            }
            return list.length ? { block: list[list.length - 1], before: false } : null;
        }

        root.addEventListener('dragover', (event) => {
            if (!dragBlock) return;
            event.preventDefault();
            clearDropMarks();
            const target = dropTarget(event);
            if (target) target.block.classList.add(target.before ? 'drop-before' : 'drop-after');
        });

        root.addEventListener('drop', (event) => {
            if (!dragBlock) return;
            event.preventDefault();
            const target = dropTarget(event);
            if (target) target.before ? target.block.before(dragBlock) : target.block.after(dragBlock);
            clearDropMarks();
            changed();
        });

        root.addEventListener('dragend', () => {
            if (dragBlock) dragBlock.classList.remove('dragging');
            dragBlock = null;
            clearDropMarks();
        });

        root.addEventListener('keydown', handleKeydown);
        root.addEventListener('input', handleInput);
        root.addEventListener('paste', handlePaste);
        root.addEventListener('focusout', () => setTimeout(() => {
            if (slash && !root.contains(document.activeElement)) closeSlash();
        }, 0));
        window.addEventListener('resize', () => blocks().forEach((b) => b.dataset.type === 'code' && autosize(contentOf(b))));

        return {
            setMarkdown,
            getMarkdown,
            focusStart() {
                const first = blocks()[0];
                if (first) focusBlock(first, 0);
            },
            /** Caret at the end of the last block. */
            focusEnd() {
                const all = blocks();
                if (all.length) focusBlock(all[all.length - 1], 'end');
            },
            /** Put the caret at the top of the page, adding an empty paragraph if the first block is not one. */
            enterFromTitle() {
                const first = blocks()[0];
                if (first && first.dataset.type === 'p' && contentOf(first).textContent === '') {
                    focusBlock(first, 0);
                    return;
                }
                const p = makeBlock('p');
                root.prepend(p);
                focusBlock(p, 0);
            },
        };
    }

    global.NoteEditor = NoteEditor;
    global.NoteEditor.parseMarkdown = parseMarkdown;
    global.NoteEditor.inlineToHtml = inlineToHtml;
})(window);
