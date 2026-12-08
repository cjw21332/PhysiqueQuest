'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Home/icons';

const NAME_LIMIT = 120;

/** Rename sheet for a workout or one of its exercises, styled like the set keypad. Replacing an exercise uses ExercisePicker. */
export default function WorkoutEditor({ title, label, hint, initialName, busy, error, onSave, onClose }: {
  title: string; label: string; hint: string; initialName: string; busy: boolean; error: string;
  onSave: (name: string) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement;
    dialog.current?.showModal();
    input.current?.select();
    return () => { dialog.current?.close(); opener?.focus(); };
  }, []);
  const trimmed = name.trim();
  const close = () => { if (!busy) onClose(); };
  return <dialog ref={dialog} className="workout-editor" aria-labelledby="workout-editor-title" aria-describedby="workout-editor-hint"
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <span className="keypad-grip" aria-hidden="true"/>
    <header>
      <div><h2 id="workout-editor-title">{title}</h2><p id="workout-editor-hint">{hint}</p></div>
      <button type="button" className="workout-editor-close" disabled={busy} onClick={close} aria-label="Close editor"><Icon name="close" size={20}/></button>
    </header>
    <form onSubmit={event => { event.preventDefault(); if (!trimmed) return; if (trimmed === initialName.trim()) onClose(); else onSave(trimmed); }}>
      <label htmlFor="workout-editor-name">{label}</label>
      <div className="workout-editor-field">
        <input ref={input} id="workout-editor-name" maxLength={NAME_LIMIT} required value={name} disabled={busy} onChange={event => setName(event.target.value)} enterKeyHint="done" autoComplete="off"/>
        {name && !busy && <button type="button" className="workout-editor-clear" onClick={() => { setName(''); input.current?.focus(); }} aria-label="Clear text"><Icon name="close" size={16}/></button>}
      </div>
      <small className="workout-editor-count" aria-live="polite">{name.length}/{NAME_LIMIT}</small>
      {error && <p className="workout-editor-error" role="alert">{error}</p>}
      <div className="workout-editor-actions">
        <button type="button" className="workout-editor-cancel" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="workout-editor-save" disabled={busy || !trimmed}>{busy ? 'Saving…' : 'Save name'}</button>
      </div>
    </form>
  </dialog>;
}
