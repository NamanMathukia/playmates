import { createHash } from 'node:crypto';
import { expect, test, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { hashPassword, verifyPassword } from '@/server/passwords';

test('chosen passwords use independent salts and exact matching', async () => {
  const password = 'Spaces stay part of the password ';
  const [first, second] = await Promise.all([
    hashPassword(password),
    hashPassword(password),
  ]);
  expect(first).not.toBe(second);
  expect(first).toMatch(/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/);
  await expect(verifyPassword(password, first)).resolves.toBe(true);
  await expect(verifyPassword(password.trim(), first)).resolves.toBe(false);
});

test('existing generated credentials remain usable and absent credentials are rejected', async () => {
  const old = 'pm_' + 'A'.repeat(32);
  const stored = createHash('sha256').update(old).digest('hex');
  await expect(verifyPassword(old, stored)).resolves.toBe(true);
  await expect(verifyPassword(old, null)).resolves.toBe(false);
});
