import { describe, expect, it } from 'vitest';
import { inlineToHtml, parseMarkdown, safeHref } from './markdown.js';

describe('parseMarkdown', () => {
    it('turns Markdown into editor blocks', () => {
        const blocks = parseMarkdown('# Title\n\nSome *text*\n\n- one\n1. two\n- [x] done\n- [ ] open\n> quote\n---\n```js\nconst a = 1;\n```');
        expect(blocks.map((b) => b.type)).toEqual(['h1', 'p', 'ul', 'ol', 'todo', 'todo', 'quote', 'hr', 'code']);
        expect(blocks[4]).toMatchObject({ type: 'todo', checked: true });
        expect(blocks[5]).toMatchObject({ type: 'todo', checked: false });
        expect(blocks[8]).toMatchObject({ type: 'code', text: 'const a = 1;', lang: 'js' });
    });

    it('joins wrapped lines into one paragraph', () => {
        expect(parseMarkdown('first line\nsecond line')).toEqual([{ type: 'p', md: 'first line second line' }]);
    });
});

describe('inline Markdown', () => {
    it('renders formatting as HTML and escapes the rest', () => {
        const html = inlineToHtml('**bold** _it_ `code` <script>');
        expect(html).toContain('<b>bold</b>');
        expect(html).toContain('<i>it</i>');
        expect(html).toContain('<code>code</code>');
        expect(html).toContain('&lt;script&gt;');
        expect(html).not.toContain('<script>');
    });

    it('blocks unsafe link schemes', () => {
        expect(safeHref('javascript:alert(1)')).toBeNull();
        expect(safeHref('data:text/html,x')).toBeNull();
        expect(safeHref('https://example.com')).toBe('https://example.com');
        expect(safeHref('/notes/3')).toBe('/notes/3');
    });
});
