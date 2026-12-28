'use client';
import type { ReactNode, Ref } from 'react';
import { Icon } from '../sections/Home/icons';

/** Opens the assistant from wherever the user is; CoachChat listens for the event. The app tour points at .td-ask. */
export function AskPhiq() {
  return <button type="button" className="k-icon td-ask" aria-label="Ask Phiq" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event('physiquequest:open-phiq'))}><Icon name="chat"/></button>;
}

/** Sub-page header: back arrow, centred title, then the page's own action if it has one. `progress` (0 to 100) shows a bar in place of the title. */
export default function PageBar({ title, onBack, backLabel = 'Back', disabled, headingRef, progress, children }: { title?: ReactNode; onBack?: () => void; backLabel?: string; disabled?: boolean; headingRef?: Ref<HTMLHeadingElement>; progress?: { value: number; label: string }; children?: ReactNode }) {
  return <header className="k-bar">
    {onBack ? <button type="button" className="k-icon" onClick={onBack} disabled={disabled} aria-label={backLabel}><Icon name="arrow-left"/></button> : <span/>}
    {progress ? <span className="k-track" role="progressbar" aria-label={progress.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.value)}><span style={{ width: `${progress.value}%` }}/></span>
      : title ? <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h2> : <span/>}
    {children ?? <span/>}
  </header>;
}
