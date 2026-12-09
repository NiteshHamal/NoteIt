/** Types for the framework-free block editor in editor.js. */
export interface NoteEditorOptions {
    /** Element the "/" command menu is rendered into (positioned with fixed coordinates). */
    slashMenu: HTMLElement;
    /** Called after every change to the content. */
    onChange?: () => void;
    /** Called when the caret leaves the first block upwards (to move into the page title). */
    onExitTop?: () => void;
}

export interface NoteEditorInstance {
    setMarkdown(markdown: string): void;
    getMarkdown(): string;
    focusStart(): void;
    focusEnd(): void;
    enterFromTitle(): void;
    destroy(): void;
}

export function NoteEditor(root: HTMLElement, options: NoteEditorOptions): NoteEditorInstance;

export { parseMarkdown, inlineToHtml } from './markdown.js';
