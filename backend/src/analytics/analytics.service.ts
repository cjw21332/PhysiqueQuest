import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, type PipelineStage } from 'mongoose';
import { Nutrition } from '../nutrition/schemas/nutrition.schema.js';
import { WorkoutSession } from '../workouts/schemas/workout-session.schema.js';
import { analyticsQueries } from './queries.js';

@Injectable()
export class AnalyticsService {
  constructor(@InjectModel(WorkoutSession.name) private readonly workouts: Model<WorkoutSession>, @InjectModel(Nutrition.name) private readonly nutritionModel: Model<Nutrition>) {}

  private queries(userId: string) {
    return analyticsQueries({
      workouts: <T>(pipeline: Record<string, unknown>[]) => this.workouts.aggregate<T>(pipeline as unknown as PipelineStage[]).exec(),
      nutrition: <T>(pipeline: Record<string, unknown>[]) => this.nutritionModel.aggregate<T>(pipeline as unknown as PipelineStage[]).exec(),
      muscles: exerciseIds => this.recordedMuscles(userId, exerciseIds),
    }, new Types.ObjectId(userId));
  }
  strength(userId: string, range?: string, timezone?: string) { return this.queries(userId).strength(range, timezone); }
  training(userId: string, range?: string, timezone?: string) { return this.queries(userId).training(range, timezone); }
  nutrition(userId: string, range?: string, timezone?: string) { return this.queries(userId).nutrition(range, timezone); }

  /** Workouts store no muscle, so it comes from the synced exercise catalogue and the user's own exercises. */
  private async recordedMuscles(userId: string, exerciseIds: string[]) {
    if (!exerciseIds.length) return new Map<string, string[]>();
    const [catalog, personal] = await Promise.all([
      this.workouts.db.collection('exercisedb_catalog').find({ exerciseId: { $in: exerciseIds } }, { projection: { _id: 0, exerciseId: 1, targetMuscles: 1 } }).toArray(),
      this.workouts.db.collection('personal_exercises').find({ userId: new Types.ObjectId(userId), exerciseId: { $in: exerciseIds } }, { projection: { _id: 0, exerciseId: 1, targetMuscle: 1 } }).toArray(),
    ]);
    return new Map<string, string[]>([...catalog.map(row => [row.exerciseId, row.targetMuscles ?? []] as [string, string[]]), ...personal.map(row => [row.exerciseId, [row.targetMuscle]] as [string, string[]])]);
  }
}
