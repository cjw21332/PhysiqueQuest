import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AccountLifecycleFence } from '../privacy/account-lifecycle-fence.js';
import { transformFeedbackHealth } from '../privacy/health-encryption.js';
import { CreateAppFeedbackDto, CreateFeedbackDto, CreateSessionFeedbackDto } from './dto/feedback.dto.js';
import { AppFeedback } from './schemas/app-feedback.schema.js';
import { EmailDeliveryProvider } from '../providers/email-delivery.provider.js';
import { WorkoutFeedback } from './schemas/workout-feedback.schema.js';
import { SessionFeedback } from './schemas/session-feedback.schema.js';

@Injectable()
export class FeedbackService {
  constructor(
    @InjectModel(WorkoutFeedback.name) private readonly model: Model<WorkoutFeedback>,
    @InjectModel(AppFeedback.name) private readonly appModel?: Model<AppFeedback>,
    private readonly email?: EmailDeliveryProvider,
    @InjectModel(SessionFeedback.name) private readonly sessionModel?: Model<SessionFeedback>,
  ) {}

  async createApp(userId: string, dto: CreateAppFeedbackDto) {
    const record = { userId: new Types.ObjectId(userId), rating: dto.rating, category: dto.category, message: dto.message, ...(dto.appVersion && { appVersion: dto.appVersion }), ...(dto.platform && { platform: dto.platform }) };
    const saved = await new AccountLifecycleFence(this.appModel!.db).withActiveWrite(userId, async session => (await this.appModel!.create([record], { session }))[0]);
    // Saved first; the team email runs in the background so a slow or failed provider never loses feedback.
    void this.notifyTeam(String(saved._id), record).catch(() => undefined);
    return { id: String(saved._id), saved: true as const };
  }

  /** Emails a saved feedback entry to the lead programmer and records when the provider accepted it. */
  async notifyTeam(id: string, record: { userId: Types.ObjectId; rating: number; category: string; message: string; appVersion?: string; platform?: string }) {
    if (!this.email || !this.appModel) return false;
    const user = await this.appModel.db.collection('users').findOne({ _id: record.userId }, { projection: { name: 1, email: 1 } }).catch(() => null);
    const sent = await this.email.sendFeedback({ rating: record.rating, category: record.category, message: record.message, platform: record.platform, appVersion: record.appVersion,
      userName: typeof user?.name === 'string' ? user.name : undefined, userEmail: typeof user?.email === 'string' ? user.email : undefined, sentAt: new Date() });
    if (sent) await this.appModel.updateOne({ _id: new Types.ObjectId(id) }, { $set: { notifiedAt: new Date() } }).exec();
    return sent;
  }

  async create(userId: string, dto: CreateFeedbackDto) {
    const owner = new Types.ObjectId(userId);
    const painLocations = [...new Set((dto.painLocations ?? []).map(value => value.trim()).filter(Boolean))];
    const notes = dto.notes?.trim() || undefined;
    const sessionRef = dto.sessionRef?.trim() || undefined;
    // Pain locations and notes are health data: encrypt before they reach the database.
    const record = transformFeedbackHealth({ userId: owner, source: dto.source, exercise: dto.exercise, rpe: dto.rpe, difficulty: dto.difficulty, painLocations, ...(dto.enjoyment !== undefined && { enjoyment: dto.enjoyment }), ...(notes && { notes }), ...(sessionRef && { sessionRef }) }, true);
    const saved = await new AccountLifecycleFence(this.model.db).withActiveWrite(userId, async session => {
      if (!sessionRef) return (await this.model.create([record], { session }))[0].toObject();
      // Re-submitting feedback for the same exercise in the same session replaces
      // the earlier answer instead of double-counting it in Coach adaptation.
      const unset = { ...(dto.enjoyment === undefined && { enjoyment: '' }), ...(!notes && { notes: '' }) };
      return this.model.findOneAndUpdate(
        { userId: owner, sessionRef, exercise: dto.exercise },
        { $set: record, ...(Object.keys(unset).length && { $unset: unset }) },
        { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
      ).session(session).lean().exec();
    });
    // Never echo ciphertext or private notes back to the client.
    return { id: String(saved!._id), exercise: dto.exercise, saved: true as const };
  }

  /** Everything the user already answered for one workout, so the report shows it instead of asking again. */
  async forSession(userId: string, sessionRef: string) {
    const ref = sessionRef.trim().slice(0, 100);
    const owner = new Types.ObjectId(userId);
    const [rows, session] = await Promise.all([
      this.model.find({ userId: owner, sessionRef: ref }).sort({ updatedAt: -1 }).limit(100).lean(),
      this.sessionModel?.findOne({ userId: owner, sessionRef: ref }).lean() ?? null,
    ]);
    const exercises = rows.map(row => {
      const plain = transformFeedbackHealth(row as Record<string, any>, false);
      return { exercise: plain.exercise as string, rpe: plain.rpe as number, difficulty: plain.difficulty as string, enjoyment: plain.enjoyment as number | undefined, painLocations: (plain.painLocations ?? []) as string[], notes: plain.notes as string | undefined };
    });
    const overall = session ? transformFeedbackHealth(session as Record<string, any>, false) : null;
    return { exercises, session: overall ? { rating: overall.rating as number, tags: (overall.tags ?? []) as string[], notes: overall.notes as string | undefined } : null };
  }

  /** Overall rating for a workout; saving again replaces the earlier answer. */
  async saveSession(userId: string, dto: CreateSessionFeedbackDto) {
    if (!this.sessionModel) throw new Error('Session feedback is unavailable.');
    const owner = new Types.ObjectId(userId);
    const notes = dto.notes?.trim() || undefined;
    const record = transformFeedbackHealth({ userId: owner, sessionRef: dto.sessionRef, rating: dto.rating, tags: [...new Set(dto.tags ?? [])], ...(notes && { notes }) }, true);
    await new AccountLifecycleFence(this.sessionModel.db).withActiveWrite(userId, async session => this.sessionModel!.findOneAndUpdate(
      { userId: owner, sessionRef: dto.sessionRef },
      { $set: record, ...(!notes && { $unset: { notes: '' } }) },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
    ).session(session).lean().exec());
    return { saved: true as const };
  }

  async list(userId: string, limit?: number) {
    const take = Math.min(Math.max(Math.trunc(Number(limit)) || 20, 1), 50);
    const rows = await this.model.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(take).lean();
    return rows.map(row => transformFeedbackHealth(row as Record<string, any>, false) as typeof row);
  }
}
