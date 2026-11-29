import { BadRequestException, HttpException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import type { Connection } from 'mongoose';
import { configuredMailProvider } from '../providers/mail.provider.js';
import { EmailDeliveryProvider } from '../providers/email-delivery.provider.js';
import { AccountLifecycleFence } from '../privacy/account-lifecycle-fence.js';

const ADMIN_MAX_FAILURES = 5, ADMIN_LOCK_MS = 5 * 60_000;
type CodePurpose = 'registration' | 'admin-login';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
@Injectable()
export class EmailVerificationService implements OnModuleInit {
  private readonly logger = new Logger(EmailVerificationService.name);
  constructor(@InjectConnection() private readonly connection: Connection, private readonly delivery: EmailDeliveryProvider) {}
  private get db() { if (!this.connection.db) throw new Error('Database unavailable'); return this.connection.db; }
  async onModuleInit() {
    await this.db.collection('registration_codes').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    if (process.env.NODE_ENV !== 'production') await Promise.all([
      this.db.collection('email_verifications').createIndex({ tokenHash: 1 }, { unique: true }),
      this.db.collection('email_verifications').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db.collection('email_verifications').createIndex({ userId: 1 }),
    ]);
  }
  // purpose keeps admin sign-in codes and registration codes from being usable for each other.
  private codeHash(requestId: string, code: string, purpose: CodePurpose) {
    return createHmac('sha256', process.env.JWT_SECRET!).update(`${purpose}:${requestId}:${code}`).digest('hex');
  }
  async requestRegistration(email: string, purpose: CodePurpose = 'registration') {
    const normalized = email.trim().toLowerCase(), now = new Date();
    if (!this.delivery.isAvailable()) throw new HttpException('Email delivery is unavailable. Please try again later.', 503);
    const cooldown = hash(`${purpose}:${normalized}`);
    try {
      await this.db.collection('auth_rate_limits').updateOne({ _id: cooldown as never, expiresAt: { $lte: now } }, { $set: { hits: 1, expiresAt: new Date(now.getTime() + 60_000) } }, { upsert: true });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new HttpException('Wait 60 seconds before requesting another code.', 429);
      throw error;
    }
    const requestId = randomBytes(32).toString('hex'), code = String(randomInt(100000, 1000000));
    await this.db.collection('registration_codes').updateMany({ email: normalized, usedAt: null, purpose: purpose === 'registration' ? { $ne: 'admin-login' } : purpose }, { $set: { usedAt: now } });
    await this.db.collection('registration_codes').insertOne({ requestId, email: normalized, purpose, codeHash: this.codeHash(requestId, code, purpose), attempts: 0, usedAt: null, expiresAt: new Date(now.getTime() + 600_000) });
    if (!await this.delivery.sendVerificationCode(normalized, code)) {
      await this.db.collection('registration_codes').updateOne({ requestId }, { $set: { usedAt: new Date() } });
      throw new HttpException('Could not send the verification code. Please try again later.', 503);
    }
    return { requestId };
  }
  /** Admin sign-in lockout: 5 wrong passwords or codes from one address lock it out for 5 minutes. */
  async assertAdminLoginAllowed(ip: string) {
    const lock = await this.db.collection('auth_rate_limits').findOne({ _id: hash(`admin-login-failures:${ip}`) as never });
    if (lock && lock.hits >= ADMIN_MAX_FAILURES && lock.expiresAt > new Date()) {
      const minutes = Math.max(1, Math.ceil((lock.expiresAt.getTime() - Date.now()) / 60_000));
      throw new HttpException(`Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, 429);
    }
  }
  async recordAdminLoginFailure(ip: string) {
    const now = Date.now(), _id = hash(`admin-login-failures:${ip}`) as never, collection = this.db.collection('auth_rate_limits');
    // A stale record restarts the count instead of locking on old failures.
    await collection.deleteOne({ _id, expiresAt: { $lte: new Date(now) } });
    await collection.updateOne({ _id }, { $inc: { hits: 1 }, $set: { expiresAt: new Date(now + ADMIN_LOCK_MS) } }, { upsert: true }).catch((error: { code?: number }) => { if (error.code !== 11000) throw error; });
  }
  async clearAdminLoginFailures(ip: string) {
    await this.db.collection('auth_rate_limits').deleteOne({ _id: hash(`admin-login-failures:${ip}`) as never });
  }
  async consumeRegistration(email: string, requestId: string, code: string, purpose: CodePurpose = 'registration') {
    const collection = this.db.collection('registration_codes');
    const filter = { email: email.trim().toLowerCase(), requestId, usedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } };
    const attempted = await collection.findOneAndUpdate(filter, { $inc: { attempts: 1 } }, { returnDocument: 'after' });
    if (!attempted) throw new BadRequestException('Verification code is invalid or expired. Request a new code.');
    const result = await collection.updateOne({ _id: attempted._id, usedAt: null, expiresAt: { $gt: new Date() }, codeHash: this.codeHash(requestId, code, purpose) }, { $set: { usedAt: new Date() } });
    if (!result.modifiedCount) throw new BadRequestException('Verification code is invalid or expired.');
  }
  async confirmAccount(userId: string, email: string, requestId: string, code: string) {
    const fence = new AccountLifecycleFence(this.connection), generation = await fence.generation(userId);
    await this.consumeRegistration(email, requestId, code);
    const { ObjectId } = await import('mongodb');
    const result = await fence.withActiveWrite(userId, async session => this.db.collection('users').updateOne({ _id: new ObjectId(userId), email: email.trim().toLowerCase(), isActive: true }, { $set: { emailVerified: true, emailVerifiedAt: new Date(), legacyEmailAccess: false, updatedAt: new Date() } }, { session }), generation);
    if (!result.matchedCount) throw new BadRequestException('Could not verify this account.');
    return { verified: true };
  }
  async request(email: string) {
    const normalized = email.trim().toLowerCase(), now = new Date();
    const cooldown = hash(`verify-email:${normalized}`);
    try {
      await this.db.collection('auth_rate_limits').updateOne({ _id: cooldown as never, expiresAt: { $lte: now } }, { $set: { hits: 1, expiresAt: new Date(now.getTime() + 60_000) } }, { upsert: true });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new HttpException('Wait 60 seconds before requesting another email.', 429);
      throw error;
    }
    const user = await this.db.collection('users').findOne({ email: normalized, isActive: true });
    const provider = configuredMailProvider();
    if (user && !user.emailVerified && provider) {
      const fence = new AccountLifecycleFence(this.connection), generation = await fence.generation(String(user._id));
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(now.getTime() + Number(process.env.EMAIL_VERIFICATION_TTL_MINUTES || 60) * 60_000);
      await fence.withActiveWrite(String(user._id), async session => this.db.collection('email_verifications').insertOne({ userId: user._id, generation, email: normalized, tokenHash: hash(token), usedAt: null, createdAt: now, expiresAt }, { session }), generation);
      const origin = process.env.EMAIL_VERIFICATION_URL || process.env.FRONTEND_URL || 'http://localhost:3000';
      const url = new URL('/verify-email', origin); url.hash = new URLSearchParams({ token }).toString();
      if (!await provider.send({ template: 'verification', to: normalized, name: user.name, token, verificationUrl: url.toString() })) {
        await fence.withActiveWrite(String(user._id), async session => this.db.collection('email_verifications').deleteOne({ tokenHash: hash(token) }, { session }), generation);
        this.logger.warn({ event: 'verification_email_delivery_failed' });
      }
    }
    return { accepted: true, ...(process.env.NODE_ENV !== 'production' ? {
      developmentDelivery: !provider ? 'unavailable' : process.env.MAIL_PROVIDER === 'console' ? 'console' : process.env.MAIL_PROVIDER === 'mailpit' ? 'mailpit' : 'provider',
    } : {}) };
  }
  async confirm(token: string) {
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const verification = await this.db.collection('email_verifications').findOneAndUpdate({ tokenHash: hash(token), usedAt: null, expiresAt: { $gt: new Date() } }, { $set: { usedAt: new Date() } }, { returnDocument: 'after', session });
        if (!verification) throw new BadRequestException('Verification link is invalid or expired.');
        if (!Number.isSafeInteger(verification.generation)) throw new BadRequestException('Request a new verification link.');
        await new AccountLifecycleFence(this.connection).participate(String(verification.userId), session, verification.generation);
        const result = await this.db.collection('users').updateOne({ _id: verification.userId, email: verification.email, isActive: true }, { $set: { emailVerified: true, emailVerifiedAt: new Date(), legacyEmailAccess: false, updatedAt: new Date() } }, { session });
        if (result.matchedCount !== 1) throw new BadRequestException('Verification link is invalid or expired.');
        await this.db.collection('email_verifications').updateMany({ userId: verification.userId, usedAt: null }, { $set: { usedAt: new Date() } }, { session });
      });
    } finally { await session.endSession(); }
    return { verified: true };
  }
}
