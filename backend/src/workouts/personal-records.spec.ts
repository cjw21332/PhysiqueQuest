import { describe, expect, it } from 'vitest';
import { personalRecordDays, trainingToday } from './personal-records.js';

describe('training today', () => {
  const day = (date: string, sets: [number, number, string?][], status = 'completed') => ({ status, startedAt: `${date}T10:00:00Z`, sets: sets.map(([loadKg, reps, setType]) => ({ exerciseId: 'press', status: 'completed', loadKg, reps, setType })) });
  it('counts working sets in an active session and skips warm-ups', () => {
    expect(trainingToday([day('2026-03-02', [[20, 10, 'warmup'], [40, 8]], 'active')], 'UTC', '2026-03-02')).toEqual({ workingSets: 1, beatBest: false });
  });
  it('awards the bonus for more load or more reps at the same load, never for a first session or a repeat', () => {
    const history = day('2026-03-01', [[40, 8], [45, 5]]);
    expect(trainingToday([history, day('2026-03-02', [[40, 9]])], 'UTC', '2026-03-02').beatBest).toBe(true);
    expect(trainingToday([history, day('2026-03-02', [[47.5, 3]])], 'UTC', '2026-03-02').beatBest).toBe(true);
    expect(trainingToday([history, day('2026-03-02', [[40, 8], [42.5, 5]])], 'UTC', '2026-03-02').beatBest).toBe(false);
    expect(trainingToday([day('2026-03-02', [[60, 5]])], 'UTC', '2026-03-02').beatBest).toBe(false);
    expect(trainingToday([day('2026-03-01', [[0, 10]]), day('2026-03-02', [[0, 12]])], 'UTC', '2026-03-02').beatBest).toBe(true);
  });
  it('ignores cancelled and recorded sessions', () => {
    expect(trainingToday([{ ...day('2026-03-02', [[40, 8]]), status: 'cancelled' }, { ...day('2026-03-02', [[40, 8]]), origin: 'recorded-set' }], 'UTC', '2026-03-02').workingSets).toBe(0);
  });
});

describe('personal record days', () => {
  it('requires improvement over an earlier workout and awards at most one day', () => {
    const session = (day: string, loads: number[]) => ({ userId: 'a', status: 'completed', endedAt: new Date(`${day}T12:00:00Z`), sets: loads.map(loadKg => ({ exerciseId: 'squat', status: 'completed', reps: 5, loadKg })) });
    expect([...personalRecordDays([session('2026-01-01', [20, 40]), session('2026-01-02', [30, 45, 50]), session('2026-01-02', [55])]).get('a')!]).toEqual(['2026-01-02']);
    expect(personalRecordDays([session('2026-01-01', [20, 40])]).size).toBe(0);
  });
});
