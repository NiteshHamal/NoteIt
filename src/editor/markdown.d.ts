export function escHtml(text: string): string;
export function safeHref(url: string | null | undefined): string | null;
export function inlineToHtml(markdown: string): string;
export function htmlToInline(node: Node): string;
export function escapeBlockStart(text: string): string;
export function parseMarkdown(markdown: string): Array<{ type: string; [key: string]: unknown }>;
