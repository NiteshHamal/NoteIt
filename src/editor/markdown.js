/** Markdown <-> editor blocks: inline formatting both ways and block parsing. Notes are stored as Markdown. */

// ---------------------------------------------------------------------------------------------
// Inline Markdown <-> HTML
// ---------------------------------------------------------------------------------------------

export function escHtml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Allow http(s), mailto and relative links; block javascript:, data: and other schemes. */
export function safeHref(url) {
    const value = String(url || '').trim();
    if (!value) return null;
    if (/^(https?:|mailto:)/i.test(value)) return value;
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
    return value;
}

/** Inline Markdown (bold, italic, strike, code, links) -> safe HTML for a block. */
export function inlineToHtml(md) {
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
export function htmlToInline(node) {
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
export function escapeBlockStart(text) {
    if (/^\d+[.)](\s|$)/.test(text)) return text.replace(/^(\d+)([.)])/, '$1\\$2');
    if (/^(#{1,6}(\s|$)|[-+](\s|$)|>|~~~|-{3,}\s*$)/.test(text)) return '\\' + text;
    return text;
}

// ---------------------------------------------------------------------------------------------
// Block-level Markdown parsing
// ---------------------------------------------------------------------------------------------

/** Markdown -> [{type, md|text, checked}] */
export function parseMarkdown(md) {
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
