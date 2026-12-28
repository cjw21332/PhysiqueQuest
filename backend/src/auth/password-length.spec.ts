import 'reflect-metadata';
import bcrypt from 'bcryptjs';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { LoginDto } from './dto/auth.dto.js';
import { PasswordResetConfirmDto } from './dto/password-recovery.dto.js';

const problems = async (password: string) => (await validate(plainToInstance(PasswordResetConfirmDto, { resetToken: 'a'.repeat(64), password }))).flatMap(error => Object.values(error.constraints ?? {}));

describe('password length', () => {
  it('accepts 8 to 64 characters and keeps the other rules', async () => {
    for (const ok of ['Testing1', 'Aa1' + 'x'.repeat(61), 'Ünïcode-Pass 1']) expect(await problems(ok), ok).toEqual([]);
    for (const bad of ['Testin1', 'Aa1' + 'x'.repeat(62), 'testing123', 'TESTING123', 'TestingTest']) expect(await problems(bad), bad).toEqual([expect.stringContaining('8 to 64 characters')]);
  });

  it('rejects what bcrypt would cut, and says why', async () => {
    expect(await problems('Aa1' + 'é'.repeat(35))).toEqual([expect.stringContaining('too long')]); // 38 characters, 73 bytes
    const longest = 'Aab1' + 'é'.repeat(34); // 72 bytes
    expect(await problems(longest)).toEqual([]);
    const hash = await bcrypt.hash(longest, 4);
    expect(await bcrypt.compare(longest, hash)).toBe(true);
    expect(await bcrypt.compare(longest.slice(0, -1) + 'è', hash)).toBe(false);
  });

  it('lets every password that registration allows log in', async () => {
    for (const password of ['Testing1', 'Aa1' + 'x'.repeat(61), 'Aab1' + 'é'.repeat(34)]) expect(await validate(plainToInstance(LoginDto, { email: 'a@b.co', password }))).toEqual([]);
  });
});
