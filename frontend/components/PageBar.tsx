'use client';
import type { ReactNode, Ref } from 'react';
import { Icon } from '../sections/Home/icons';

/** Opens the assistant from wherever the user is; CoachChat listens for the event. */
export function AskPhiq() {
  return <button type="button" className="k-text" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event('physiquequest:open-phiq'))}>Ask Phiq</button>;
}

/** Sub-page header: back, title, then the page's own action or Ask Phiq. Pass `children={null}` for neither. */
export default function PageBar({ title, onBack, backLabel = 'Back', disabled, headingRef, children = <AskPhiq/> }: { title: ReactNode; onBack: () => void; backLabel?: string; disabled?: boolean; headingRef?: Ref<HTMLHeadingElement>; children?: ReactNode }) {
  return <header className="k-bar">
    <button type="button" className="k-icon" onClick={onBack} disabled={disabled} aria-label={backLabel}><span className="k-back"><Icon name="arrow" size={20}/></span></button>
    <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h2>
    {children}
  </header>;
}
