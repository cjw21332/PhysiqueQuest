import { BadRequestException, Body, Controller, ForbiddenException, HttpCode, HttpStatus, Injectable, NotFoundException, OnModuleInit, Post } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { IsEmail, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { Types, type Connection } from 'mongoose';
import { ResendVerificationDto } from './dto/email-verification.dto.js';
import { EmailDeliveryProvider } from '../providers/email-delivery.provider.js';

export const EARLY_ACCESS_MESSAGE = 'PhysiqueQuest is invite-only during early access. Sign up for early access at physiquequest.vercel.app and we will let you know when your spot is ready.';
export type EarlyAccessStatus = 'pending' | 'invited';
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const NAME = /^[\p{L}\p{M}' .-]+$/u;

export class EarlyAccessSignupDto {
  @Transform(trim) @IsString() @Matches(NAME, { message: 'Enter your first name.' }) @MaxLength(60) firstName: string;
  @Transform(trim) @IsString() @Matches(NAME, { message: 'Enter your last name.' }) @MaxLength(60) lastName: string;
  @Transform(trim) @IsEmail({}, { message: 'Enter a valid email address.' }) @MaxLength(254) email: string;
  // Honeypot: hidden from people, filled in by bots.
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}

/** Early access is on unless EARLY_ACCESS_GATE=off (set that at public launch). */
export const earlyAccessGateOn = () => process.env.EARLY_ACCESS_GATE?.trim().toLowerCase() !== 'off';

@Injectable()
export class EarlyAccessService implements OnModuleInit {
  constructor(@InjectConnection() private readonly connection: Connection, private readonly email: EmailDeliveryProvider) {}
  private get db() { if (!this.connection.db) throw new Error('Database unavailable'); return this.connection.db; }
  private get rows() { return this.db.collection('early_access'); }
  async onModuleInit() { await this.rows.createIndex({ email: 1 }, { unique: true }); }

  /** Same answer whether or not the email is already listed, so the form reveals nothing. */
  async signup(dto: EarlyAccessSignupDto) {
    if (dto.website) return { received: true };
    const email = dto.email.toLowerCase();
    await this.rows.updateOne({ email },
      { $setOnInsert: { firstName: dto.firstName, lastName: dto.lastName, email, status: 'pending', createdAt: new Date(), invitedAt: null } },
      { upsert: true }).catch((error: { code?: number }) => { if (error.code !== 11000) throw error; });
    return { received: true };
  }

  async isInvited(email: string) {
    return Boolean(await this.rows.findOne({ email: email.trim().toLowerCase(), status: 'invited' }, { projection: { _id: 1 } }));
  }

  /** Account creation guard: throws unless the gate is off or this email was invited. */
  async assertInvited(email: string) {
    if (!earlyAccessGateOn() || await this.isInvited(email)) return;
    throw new ForbiddenException({ code: 'EARLY_ACCESS_REQUIRED', message: EARLY_ACCESS_MESSAGE });
  }

  /** Register screen's first step: existing accounts pass (sign-in rules apply later), new emails need an invite. */
  async checkCanRegister(email: string) {
    if (await this.db.collection('users').findOne({ email: email.trim().toLowerCase() }, { projection: { _id: 1 } })) return { allowed: true };
    await this.assertInvited(email);
    return { allowed: true };
  }

  async list(page: number, search: string, status: string) {
    const term = search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = {
      ...(status === 'pending' || status === 'invited' ? { status } : {}),
      ...(term ? { $or: ['firstName', 'lastName', 'email'].map(field => ({ [field]: { $regex: term, $options: 'i' } })) } : {}),
    };
    const [items, total, invited, all] = await Promise.all([
      this.rows.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(25).toArray(),
      this.rows.countDocuments(filter),
      this.rows.countDocuments({ status: 'invited' }),
      this.rows.countDocuments({}),
    ]);
    const users = await this.db.collection('users').find({ email: { $in: items.map(item => item.email) } }, { projection: { email: 1 } }).toArray();
    const registered = new Set(users.map(user => user.email));
    return { items: items.map(item => ({ ...item, registered: registered.has(item.email) })), total, page, pageSize: 25, counts: { all, invited }, gateOn: earlyAccessGateOn() };
  }

  async setStatus(id: string, status: EarlyAccessStatus) {
    if (!Types.ObjectId.isValid(id) || id.length !== 24) throw new BadRequestException('Invalid sign-up ID');
    if (status !== 'pending' && status !== 'invited') throw new BadRequestException('Status must be pending or invited');
    const row = await this.rows.findOneAndUpdate({ _id: new Types.ObjectId(id) }, { $set: { status, invitedAt: status === 'invited' ? new Date() : null } }, { returnDocument: 'after' });
    if (!row) throw new NotFoundException('Sign-up not found');
    if (status !== 'invited') return { saved: true, emailed: false };
    // Inviting (or inviting again) sends the email; its outcome is kept so the admin can resend.
    const emailed = await this.email.sendInvite({ to: row.email, firstName: row.firstName });
    await this.rows.updateOne({ _id: row._id }, { $set: { inviteEmail: emailed ? 'sent' : 'failed', inviteEmailAt: new Date() } });
    return { saved: true, emailed };
  }
}

@Controller('early-access')
export class EarlyAccessController {
  constructor(private readonly earlyAccess: EarlyAccessService) {}
  @Post()
  @HttpCode(HttpStatus.OK)
  signup(@Body() dto: EarlyAccessSignupDto) { return this.earlyAccess.signup(dto); }

  @Post('check')
  @HttpCode(HttpStatus.OK)
  check(@Body() dto: ResendVerificationDto) { return this.earlyAccess.checkCanRegister(dto.email); }
}
