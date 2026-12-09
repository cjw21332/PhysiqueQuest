import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthController } from '../auth/auth.controller.js';
import { EmailVerificationService } from '../auth/email-verification.service.js';

const originalEmail = process.env.ADMIN_LOGIN_EMAIL;
const originalEnvironment = process.env.NODE_ENV;
afterEach(() => {
  if (originalEmail === undefined) delete process.env.ADMIN_LOGIN_EMAIL; else process.env.ADMIN_LOGIN_EMAIL = originalEmail;
  if (originalEnvironment === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalEnvironment;
});
const request = {is:()=>true,get:(name:string)=>name === 'origin' ? 'http://localhost:3000' : undefined,socket:{remoteAddress:'127.0.0.1'}};
const response = {cookie:vi.fn(),setHeader:vi.fn()};
const verification = {assertAdminLoginAllowed:vi.fn(),recordAdminLoginFailure:vi.fn(),clearAdminLoginFailures:vi.fn(),requestRegistration:vi.fn().mockResolvedValue({requestId:'r'.repeat(64)}),consumeRegistration:vi.fn().mockResolvedValue(undefined)};

describe('admin username sign-in', () => {
  it('maps admin to the configured account and issues a session only for an administrator', async () => {
    process.env.ADMIN_LOGIN_EMAIL = 'owner@example.test'; process.env.NODE_ENV = 'production';
    const auth = {login:vi.fn().mockResolvedValue({user:{id:'123'}}),validateUser:vi.fn().mockResolvedValue({_id:'123',role:'admin',emailVerified:true}),userIdForEmail:vi.fn().mockResolvedValue('123')};
    const sessions = {issue:vi.fn().mockResolvedValue({refresh_token:'token',access_token:'access',user:{id:'123'}})};
    const controller = new AuthController(auth as never, {} as never, sessions as never, verification as never, {} as never, {} as never);
    const result = await controller.sessionAdminLogin({username:'admin',password:'temporary'}, request as never, response as never);
    expect(auth.login).toHaveBeenCalledWith({email:'owner@example.test',password:'temporary'}, 5);
    // The password alone only emails a code; the session comes from the verify step.
    expect(verification.requestRegistration).toHaveBeenCalledWith('owner@example.test', 'admin-login');
    expect(result).toEqual({twoFactorRequired:true,requestId:'r'.repeat(64),email:'o•••@example.test'});
    expect(sessions.issue).not.toHaveBeenCalled();
    const verified = await controller.sessionAdminLoginVerify({requestId:'r'.repeat(64),code:'123456'}, request as never, response as never);
    expect(verification.consumeRegistration).toHaveBeenCalledWith('owner@example.test', 'r'.repeat(64), '123456', 'admin-login');
    expect(sessions.issue).toHaveBeenCalledOnce(); expect((verified as {access_token:string}).access_token).toBe('access');
  });
  it('rejects a wrong code without issuing a session and counts it as a failure', async () => {
    process.env.ADMIN_LOGIN_EMAIL = 'owner@example.test'; process.env.NODE_ENV = 'production';
    const sessions = {issue:vi.fn()};
    const v = {...verification, consumeRegistration:vi.fn().mockRejectedValue(new Error('invalid')), recordAdminLoginFailure:vi.fn()};
    const controller = new AuthController({} as never, {} as never, sessions as never, v as never, {} as never, {} as never);
    await expect(controller.sessionAdminLoginVerify({requestId:'r'.repeat(64),code:'000000'}, request as never, response as never)).rejects.toThrow('incorrect or has expired');
    expect(v.recordAdminLoginFailure).toHaveBeenCalledOnce(); expect(sessions.issue).not.toHaveBeenCalled();
  });
  it('does not issue an administrator session for an ordinary account', async () => {
    process.env.ADMIN_LOGIN_EMAIL = 'member@example.test'; process.env.NODE_ENV = 'production';
    const auth = {login:vi.fn().mockResolvedValue({user:{id:'123'}}),validateUser:vi.fn().mockResolvedValue({role:'user'})};
    const sessions = {issue:vi.fn()};
    const controller = new AuthController(auth as never, {} as never, sessions as never, verification as never, {} as never, {} as never);
    await expect(controller.sessionAdminLogin({username:'admin',password:'temporary'}, request as never, response as never)).rejects.toThrow();
    expect(sessions.issue).not.toHaveBeenCalled();
  });
  it('does not issue an administrator session for an unverified account', async () => {
    process.env.ADMIN_LOGIN_EMAIL = 'owner@example.test'; process.env.NODE_ENV = 'production';
    const auth = {login:vi.fn().mockResolvedValue({user:{id:'123'}}),validateUser:vi.fn().mockResolvedValue({role:'admin',emailVerified:false})};
    const sessions = {issue:vi.fn()};
    const controller = new AuthController(auth as never, {} as never, sessions as never, verification as never, {} as never, {} as never);
    await expect(controller.sessionAdminLogin({username:'admin',password:'temporary'}, request as never, response as never)).rejects.toThrow();
    expect(sessions.issue).not.toHaveBeenCalled();
  });
});

describe('admin sign-in lockout', () => {
  // Minimal in-memory stand-in for the auth_rate_limits collection.
  function service() {
    const docs = new Map<string, {hits:number;expiresAt:Date}>();
    const collection = {
      findOne: async ({_id}:{_id:string}) => docs.get(_id) ?? null,
      deleteOne: async ({_id, expiresAt}:{_id:string;expiresAt?:{$lte:Date}}) => { const d = docs.get(_id); if (d && (!expiresAt || d.expiresAt <= expiresAt.$lte)) docs.delete(_id); },
      updateOne: async ({_id}:{_id:string}, update:{$inc:{hits:number};$set:{expiresAt:Date}}) => { docs.set(_id, {hits:(docs.get(_id)?.hits ?? 0) + update.$inc.hits, expiresAt:update.$set.expiresAt}); },
    };
    return new EmailVerificationService({db:{collection:() => collection}} as never, {} as never);
  }
  it('allows four failures, locks on the fifth for five minutes, and unlocks afterwards', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-30T10:00:00Z'));
    try {
      const s = service();
      for (let i = 0; i < 4; i++) { await s.recordAdminLoginFailure('1.2.3.4'); await expect(s.assertAdminLoginAllowed('1.2.3.4')).resolves.toBeUndefined(); }
      await s.recordAdminLoginFailure('1.2.3.4');
      await expect(s.assertAdminLoginAllowed('1.2.3.4')).rejects.toThrow('Try again in 5 minutes');
      await expect(s.assertAdminLoginAllowed('5.6.7.8')).resolves.toBeUndefined();
      vi.setSystemTime(new Date('2026-11-30T10:05:01Z'));
      await expect(s.assertAdminLoginAllowed('1.2.3.4')).resolves.toBeUndefined();
      await s.recordAdminLoginFailure('1.2.3.4');
      await expect(s.assertAdminLoginAllowed('1.2.3.4')).resolves.toBeUndefined();
      await s.clearAdminLoginFailures('1.2.3.4');
    } finally { vi.useRealTimers(); }
  });
});
