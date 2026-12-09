/** The "?" sheet: every shortcut registered on the current page, grouped. */
import { useUi } from '../context/UiContext';
import { useShortcutList } from '../lib/shortcuts';
import { Keys } from './Bits';
import { Dialog } from './Dialog';
import { X } from './icons';

export function ShortcutSheet() {
    const { shortcutsOpen, setShortcutsOpen } = useUi();
    const shortcuts = useShortcutList();
    const groups = [...new Set(shortcuts.map((s) => s.group ?? 'This page'))];
    const close = () => setShortcutsOpen(false);

    return (
        <Dialog open={shortcutsOpen} onClose={close} className="modal shortcut-sheet" label="Keyboard shortcuts">
            <div className="modal-head">
                <strong>Keyboard shortcuts</strong>
                <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X /></button>
            </div>
            <div className="shortcut-groups">
                {groups.map((group) => (
                    <section key={group}>
                        <h3>{group}</h3>
                        <dl>
                            {shortcuts.filter((s) => (s.group ?? 'This page') === group).map((s) => (
                                <div key={s.keys + s.label}>
                                    <dt>{s.label}</dt>
                                    <dd><Keys keys={s.keys} /></dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                ))}
            </div>
        </Dialog>
    );
}
