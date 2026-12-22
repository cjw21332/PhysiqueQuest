'use client';
import type { ReactNode } from 'react';
import Sheet from './Sheet';

/** Confirmation dialog; `tone="primary"` is for non-destructive changes such as replacing the weekly plan. */
export default function DeleteConfirmation({ title, description, confirmLabel = 'Delete', busyLabel = 'Deleting…', busy = false, error, tone = 'danger', children, onCancel, onConfirm }: { title: string; description: string; confirmLabel?: string; busyLabel?: string; busy?: boolean; error?: string; tone?: 'danger' | 'primary'; icon?: string; children?: ReactNode; onCancel: () => void; onConfirm: () => void }) {
  return <Sheet title={title} description={description} busy={busy} onClose={onCancel} footer={<>
    <button type="button" className={`pq-button ${tone === 'primary' ? 'is-primary' : 'is-danger'}`} disabled={busy} onClick={onConfirm}>{busy ? busyLabel : confirmLabel}</button>
    <button type="button" className="pq-button" disabled={busy} onClick={onCancel}>Cancel</button>
  </>}>{children}{error && <p className="k-error" role="alert">{error}</p>}</Sheet>;
}
