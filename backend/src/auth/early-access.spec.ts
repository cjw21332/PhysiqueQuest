import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { EarlyAccessService } from './early-access.service.js';

const requestedAt = new Date('2026-12-10T00:00:00Z');
const service = (invited: boolean, user: { createdAt?: Date } | null = null) => {
  const rows = {
    findOne: vi.fn(async (q: { status?: string; _id?: unknown }) => q.status ? (invited ? { _id: 1 } : null) : { _id: 'x', email: 'ana@example.com', createdAt: requestedAt }),
    updateOne: vi.fn().mockResolvedValue({}), deleteOne: vi.fn().mockResolvedValue({}), deleteMany: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    find: vi.fn(() => ({ toArray: async () => [{ _id: 'x', email: 'ana@example.com', createdAt: requestedAt }] })),
    findOneAndUpdate: vi.fn().mockResolvedValue({ _id: 'x', email: 'ana@example.com', firstName: 'Ana' }),
  };
  const users = { updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }), findOne: vi.fn().mockResolvedValue(user), find: vi.fn(() => ({ toArray: async () => user ? [{ email: 'ana@example.com', ...user }] : [] })) };
  const email = { sendInvite: vi.fn().mockResolvedValue(true) };
  return { rows, users, email, svc: new EarlyAccessService({ db: { collection: (name: string) => name === 'users' ? users : rows } } as never, email as never) };
};

describe('early access gate', () => {
  afterEach(() => { delete process.env.EARLY_ACCESS_GATE; });

  it('blocks account creation for emails that were not invited', async () => {
    const { svc, rows } = service(false);
    await expect(svc.assertInvited(' New@Example.com ')).rejects.toBeInstanceOf(ForbiddenException);
    expect(rows.findOne).toHaveBeenCalledWith({ email: 'new@example.com', status: 'invited' }, expect.anything());
  });

  it('allows invited emails, and everyone once the gate is off', async () => {
    await expect(service(true).svc.assertInvited('a@b.co')).resolves.toBeUndefined();
    process.env.EARLY_ACCESS_GATE = 'off';
    await expect(service(false).svc.assertInvited('a@b.co')).resolves.toBeUndefined();
  });

  it('stores sign-ups as pending without overwriting, and drops honeypot hits', async () => {
    const { svc, rows } = service(false);
    await svc.signup({ firstName: 'Ana', lastName: 'Cruz', email: 'Ana@Example.com' });
    expect(rows.updateOne).toHaveBeenCalledWith({ email: 'ana@example.com' }, { $setOnInsert: expect.objectContaining({ status: 'pending', invitedAt: null }) }, { upsert: true });
    rows.updateOne.mockClear();
    expect(await svc.signup({ firstName: 'Bot', lastName: 'Bot', email: 'b@b.co', website: 'x' })).toEqual({ received: true });
    expect(rows.updateOne).not.toHaveBeenCalled();
  });

  it('emails the invite and records the outcome; revoking sends nothing', async () => {
    const { svc, rows, email } = service(false);
    expect(await svc.setStatus('a'.repeat(24), 'invited')).toEqual({ saved: true, emailed: true });
    const sent = email.sendInvite.mock.calls[0][0] as { to: string; firstName: string; downloadUrl: string };
    expect(sent).toMatchObject({ to: 'ana@example.com', firstName: 'Ana' });
    const token = sent.downloadUrl.split('#t=')[1];
    expect(sent.downloadUrl).toMatch(/^https:\/\/physiquequest-download\.vercel\.app\/#t=[A-Za-z0-9_-]{43}$/);
    const stored = rows.findOneAndUpdate.mock.calls[0][1].$set.downloadTokenHash as string;
    expect(stored).toHaveLength(64);
    expect(stored).not.toContain(token);
    expect(rows.updateOne).toHaveBeenCalledWith({ _id: 'x' }, { $set: expect.objectContaining({ inviteEmail: 'sent' }) });
    email.sendInvite.mockResolvedValueOnce(false);
    expect(await svc.setStatus('a'.repeat(24), 'invited')).toEqual({ saved: true, emailed: false });
    email.sendInvite.mockClear();
    expect(await svc.setStatus('a'.repeat(24), 'pending')).toEqual({ saved: true, emailed: false, accountDeactivated: true });
    expect(email.sendInvite).not.toHaveBeenCalled();
  });

  it('refuses requests and invites from people who already had an account, and cleans them up', async () => {
    const before = { createdAt: new Date('2026-11-01T00:00:00Z') };
    const { svc, rows, email } = service(false, before);
    await expect(svc.signup({ firstName: 'Ana', lastName: 'Cruz', email: 'ana@example.com' })).rejects.toBeInstanceOf(ConflictException);
    expect(rows.updateOne).not.toHaveBeenCalled();
    await expect(svc.setStatus('a'.repeat(24), 'invited')).rejects.toBeInstanceOf(ConflictException);
    expect(email.sendInvite).not.toHaveBeenCalled();
    expect(rows.deleteOne).toHaveBeenCalled();
    expect(await svc.removeExistingAccountRequests()).toBe(1);
  });

  it('revoke turns the account off and signs out; re-invite restores only that', async () => {
    const { svc, users } = service(false);
    await svc.setStatus('a'.repeat(24), 'pending');
    expect(users.updateOne).toHaveBeenLastCalledWith({ email: 'ana@example.com', isActive: true, deletedAt: null }, { $set: expect.objectContaining({ isActive: false, deactivatedReason: 'early-access-revoked' }), $inc: { sessionVersion: 1 } });
    await svc.setStatus('a'.repeat(24), 'invited');
    expect(users.updateOne).toHaveBeenLastCalledWith({ email: 'ana@example.com', isActive: false, deactivatedReason: 'early-access-revoked', deletedAt: null }, { $set: expect.objectContaining({ isActive: true, deactivatedReason: null }) });
  });

  it('only a valid token of a still-invited person unlocks the download', async () => {
    const { svc, rows } = service(true);
    expect(await svc.downloadUrlFor('not-a-token')).toBeNull();
    expect(rows.findOne).not.toHaveBeenCalled();
    rows.findOne.mockResolvedValueOnce(null);
    expect(await svc.downloadUrlFor('a'.repeat(43))).toBeNull();
    rows.findOne.mockResolvedValueOnce({ _id: 1 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ assets: [{ name: 'PhysiqueQuest-v9.9.9.apk', browser_download_url: 'https://github.com/cjw21332/PhysiqueQuest/releases/download/v9.9.9/PhysiqueQuest-v9.9.9.apk' }] }))));
    expect(await svc.downloadUrlFor('a'.repeat(43))).toBe('https://github.com/cjw21332/PhysiqueQuest/releases/download/v9.9.9/PhysiqueQuest-v9.9.9.apk');
    vi.unstubAllGlobals();
  });

  it('keeps invited people who created their account after requesting', async () => {
    const { svc, rows } = service(false, { createdAt: new Date('2026-12-11T00:00:00Z') });
    expect(await svc.removeExistingAccountRequests()).toBe(0);
    expect(rows.deleteMany).not.toHaveBeenCalled();
  });
});
