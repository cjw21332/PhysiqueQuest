'use client';

import { useState } from 'react';
import Sheet from './Sheet';

interface LogoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}

export default function LogoutModal({ isOpen, onClose, onConfirm }: LogoutModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = async () => {
    setBusy(true); setError('');
    try { await onConfirm(); }
    catch { setError('Could not log out. Check your connection and retry.'); }
    finally { setBusy(false); }
  };
  if (!isOpen) return null;

  return <Sheet title="Log out of PhysiqueQuest?" description="Your plan, streak and history stay saved. Inactivity monitoring stops on this device until you log back in." busy={busy} onClose={onClose} footer={<>
    <button type="button" className="pq-button is-danger" onClick={() => void confirm()} disabled={busy}>{busy ? 'Logging out…' : 'Log out'}</button>
    <button type="button" className="pq-button" onClick={onClose} disabled={busy}>Cancel</button>
  </>}>{error && <p className="k-error" role="alert">{error}</p>}</Sheet>;
}
