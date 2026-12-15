// Coach request schemas. Each block between markers is a verbatim copy of the named backend file
// (test/coach-validation.test.ts fails if one drifts), so verdicts and parsed output match Render's zod exactly.
import { z } from 'zod';

// --- verbatim: saved-program.schema.ts
const exercise = z.object({
  exerciseId: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(120),
  targetMuscle: z.string().max(120),
  equipment: z.string().max(120),
  sets: z.number().int().min(1).max(10),
  reps: z.string().trim().max(20).optional(),
  weight: z.number().min(0).max(1000).optional(),
  // Set when the weight is plates added to a bar ("Bar + 25 kg"); the bar itself is not included.
  loadBase: z.string().trim().min(1).max(30).optional(),
  unit: z.enum(['kg', 'lbs']),
  restSets: z.number().int().min(0).max(600),
  restNext: z.number().int().min(0).max(600),
}).strict();
const day = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  title: z.string().trim().min(1).max(60),
  weekday: z.number().int().min(0).max(6).optional(),
  exercises: z.array(exercise).max(100),
}).strict();
export const savedProgramSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().trim().min(1).max(60),
  notes: z.string().trim().max(500).optional(),
  source: z.enum(['custom', 'split', 'athlete']),
  templateId: z.string().max(64).optional(),
  days: z.array(day).min(1).max(7),
}).strict().refine(value => value.days.some(item => item.exercises.length > 0), 'Add at least one exercise.');
export type SavedProgramInput = z.infer<typeof savedProgramSchema>;
export const MAX_SAVED_PROGRAMS = 30;
// --- end

// --- verbatim: personal-exercise.schema.ts
export const personalExerciseSchema = z.object({
  _id: z.string().regex(/^personal-[A-Za-z0-9_-]{1,80}$/),
  name: z.string().trim().min(1).max(120),
  targetMuscle: z.string().trim().min(1).max(60),
  equipment: z.string().trim().min(1).max(60),
  pose: z.literal('missing'),
}).strict();
export type PersonalExerciseInput = z.infer<typeof personalExerciseSchema>;
export const MAX_PERSONAL_EXERCISES = 200;
// --- end

// --- verbatim: coach.service.ts
const exerciseSchema = z.object({ exerciseId: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(120), group: z.string().max(120), targetMuscle: z.string().max(120), equipment: z.string().max(120), tracking: z.enum(['Manual', 'AI tracked']), prescription: z.string().max(80).optional(), restBetweenSets: z.number().int().min(0).max(600).optional(), restAfterExercise: z.number().int().min(0).max(600).optional() }).strict();
const programVersion = z.string().regex(/^[a-f0-9]{64}$/);
const dayFields = { dayIndex: z.number().int().min(0).max(6), title: z.string().trim().min(1).max(80), exercises: z.array(exerciseSchema).max(50) };
const uniqueExercises = (day: { exercises: { exerciseId: string }[] }) => new Set(day.exercises.map(item => item.exerciseId)).size === day.exercises.length;
const dayUpdateSchema = z.object({ programVersion, ...dayFields }).strict().refine(uniqueExercises, 'Exercises must be unique');
// Replaces the whole week in one write: listed days become these sessions, every other day becomes a rest day.
const weekUpdateSchema = z.object({ programVersion, days: z.array(z.object(dayFields).strict().refine(uniqueExercises, 'Exercises must be unique')).min(1).max(7) }).strict()
  .refine(value => new Set(value.days.map(day => day.dayIndex)).size === value.days.length, 'Days must be unique');
type DayUpdate = z.infer<typeof dayUpdateSchema>;
// --- end

export { dayUpdateSchema, weekUpdateSchema, type DayUpdate };
