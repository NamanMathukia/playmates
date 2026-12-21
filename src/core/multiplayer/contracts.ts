import { hasSeatReplacement } from '@/games/catalogue';
import { difficulties, type Difficulty } from '@/core/bots/config';
import { z } from 'zod';

export const codePattern = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/;
export function parseRoomCode(value: string, origin?: string): string | null {
  let candidate = value.trim();
  if (candidate.includes('/')) {
    try {
      const url = new URL(candidate);
      if (
        !['https:', 'http:'].includes(url.protocol) ||
        (origin && url.origin !== origin)
      )
        return null;
      candidate = /^\/room\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? '';
    } catch {
      return null;
    }
  }
  const code = candidate.toUpperCase();
  return codePattern.test(code) ? code : null;
}
export function safeDestination(value: unknown) {
  if (typeof value !== 'string') return '/games';
  const match = /^\/room\/([a-zA-Z0-9]{8})$/.exec(value);
  const code = match && parseRoomCode(match[1]);
  if (code) return '/room/' + code;
  if (
    ['/join', '/profile', '/feedback'].includes(value) ||
    /^\/games\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/host)?$/.test(value)
  )
    return value;
  return '/games';
}
export const events = [
  'player_joined',
  'player_left',
  'player_ready',
  'player_unready',
  'player_disconnected',
  'player_reconnected',
  'host_changed',
  'player_removed',
  'room_updated',
  'game_started',
  'game_state_updated',
  'game_ended',
  'room_closed',
] as const;
export const createInput = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
    name: z.string().trim().min(2).max(50),
    capacity: z.number().int().min(2).max(16),
    requestId: z.uuid(),
    configuration: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
const scope = { sessionId: z.uuid() };
export const reactionEmoji = [
  '😂',
  '😎',
  '😮',
  '👏',
  '🔥',
  '😭',
  '🤔',
  '🙌',
] as const;
export const roomInput = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('add_bot'),
    difficulty: z.enum(difficulties),
  }),
  z.strictObject({
    op: z.literal('configure_bot'),
    difficulty: z.enum(difficulties),
    target: z.uuid(),
  }),
  z.strictObject({ op: z.literal('remove_bot'), target: z.uuid() }),
  z.strictObject({ op: z.literal('bot_tick') }),
  z.strictObject({
    op: z.literal('bluff_invite'),
    target: z.uuid(),
    username: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_]{3,20}$/),
  }),
  z.strictObject({
    op: z.literal('select_seat'),
    seat: z.number().int().min(1).max(4),
  }),

  z.object({ op: z.literal('react'), emoji: z.enum(reactionEmoji) }).strict(),
  z.object({ op: z.literal('ready'), ready: z.boolean() }).strict(),
  z.object({ op: z.literal('remove'), target: z.uuid() }).strict(),
  z.object({ op: z.literal('leave') }).strict(),
  z.object({ op: z.literal('heartbeat') }).strict(),
  z.object({ op: z.literal('start') }).strict(),
  z.object({ op: z.literal('end'), ...scope }).strict(),
  z
    .object({
      op: z.literal('action'),
      ...scope,
      actionId: z.uuid(),
      expectedVersion: z.number().int().nonnegative().optional(),
      action: z.unknown(),
    })
    .strict(),
]);
export type Command = z.infer<typeof roomInput>;
export type Snapshot = {
  code: 'OK';
  id: string;
  roomCode: string;
  name: string;
  gameSlug: string;
  status: 'lobby' | 'playing';
  hostId: string;
  capacity: number;
  minimum: number;
  revision: number;
  me: string;
  spectator?: boolean;
  expiresAt: string;
  configuration: Record<string, unknown>;
  reaction?: { player: string; emoji: string; until: number } | null;
  players: {
    id: string;
    name: string;
    avatar: string | null;
    avatarStyle?: string;
    seat: number;
    ready: boolean;
    lastSeen: string;
    botDifficulty?: Difficulty | null;
    inheritsStack?: boolean;
  }[];
  session: {
    id: string;
    version: number;
    updatedAt?: string;
    publicState: unknown;
    privateState: unknown;
  } | null;
};
export const canStart = (room: Snapshot) =>
  room.status === 'lobby' &&
  room.hostId === room.me &&
  room.players.length >=
    (hasSeatReplacement(room.gameSlug) ? room.capacity : room.minimum) &&
  room.players.every((player) => player.ready);
export const newerSnapshot = (previous: Snapshot, next: Snapshot) =>
  next.id === previous.id && next.revision >= previous.revision;
