/** Caret and selection helpers for contenteditable blocks and code textareas. */

// ---------------------------------------------------------------------------------------------
// Caret helpers (work for contenteditable blocks and the <textarea> used by code blocks)
// ---------------------------------------------------------------------------------------------

export const isTextarea = (el) => el && el.tagName === 'TEXTAREA';
export const textOf = (el) => (isTextarea(el) ? el.value : el.textContent);

export function caretOffset(el) {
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

export function selectionCollapsed(el) {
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

export function setCaret(el, offset) {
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

export function selectText(el, start, end) {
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

export function caretRect() {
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

export function onFirstLine(el) {
    if (isTextarea(el)) return !el.value.slice(0, el.selectionStart).includes('\n');
    const rect = caretRect();
    if (!rect) return caretOffset(el) <= 0;
    return rect.top - el.getBoundingClientRect().top < lineHeight(el) * 0.8;
}

export function onLastLine(el) {
    if (isTextarea(el)) return !el.value.slice(el.selectionEnd).includes('\n');
    const rect = caretRect();
    if (!rect) return caretOffset(el) >= el.textContent.length;
    return el.getBoundingClientRect().bottom - rect.bottom < lineHeight(el) * 0.8;
}

/** Remove leftovers such as <br> or empty <b></b> so the :empty placeholder shows. */
export function tidy(el) {
    if (!isTextarea(el) && el.textContent === '' && !el.querySelector('img')) el.innerHTML = '';
}

export function autosize(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = textarea.scrollHeight + 'px';
}
