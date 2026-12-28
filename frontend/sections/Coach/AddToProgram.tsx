'use client';
import { useState } from 'react';
import Sheet from '../../components/Sheet';
import { Icon } from '../Home/icons';
import { api, type SavedProgram } from '../../lib/api';
import { trainingContext } from '../../lib/programSuggest';
import { useSavedPrograms } from '../../hooks/useSavedPrograms';
import { blankExercise } from './programModel';
import './library.css';

type Exercise = { exerciseId: string; name: string; targetMuscle: string; equipment: string };

/** Puts one library exercise on a day of a saved program. Offline saves wait in the program queue. */
export default function AddToProgram({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const { programs, loading, error } = useSavedPrograms();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [failed, setFailed] = useState('');
  const add = async (program: SavedProgram, dayId: string, title: string) => {
    setBusy(true); setFailed('');
    try {
      const row = blankExercise(exercise, trainingContext(api.savedProfile() ?? {}, []));
      await api.saveProgram({ ...program, days: program.days.map(day => day.id === dayId ? { ...day, exercises: [...day.exercises, row] } : day) });
      setDone(`Added to ${title} in ${program.name}.`);
    } catch (err) { setFailed(err instanceof Error ? err.message : 'Could not save your program.'); }
    finally { setBusy(false); }
  };
  return <Sheet title="Add to program" busy={busy} onClose={onClose}>
    {done ? <p className="k-notice" role="status">{done}</p>
      : loading && !programs.length ? <span className="k-skel" role="status" aria-label="Loading your programs"/>
      : !programs.length ? <p className="k-empty">{error ? 'Could not load your programs.' : 'No saved programs yet. Create one in Programs first.'}</p>
      : programs.flatMap(program => program.days.map(day => {
        const has = day.exercises.some(row => row.exerciseId === exercise.exerciseId);
        return <button key={`${program.id}:${day.id}`} type="button" className="k-row" disabled={busy || has || day.exercises.length >= 50} onClick={() => void add(program, day.id, day.title)}>
          <span className="k-grow"><strong>{day.title}</strong><small>{program.name} · {day.exercises.length} exercises{has ? ' · already added' : day.exercises.length >= 50 ? ' · day is full' : ''}</small></span><Icon name="plus" size={20}/>
        </button>;
      }))}
    {failed && <p className="k-error" role="alert">{failed}</p>}
  </Sheet>;
}
