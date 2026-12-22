'use client';

import Sheet from './Sheet';

export default function OutcomeDialog({ title, message, onClose, actionLabel = 'Done', actionDisabled = false, onAction, secondaryLabel, onSecondary }: { kind: 'success' | 'error' | 'info'; title: string; message: string; onClose: () => void; actionLabel?: string; actionDisabled?: boolean; onAction?: () => void; secondaryLabel?: string; onSecondary?: () => void }) {
  return <Sheet title={title} description={message} onClose={onClose} footer={<>
    <button type="button" className="pq-button is-primary" disabled={actionDisabled} onClick={onAction ?? onClose}>{actionLabel}</button>
    {secondaryLabel && onSecondary && <button type="button" className="pq-button" onClick={onSecondary}>{secondaryLabel}</button>}
  </>}/>;
}
