import { z } from 'zod';

export const avatars = ['violet', 'mint', 'amber', 'rose'] as const;
export type AvatarStyle = (typeof avatars)[number];
export const usernameSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_]{3,20}$/)
  .refine(
    (value) =>
      !/^(bot|legacy_)/i.test(value) &&
      ![
        'admin',
        'administrator',
        'moderator',
        'system',
        'support',
        'playmates',
        'guest',
        'anonymous',
        'root',
      ].includes(value.toLowerCase()),
  );
export const passwordSchema = z.string().min(12).max(128);
export const sessionTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const sessionCookie = 'playmates_player';
export const sessionDays = 365;
export const createPlayerInput = z.strictObject({
  username: usernameSchema,
  avatar: z.enum(avatars),
  password: passwordSchema,
});
export const loginPlayerInput = z.strictObject({
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_]{3,20}$/),
  password: z.string().min(1).max(128),
  revokeOthers: z.boolean().default(false),
});
export function usernameSuggestions(name: string, seed: number) {
  return [seed, seed + 1, seed + 2].map((n) => name.slice(0, 15) + '_' + n);
}
