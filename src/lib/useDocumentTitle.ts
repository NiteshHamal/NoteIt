import { useEffect } from 'react';

/** Sets the browser tab title: "<title> · NoteIt". */
export function useDocumentTitle(title: string): void {
    useEffect(() => {
        document.title = title ? title + ' · NoteIt' : 'NoteIt';
    }, [title]);
}
