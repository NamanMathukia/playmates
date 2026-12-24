import 'server-only';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const format = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/;
function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return 'scrypt-v1:' + salt.toString('hex') + ':' + key.toString('hex');
}
export async function verifyPassword(password: string, stored: string | null) {
  const parsed = stored && format.exec(stored);
  if (parsed) {
    const key = await derive(password, Buffer.from(parsed[1], 'hex'));
    return timingSafeEqual(key, Buffer.from(parsed[2], 'hex'));
  }
  // Older accounts can still sign in with the value they already saved.
  await derive(password, Buffer.alloc(16));
  if (
    !stored ||
    !/^[a-f0-9]{64}$/.test(stored) ||
    !/^pm_[A-Za-z0-9_-]{32}$/.test(password.trim())
  )
    return false;
  return timingSafeEqual(
    createHash('sha256').update(password.trim()).digest(),
    Buffer.from(stored, 'hex'),
  );
}
