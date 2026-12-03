import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

export const SESSION_FEEDBACK_TAGS = ['great_session', 'right_length', 'too_long', 'too_short', 'too_hard', 'too_easy', 'low_energy', 'needs_variety', 'unclear_instructions'] as const;

/** One overall rating per workout session (per-exercise answers live in workout_feedback). Export and purge cover it by userId. */
@Schema({ timestamps: true, collection: 'session_feedback' })
export class SessionFeedback {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true, maxlength: 100 }) sessionRef: string;
  @Prop({ required: true, min: 1, max: 5 }) rating: number;
  @Prop({ type: [String], default: [] }) tags: string[];
  // Free text may mention health; encrypted like workout feedback notes.
  @Prop() notes?: string;
}

export const SessionFeedbackSchema = SchemaFactory.createForClass(SessionFeedback);
SessionFeedbackSchema.index({ userId: 1, sessionRef: 1 }, { unique: true });
