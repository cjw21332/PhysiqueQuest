import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongoSchema, Types } from 'mongoose';
import { z } from 'zod';

// The app creates the id ("personal-<uuid>") on the device, so programs that reference it keep working offline.
export const personalExerciseSchema = z.object({
  _id: z.string().regex(/^personal-[A-Za-z0-9_-]{1,80}$/),
  name: z.string().trim().min(1).max(120),
  targetMuscle: z.string().trim().min(1).max(60),
  equipment: z.string().trim().min(1).max(60),
  pose: z.literal('missing'),
}).strict();
export type PersonalExerciseInput = z.infer<typeof personalExerciseSchema>;
export const MAX_PERSONAL_EXERCISES = 200;

/** Exercises a user adds under Me › My exercises. Export and purge cover it by userId. */
@Schema({ timestamps: true, collection: 'personal_exercises' })
export class PersonalExercise {
  @Prop({ type: MongoSchema.Types.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  exerciseId: string;

  @Prop({ required: true, maxlength: 120 }) name: string;
  @Prop({ required: true, maxlength: 60 }) targetMuscle: string;
  @Prop({ required: true, maxlength: 60 }) equipment: string;
}
export const PersonalExerciseSchema = SchemaFactory.createForClass(PersonalExercise);
PersonalExerciseSchema.index({ userId: 1, exerciseId: 1 }, { unique: true });
