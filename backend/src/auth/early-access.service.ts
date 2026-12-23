import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Logger, Query, Res, HttpCode, HttpStatus, Injectable, NotFoundException, OnModuleInit, Post } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { IsEmail, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { Types, type Connection } from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { outboundFetch } from '../common/outbound.js';
import { ResendVerificationDto } from './dto/email-verification.dto.js';
import { EmailDeliveryProvider } from '../providers/email-delivery.provider.js';

export const EARLY_ACCESS_MESSAGE = 'PhysiqueQuest is invite-only during early access. Sign up for early access at physiquequest.vercel.app and we will let you know when your spot is ready.';
export const ACCOUNT_EXISTS_MESSAGE = 'This email already has a PhysiqueQuest account, so it does not need early access. Open the app and log in.';
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
// shortcut: APK lives on public GitHub Releases; this link only keeps it off the website. Move to private storage to hide it fully.
const APK_RELEASES = 'https://api.github.com/repos/cjw21332/PhysiqueQuest/releases/latest';
const APK_FALLBACK = 'https://github.com/cjw21332/PhysiqueQuest/releases/download/v1.9.2/PhysiqueQuest-v1.9.2.apk';
let apkCache: { url: string; at: number } | null = null;
/** Newest release's APK (cached 10 min), so a new release needs no backend change. */
export async function latestApkUrl() {
  if (apkCache && Date.now() - apkCache.at < 600_000) return apkCache.url;
  try {
    const res = await outboundFetch(APK_RELEASES, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'PhysiqueQuest-API' }, signal: AbortSignal.timeout(5_000) });
    const release = await res.json() as { assets?: { name: string; browser_download_url: string }[] };
    const url = release.assets?.find(asset => asset.name.endsWith('.apk'))?.browser_download_url;
    if (url?.startsWith('https://github.com/cjw21332/PhysiqueQuest/releases/download/')) { apkCache = { url, at: Date.now() }; return url; }
  } catch { /* fall back below */ }
  return process.env.APK_DOWNLOAD_URL?.trim() || APK_FALLBACK;
}
/** The invited testers' download site (separate Vercel project); the token rides in the #fragment so it never reaches server logs. */
export const downloadSiteUrl = () => (process.env.DOWNLOAD_SITE_URL?.trim() || 'https://physiquequest-download.vercel.app').replace(/\/+$/, '');

export const EARLY_ACCESS_REVOKED = 'early-access-revoked';
export const EARLY_ACCESS_ENDED_MESSAGE = 'Your PhysiqueQuest early access has been paused, so this account is turned off for now. Contact the PhysiqueQuest team if you think this is a mistake.';
export type EarlyAccessStatus = 'pending' | 'invited';
export type EarlyAccessStage = 'waiting' | 'invited' | 'joined' | 'off';
type SignUpRow = { _id: Types.ObjectId; email: string; firstName?: string; lastName?: string; status?: EarlyAccessStatus; inviteEmail?: 'sent' | 'failed'; createdAt?: Date; invitedAt?: Date | null; downloadTokenHash?: string | null };
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const NAME = /^[\p{L}\p{M}' .-]+$/u;

export class DownloadTokenDto { @IsString() @MaxLength(64) token: string; }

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
  private readonly logger = new Logger(EarlyAccessService.name);
  async onModuleInit() {
    await this.rows.createIndex({ email: 1 }, { unique: true });
    const removed = await this.removeExistingAccountRequests();
    if (removed) this.logger.log(`Removed ${removed} early-access request(s) from people who already had an account`);
  }

  /** Users with an account made before (or without) their request never needed early access. */
  private async preexistingAccount(email: string, requestedAt?: Date) {
    const user = await this.db.collection('users').findOne({ email: email.trim().toLowerCase() }, { projection: { createdAt: 1 } });
    return Boolean(user && (!requestedAt || !user.createdAt || user.createdAt <= requestedAt));
  }

  /** Drops requests from accounts that already existed, so admins never see or invite them. */
  async removeExistingAccountRequests() {
    const rows = await this.rows.find({}, { projection: { email: 1, createdAt: 1 } }).toArray();
    const users = new Map((await this.db.collection('users').find({ email: { $in: rows.map(row => row.email) } }, { projection: { email: 1, createdAt: 1 } }).toArray()).map(user => [user.email, user.createdAt as Date | undefined]));
    const stale = rows.filter(row => users.has(row.email) && (!users.get(row.email) || users.get(row.email)! <= row.createdAt)).map(row => row._id);
    if (!stale.length) return 0;
    return (await this.rows.deleteMany({ _id: { $in: stale } })).deletedCount;
  }

  /** New emails get the same answer whether or not they are already listed; existing accounts are told to log in. */
  async signup(dto: EarlyAccessSignupDto) {
    if (dto.website) return { received: true };
    const email = dto.email.toLowerCase();
    if (await this.preexistingAccount(email)) throw new ConflictException({ code: 'ACCOUNT_EXISTS', message: ACCOUNT_EXISTS_MESSAGE });
    await this.rows.updateOne({ email },
      { $setOnInsert: { firstName: dto.firstName, lastName: dto.lastName, email, status: 'pending', createdAt: new Date(), invitedAt: null } },
      { upsert: true }).catch((error: { code?: number }) => { if (error.code !== 11000) throw error; });
    return { received: true };
  }

  /** APK address for a valid personal link of a still-invited person, else null. */
  async downloadUrlFor(token: string) {
    return (await this.downloadFor(token))?.url ?? null;
  }

  /** What the download site shows for a valid personal link of a still-invited person, else null. */
  async downloadFor(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const row = await this.rows.findOne({ downloadTokenHash: sha256(token), status: 'invited' }, { projection: { firstName: 1, email: 1 } });
    if (!row) return null;
    const url = await latestApkUrl();
    return { firstName: row.firstName as string, email: row.email as string, url, version: /\/download\/v([\w.-]+)\//.exec(url)?.[1] ?? null };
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

  /**
   * One page of sign-ups, with where each person is on the way in: waiting, invited without an account yet, joined, or turned off.
   * shortcut: matches every sign-up against the accounts on each call, fine for thousands; store the stage on the row beyond that.
   */
  async list(page: number, search: string, status: string) {
    const rows = await this.rows.find<SignUpRow>({}, { projection: { email: 1, status: 1, inviteEmail: 1, createdAt: 1 } }).toArray();
    const users = await this.db.collection('users').find({ email: { $in: rows.map(row => row.email) }, deletedAt: null }, { projection: { email: 1, isActive: 1, createdAt: 1 } }).toArray();
    const accounts = new Map(users.map(user => [user.email as string, user]));
    const stageOf = (row: SignUpRow): EarlyAccessStage => {
      const account = accounts.get(row.email);
      return account ? (account.isActive === false ? 'off' : 'joined') : row.status === 'invited' ? 'invited' : 'waiting';
    };
    const unsent = (row: SignUpRow) => stageOf(row) === 'invited' && row.inviteEmail === 'failed';
    const ids = (keep: (row: SignUpRow) => boolean) => ({ _id: { $in: rows.filter(keep).map(row => row._id) } });
    const term = search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = {
      ...(status === 'pending' || status === 'invited' ? { status } : {}),
      ...(status === 'failed' ? ids(unsent) : status === 'unused' ? ids(row => stageOf(row) === 'invited') : ['waiting', 'joined', 'off'].includes(status) ? ids(row => stageOf(row) === status) : {}),
      ...(term ? { $or: ['firstName', 'lastName', 'email'].map(field => ({ [field]: { $regex: term, $options: 'i' } })) } : {}),
    };
    const oldestFirst = status === 'waiting' ? 1 : -1; // the queue: whoever has waited longest comes first
    const [items, total] = await Promise.all([
      this.rows.find<SignUpRow>(filter).sort({ createdAt: oldestFirst, _id: oldestFirst }).skip((page - 1) * 25).limit(25).toArray(),
      this.rows.countDocuments(filter),
    ]);
    const seen = await this.db.collection('sign_in_events').aggregate([
      { $match: { userId: { $in: items.flatMap(item => accounts.get(item.email)?._id ?? []) } } },
      { $group: { _id: '$userId', last: { $max: '$occurredAt' } } },
    ]).toArray();
    const lastSignIn = new Map(seen.map(row => [String(row._id), row.last]));
    const count = (stage: EarlyAccessStage) => rows.filter(row => stageOf(row) === stage).length;
    const today = Math.floor(Date.now() / 86_400_000), perDay = new Map<number, number>();
    for (const row of rows) if (row.createdAt) { const day = Math.floor(new Date(row.createdAt).getTime() / 86_400_000); perDay.set(day, (perDay.get(day) ?? 0) + 1); }
    return {
      items: items.map(({ downloadTokenHash: _hash, ...item }) => {
        const account = accounts.get(item.email);
        return { ...item, stage: stageOf(item), registered: Boolean(account), accountActive: account ? account.isActive !== false : null, joinedAt: account?.createdAt ?? null, lastSignIn: account ? lastSignIn.get(String(account._id)) ?? null : null };
      }),
      total, page, pageSize: 25, gateOn: earlyAccessGateOn(),
      counts: { all: rows.length, invited: rows.filter(row => row.status === 'invited').length, waiting: count('waiting'), unused: count('invited'), joined: count('joined'), off: count('off'), failed: rows.filter(unsent).length },
      signups: Array.from({ length: 30 }, (_, i) => ({ date: new Date((today - 29 + i) * 86_400_000).toISOString().slice(0, 10), count: perDay.get(today - 29 + i) ?? 0 })),
    };
  }

  async setStatus(id: string, status: EarlyAccessStatus) {
    if (!Types.ObjectId.isValid(id) || id.length !== 24) throw new BadRequestException('Invalid sign-up ID');
    if (status !== 'pending' && status !== 'invited') throw new BadRequestException('Status must be pending or invited');
    if (status === 'invited') {
      const current = await this.rows.findOne({ _id: new Types.ObjectId(id) }, { projection: { email: 1, createdAt: 1 } });
      if (!current) throw new NotFoundException('Sign-up not found');
      if (await this.preexistingAccount(current.email, current.createdAt)) {
        await this.rows.deleteOne({ _id: current._id });
        throw new ConflictException({ code: 'ACCOUNT_EXISTS', message: 'This person already has an account, so no invite is needed. Their request was removed.' });
      }
    }
    // Each invite gets a fresh personal download token (only its hash is stored); revoking removes it.
    const token = status === 'invited' ? randomBytes(32).toString('base64url') : null;
    const row = await this.rows.findOneAndUpdate({ _id: new Types.ObjectId(id) }, { $set: { status, invitedAt: status === 'invited' ? new Date() : null, downloadTokenHash: token ? sha256(token) : null } }, { returnDocument: 'after' });
    if (!row) throw new NotFoundException('Sign-up not found');
    const users = this.db.collection('users');
    if (status !== 'invited') {
      // Revoking also turns off an account they already made and signs them out everywhere (sessionVersion bump).
      const off = await users.updateOne({ email: row.email, isActive: true, deletedAt: null }, { $set: { isActive: false, deactivatedReason: EARLY_ACCESS_REVOKED, updatedAt: new Date() }, $inc: { sessionVersion: 1 } });
      return { saved: true, emailed: false, accountDeactivated: off.modifiedCount === 1 };
    }
    // Re-inviting restores only an account that Revoke turned off, never one disabled for another reason.
    await users.updateOne({ email: row.email, isActive: false, deactivatedReason: EARLY_ACCESS_REVOKED, deletedAt: null }, { $set: { isActive: true, deactivatedReason: null, updatedAt: new Date() } });
    // Inviting (or inviting again) sends the email; its outcome is kept so the admin can resend.
    const emailed = await this.email.sendInvite({ to: row.email, firstName: row.firstName, downloadUrl: `${downloadSiteUrl()}/#t=${token}` });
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

  /** Used by the download site: the invite's APK link and greeting, or 404 when the link is not active. */
  @Post('download')
  @HttpCode(HttpStatus.OK)
  async downloadDetails(@Body() dto: DownloadTokenDto, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const details = await this.earlyAccess.downloadFor(dto.token);
    if (!details) throw new NotFoundException({ code: 'LINK_INACTIVE', message: 'This download link is not active.' });
    return details;
  }

  /** Links from invite emails sent before the download site existed: hand the token to the site. */
  @Get('download')
  legacyDownload(@Query('t') token = '', @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return res.redirect(302, /^[A-Za-z0-9_-]{43}$/.test(token) ? `${downloadSiteUrl()}/#t=${token}` : downloadSiteUrl());
  }
}
