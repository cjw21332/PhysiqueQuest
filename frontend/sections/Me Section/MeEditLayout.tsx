'use client';
import { ReactNode } from 'react';
import PageBar from '../../components/PageBar';
import { useBackendConnection } from '../../hooks/useBackendConnection';

export default function MeEditLayout({
  title,
  description,
  children,
  onBack,
  onDiscard,
  onSave,
  isDirty,
  isSaving,
  error,
  saveLabel = 'Save changes'
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  onBack: () => void;
  onDiscard: () => void;
  onSave: () => void;
  isDirty: boolean;
  isSaving?: boolean;
  error?: string;
  saveLabel?: string;
}) {
  const connected = useBackendConnection();
  return (
    <section className="k-screen" data-editor={title.toLowerCase().replace(/\s+/g, '-')} aria-label={`Edit ${title}`}>
      <div className="k-scroll"><div className="k-page">
        <PageBar title={title} backLabel="Go back" onBack={onBack} disabled={isSaving}/>
        {!connected && <p className="k-notice" role="status">Offline · saved information is read-only.</p>}
        <fieldset className="f-form k-enter" disabled={isSaving || !connected}>
          {description && <div className="k-note">{description}</div>}
          {children}
          {/* Stable id so a form can point its failing field at this message with aria-describedby. */}
          {error && <p id="me-edit-error" className="k-error" role="alert">{error}</p>}
        </fieldset>
        {connected && <footer className="k-dock">
          {isDirty && <button type="button" className="pq-button" onClick={onDiscard} disabled={isSaving}>Discard</button>}
          <button type="button" className="pq-button is-primary" disabled={!isDirty || isSaving} onClick={onSave}>{isSaving ? 'Saving...' : saveLabel}</button>
        </footer>}
      </div></div>
    </section>
  );
}
