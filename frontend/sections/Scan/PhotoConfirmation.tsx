'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Home/icons';

export default function PhotoConfirmation({ file, onCancel, onConfirm }: { file: File; onCancel: () => void; onConfirm: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    dialog?.showModal();
    return () => {
      dialog?.close();
      URL.revokeObjectURL(url);
      if (opener?.isConnected && !opener.classList.contains('visually-hidden')) opener.focus();
      else document.querySelector<HTMLButtonElement>('.sn-photo-tile')?.focus();
    };
  }, [file]);

  return <dialog ref={dialogRef} className="sn-dialog" aria-labelledby="photo-confirmation-title" aria-describedby="photo-confirmation-description" onCancel={event => { event.preventDefault(); onCancel(); }}>
    <div className="sn-dialog-head">
      <h2 id="photo-confirmation-title">Ready to scan?</h2>
      <button type="button" className="k-icon" onClick={onCancel} aria-label="Close photo confirmation"><Icon name="close" size={20}/></button>
    </div>
    <div className="sn-preview">
      {previewUrl && !previewFailed ? <img src={previewUrl} alt="Selected meal photo" width={640} height={360} onError={() => setPreviewFailed(true)}/> : <><Icon name="image" size={28}/><span>Photo selected</span></>}
    </div>
    <p id="photo-confirmation-description">Your photo is sent to our AI service to identify the food.</p>
    <button type="button" className="pq-button is-primary" onClick={onConfirm} autoFocus><Icon name="scan" size={18}/> Confirm and analyse</button>
    <button type="button" className="pq-button" onClick={onCancel}>Cancel</button>
  </dialog>;
}
