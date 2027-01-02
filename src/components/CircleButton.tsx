import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';

/**
 * The orange circle at the bottom right of a page that makes something (founder, 2 Jan 2027; it replaced Add in the menu). One job a page,
 * never a list to choose from, and no other button on that page does the same. `words`: its name is written on it, while the page is empty.
 * An album draws its own with the same look (`.circle-look`), because choosing photos needs a file field.
 */
export function CircleButton({ label, words, onClick }: { label: string; words?: boolean; onClick: () => void }) {
  // On the body: a page slides in, and would carry it along.
  return createPortal(<button type="button" className={`circle-button circle-look ${words ? 'circle-words' : ''}`} aria-label={label} onClick={onClick}><Plus size={28} aria-hidden />{words && <span>{label}</span>}</button>, document.body);
}
