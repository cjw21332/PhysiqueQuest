import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AccountLifecycleFence } from '../privacy/account-lifecycle-fence.js';
import { MAX_PERSONAL_EXERCISES, PersonalExercise, personalExerciseSchema } from './personal-exercise.schema.js';

/** Personal exercises created on a device (often offline) and synced to the account. */
@Injectable()
export class PersonalExercisesService {
  constructor(@InjectModel(PersonalExercise.name) private readonly model: Model<PersonalExercise>) {}

  async list(userId: string) {
    if (!Types.ObjectId.isValid(userId)) throw new NotFoundException('Profile not found');
    const rows = await this.model.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: 1 }).limit(MAX_PERSONAL_EXERCISES).lean().exec();
    return { items: rows.map(row => ({ _id: row.exerciseId, name: row.name, targetMuscle: row.targetMuscle, equipment: row.equipment, pose: 'missing' as const })) };
  }

  async save(userId: string, exerciseId: string, body: unknown) {
    const parsed = personalExerciseSchema.safeParse(body);
    if (!parsed.success || parsed.data._id !== exerciseId) throw new BadRequestException('Check the exercise name, muscle and equipment, then try again.');
    const owner = new Types.ObjectId(userId);
    const fence = new AccountLifecycleFence(this.model.db), generation = await fence.generation(userId);
    const exists = await this.model.exists({ userId: owner, exerciseId }).exec();
    if (!exists && await this.model.countDocuments({ userId: owner }).exec() >= MAX_PERSONAL_EXERCISES) throw new ConflictException(`You can keep up to ${MAX_PERSONAL_EXERCISES} exercises. Delete one to add another.`);
    const { name, targetMuscle, equipment } = parsed.data;
    await fence.withActiveWrite(userId, async session => this.model.findOneAndUpdate({ userId: owner, exerciseId }, { $set: { name, targetMuscle, equipment }, $setOnInsert: { userId: owner, exerciseId } }, { upsert: true, new: true, runValidators: true, session }).exec(), generation);
    return { saved: true };
  }

  async remove(userId: string, exerciseId: string) {
    const fence = new AccountLifecycleFence(this.model.db), generation = await fence.generation(userId);
    await fence.withActiveWrite(userId, async session => this.model.deleteOne({ userId: new Types.ObjectId(userId), exerciseId }, { session }).exec(), generation);
    return { removed: true };
  }
}
