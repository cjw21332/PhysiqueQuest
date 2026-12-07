'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Home/icons';

/** Rename dialog for a workout or one of its exercises. Replacing an exercise uses ExercisePicker. */
export default function WorkoutEditor({ title, initialName, busy, error, onSave, onClose }: {
  title: string; initialName: string; busy: boolean; error: string;
  onSave: (name: string) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initialName);
  useEffect(() => { const opener = document.activeElement as HTMLElement; dialog.current?.showModal(); return () => { dialog.current?.close(); opener?.focus(); }; }, []);
  return <dialog ref={dialog} className="workout-editor" aria-labelledby="workout-editor-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id="workout-editor-title">{title}</h2><button type="button" disabled={busy} onClick={onClose} aria-label="Close editor"><Icon name="close" size={20}/></button></header>
    <form onSubmit={event => { event.preventDefault(); if (name.trim()) onSave(name.trim()); }}><label>Name<input autoFocus maxLength={120} required value={name} onChange={event => setName(event.target.value)} /></label><button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save name'}</button></form>
    {error && <p role="alert">{error}</p>}
  </dialog>;
}
