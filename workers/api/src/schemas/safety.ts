// Worker copy of backend/src/safety/dto/create-alert.dto.ts.
import { r, type Field, type Schema } from '../http/validate';

const range = (min: number, max: number): Field => ({ rules: [r.isNumber(), r.min(min), r.max(max)] });
export const CreateAlert: Schema = {
  idempotencyKey: { rules: [r.matches(/^[A-Za-z0-9._:-]{12,100}$/)] },
  eventType: { rules: [r.isIn(['manual', 'inactivity', 'cancelled'])] },
  location: { optional: true, nested: { lat: range(-90, 90), lng: range(-180, 180), accuracyMeters: range(0, 10000), capturedAt: { rules: [r.isDateString({ strict: true, strictSeparator: true })] } } },
  // A workout begun on the phone has a local id until it syncs. The alarm still counts, so the id is dropped, not refused.
  workoutSessionId: { optional: true, transform: v => (typeof v === 'string' && v.startsWith('local-') ? undefined : v), rules: [r.matches(/^[a-f\d]{24}$/i)] },
  exerciseId: { optional: true, rules: [r.maxLength(80)] },
  phoneText: { optional: true, rules: [r.isIn(['sent', 'failed', 'unknown'])] },
};
