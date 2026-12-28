'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Home/icons';

/** The one step between choosing a photo and sending it: nothing leaves the device before Analyse. */
export default function PhotoConfirmation({ file, label = false, onCancel, onConfirm }: { file: File; label?: boolean; onCancel: () => void; onConfirm: (description: string) => void }) {
  const [description, setDescription] = useState('');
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
    {!label && <label className="k-field"><span className="k-label">Food description (optional)</span><textarea className="k-input sn-describe-field" rows={2} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} placeholder="e.g. 1 cup rice, fried egg"/></label>}
    <p id="photo-confirmation-description">{label ? 'Your photo is sent to our AI service to read the label.' : 'Your photo is sent to our AI service to identify the food.'}</p>
    <button type="button" className="pq-button is-primary" onClick={() => onConfirm(description.trim())}><Icon name="scan" size={18}/> {label ? 'Read label' : 'Analyse'}</button>
    <button type="button" className="pq-button" onClick={onCancel}>Cancel</button>
  </dialog>;
}
