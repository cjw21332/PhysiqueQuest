'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from '../sections/Home/icons';
import './sheet.css';

/** Bottom sheet on phones, centred from 760px. A native dialog, so focus stays inside and Escape or Android Back closes it. */
export default function Sheet({ title, subtitle, description, busy = false, onClose, children, footer }: {
  title: string; subtitle?: string; description?: ReactNode; busy?: boolean; onClose: () => void; children?: ReactNode; footer?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId(), descriptionId = useId();
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); if (opener?.isConnected) opener.focus(); };
  }, []);
  const close = () => { if (!busy) onClose(); };
  return <dialog ref={dialog} className="pq-sheet" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
    onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="pq-sheet-body">
      <header className="pq-sheet-head"><div><h2 id={titleId}>{title}</h2>{subtitle && <p className="pq-sheet-subtitle">{subtitle}</p>}</div><button type="button" className="pq-sheet-close" disabled={busy} onClick={close} aria-label="Close"><Icon name="close" size={22}/></button></header>
      <div className="pq-sheet-scroll">{description && <div id={descriptionId} className="pq-sheet-description">{description}</div>}{children}</div>
      {footer && <footer className="pq-sheet-foot">{footer}</footer>}
    </div>
  </dialog>;
}
