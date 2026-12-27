// Worker copies of backend/src/workouts/dto/workout.dto.ts, checked against fixtures from the real DTOs.
import { r, type Field, type Schema } from '../http/validate';

const opt = (field: Field): Field => ({ ...field, optional: true });
const text = (max: number, min?: number): Field => ({ rules: [r.isString(), ...(min ? [r.minLength(min)] : []), r.maxLength(max)] });
const int = (min: number, max?: number): Field => ({ rules: [r.isInt(), r.min(min), ...(max === undefined ? [] : [r.max(max)])] });
const num = (min: number, max: number): Field => ({ rules: [r.isNumber(), r.min(min), r.max(max)] });
const strictDate = (): Field => ({ rules: [r.isDateString({ strict: true, strictSeparator: true })] });
const zone = (): Field => ({ rules: [r.isTimeZone()] });
const day = (): Field => ({ rules: [r.isString(), r.matches(/^\d{4}-\d{2}-\d{2}$/)] });
const named = (): Field => ({ rules: [r.isString(), r.matches(/\S/), r.maxLength(120)] });

/** RPE 1–10 in half steps. */
export const RPE_STEPS = Array.from({ length: 19 }, (_, index) => 1 + index / 2);

export const WorkoutExercise: Schema = {
  exerciseId: text(80, 1), name: text(120, 1), equipment: text(80), prescription: opt(text(80)), sets: int(1, 10), trackingPresetId: opt(text(80)),
};
export const SetResult: Schema = {
  form: opt({ nested: {
    full: int(0, 1000), short: int(0, 1000), clean: int(0, 1000),
    flagged: { rules: [r.isArray(), r.arrayMaxSize(60)], nestedEach: true, nested: { rep: int(1, 1000), issues: { rules: [r.isArray(), r.arrayMinSize(1), r.arrayMaxSize(8), r.each(r.isString()), r.each(r.matches(/^[a-z_]{1,30}$/))] } } },
  } }),
  setType: opt({ rules: [r.isIn(['normal', 'warmup', 'drop', 'failure'])] }),
  rpe: opt({ rules: [r.isIn(RPE_STEPS)] }),
  durationSeconds: opt(int(0, 86400)),
  setId: text(100, 1), exerciseId: text(80, 1), setIndex: int(0, 9), reps: int(0, 1000),
  loadKg: opt(num(0, 1000)), loadValue: opt(num(0, 2204.63)),
  loadUnit: opt({ rules: [r.isIn(['kg', 'lbs'])] }),
  barWeightKg: opt(num(0, 100)),
  status: { rules: [r.isIn(['completed', 'skipped'])] },
  source: { rules: [r.isIn(['manual', 'local-video'])] },
  detectedReps: opt(int(0, 1000)),
  side: opt({ rules: [r.isIn(['left', 'right'])] }),
  algorithmVersion: opt(text(40)),
  clipDurationSeconds: opt(num(0, 120)),
  trackingPresetId: opt(text(80)),
};
export const CreateWorkout: Schema = {
  routineName: opt(named()),
  exerciseIds: { rules: [r.isArray(), r.arrayMinSize(1), r.arrayUnique(), r.arrayMaxSize(50), r.each(r.isString()), r.each(r.minLength(1)), r.each(r.maxLength(80))] },
  startedAt: strictDate(),
  requestKey: opt(text(100, 8)),
  origin: opt({ rules: [r.isIn(['planned', 'standalone', 'recorded-set'])] }),
  exercises: opt({ rules: [r.isArray(), r.arrayMaxSize(50)], nested: WorkoutExercise, nestedEach: true }),
  programVersion: opt(text(100)),
  dayIndex: opt(int(0, 6)),
  scheduledDate: opt(day()),
  timezone: opt(zone()),
};
export const PauseWorkout: Schema = { paused: { rules: [r.isBoolean()] }, occurredAt: strictDate(), expectedRevision: opt(int(0)) };
export const SaveSet: Schema = { expectedRevision: int(0), result: { rules: [r.defined()], nested: SetResult } };
const RoutineItem: Schema = {
  name: opt(named()), equipment: opt(text(80)), prescription: opt(text(80)), sets: opt(int(1, 10)),
  exerciseId: text(80, 1), restBetweenSets: int(0, 600), restAfterExercise: int(0, 600),
};
export const UpdateRoutine: Schema = { routineName: opt(named()), expectedRevision: int(0), exercises: { rules: [r.isArray(), r.arrayMinSize(1), r.arrayMaxSize(50)], nested: RoutineItem, nestedEach: true } };
export const CancelWorkout: Schema = { expectedRevision: int(0) };
export const ApplyRecording: Schema = {
  programVersion: text(100, 1), dayIndex: int(0, 6), scheduledDate: day(), timezone: zone(), exerciseId: text(80, 1),
  exercises: { rules: [r.isArray(), r.arrayMinSize(1), r.arrayMaxSize(50)], nested: WorkoutExercise, nestedEach: true },
};
const ExerciseResult: Schema = { exerciseId: text(80, 1), reps: int(0, 1000), loadKg: opt(num(0, 1000)) };
export const CompleteWorkout: Schema = { endedAt: strictDate(), durationSeconds: opt(int(0)), exerciseResults: { rules: [r.isArray(), r.arrayMaxSize(50)], nested: ExerciseResult, nestedEach: true }, expectedRevision: opt(int(0)) };
export const RecordedWorkout: Schema = {
  requestKey: text(100, 8), exercise: { rules: [r.defined()], nested: WorkoutExercise }, result: { rules: [r.defined()], nested: SetResult },
  performedAt: strictDate(), timezone: zone(),
};
