'use client';
import { Icon } from '../sections/Home/icons';
import './app-notice.css';

/** One quiet row above the page for news and offers, in place of a pop-up that opens by itself. */
export default function AppNotice({ text, onOpen, onClose, closeLabel }: { text: string; onOpen: () => void; onClose: () => void; closeLabel: string }) {
  return <div className="app-notice">
    <button type="button" className="app-notice-open" onClick={onOpen}><span>{text}</span><Icon name="chevron-right" size={18}/></button>
    <button type="button" className="app-notice-close" onClick={onClose} aria-label={closeLabel}><Icon name="close" size={18}/></button>
  </div>;
}
