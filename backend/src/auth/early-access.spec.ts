import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { EarlyAccessService } from './early-access.service.js';

const service = (invited: boolean) => {
  const rows = { findOne: vi.fn().mockResolvedValue(invited ? { _id: 1 } : null), updateOne: vi.fn().mockResolvedValue({}),
    findOneAndUpdate: vi.fn().mockResolvedValue({ _id: 'x', email: 'ana@example.com', firstName: 'Ana' }) };
  const email = { sendInvite: vi.fn().mockResolvedValue(true) };
  return { rows, email, svc: new EarlyAccessService({ db: { collection: () => rows } } as never, email as never) };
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
    expect(email.sendInvite).toHaveBeenCalledWith({ to: 'ana@example.com', firstName: 'Ana' });
    expect(rows.updateOne).toHaveBeenCalledWith({ _id: 'x' }, { $set: expect.objectContaining({ inviteEmail: 'sent' }) });
    email.sendInvite.mockResolvedValueOnce(false);
    expect(await svc.setStatus('a'.repeat(24), 'invited')).toEqual({ saved: true, emailed: false });
    email.sendInvite.mockClear();
    expect(await svc.setStatus('a'.repeat(24), 'pending')).toEqual({ saved: true, emailed: false });
    expect(email.sendInvite).not.toHaveBeenCalled();
  });
});
