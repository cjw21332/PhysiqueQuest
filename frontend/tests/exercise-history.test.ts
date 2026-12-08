import test from 'node:test';
import assert from 'node:assert/strict';
import { exerciseHistory } from '../lib/exerciseHistory.ts';

const set = (exerciseId: string, reps: number, extra = {}) => ({ exerciseId, reps, status: 'completed' as const, ...extra });

test('lists completed working sets of one exercise, newest session first', () => {
  const workouts = [
    { _id: 'old', status: 'completed', startedAt: '2026-12-01T10:00:00Z', sets: [set('bench', 8, { loadValue: 60, loadUnit: 'kg' as const })] },
    { _id: 'new', status: 'completed', startedAt: '2026-12-08T10:00:00Z', sets: [set('bench', 5, { loadKg: 70, setType: 'warmup' }), set('bench', 6, { loadKg: 80 }), set('squat', 5)] },
    { _id: 'live', status: 'active', startedAt: '2026-12-09T10:00:00Z', sets: [set('bench', 3)] },
    { _id: 'other', status: 'completed', startedAt: '2026-12-05T10:00:00Z', sets: [set('squat', 5)] },
  ];
  assert.deepEqual(exerciseHistory(workouts, 'bench'), [
    { id: 'new', date: '2026-12-08T10:00:00Z', sets: ['6 reps @ 80 kg'] },
    { id: 'old', date: '2026-12-01T10:00:00Z', sets: ['8 reps @ 60 kg'] },
  ]);
});

test('timed sets show seconds and skipped sets are left out', () => {
  const workouts = [{ _id: 'w', status: 'completed', startedAt: '2026-12-02T10:00:00Z', sets: [set('plank', 0, { durationSeconds: 45 }), { exerciseId: 'plank', reps: 0, status: 'skipped' as const }] }];
  assert.deepEqual(exerciseHistory(workouts, 'plank')[0].sets, ['45 s']);
});
