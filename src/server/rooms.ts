import 'server-only';
import { botSettings } from '@/core/bots/config';
import { hasCardBots, hasSeatReplacement } from '@/games/catalogue';
import type { z } from 'zod';
import { database } from '@/lib/supabase/server';
import {
  type Command,
  type Snapshot,
  type createInput,
} from '@/core/multiplayer/contracts';
import { gameEngines } from '@/games/engine';
import { devEnabled, getGame } from './games';
import { runBotTurn } from './bot-turns';
import { generateRoomCode } from './codes';

type Result = {
  code: string;
  status?: 'lobby' | 'playing';
  roomCode?: string;
  game?: string;
  slug?: string;
  count?: number;
  capacity?: number;
};
export type RoomResponse = Snapshot | Result;
const failure = (code: string): Result => ({ code });
async function rpc<T = Result>(
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await database().rpc(fn, args);
  if (error)
    throw new Error(
      'Database operation failed: ' + fn + ' (' + error.code + ')',
    );
  return data as T;
}
export const getRoom = (actor: string, code: string) =>
  rpc<RoomResponse>('room_snapshot', {
    p_actor: actor,
    p_code: code,
    p_dev: devEnabled(),
  });
export const enterRoom = (
  actor: string,
  code: string,
  admit = true,
  watch = false,
) =>
  watch
    ? rpc('room_watch_poker', { p_actor: actor, p_code: code })
    : rpc('room_admit', {
        p_actor: actor,
        p_code: code,
        p_dev: devEnabled(),
        p_admit: admit,
      });
export const isSnapshot = (room: RoomResponse): room is Snapshot =>
  'players' in room;

export async function activeRoom(actor: string) {
  const { data, error } = await database()
    .from('room_players')
    .select(
      'joined_at,rooms!inner(room_code,room_name,status,expires_at,games!inner(slug))',
    )
    .eq('user_id', actor)
    .eq('membership_status', 'active')
    .neq('rooms.status', 'closed')
    .gt('rooms.expires_at', new Date().toISOString())
    .order('joined_at', { ascending: false })
    .limit(20);
  if (error) throw new Error('Active membership unavailable');
  const rows = data as unknown as {
    rooms: { room_code: string; room_name: string; games: { slug: string } };
  }[];
  return rows.find(({ rooms }) => {
    const game = getGame(rooms.games.slug);
    return game && game.availability !== 'coming-soon';
  })?.rooms;
}
export async function recentGames(actor: string) {
  const { data, error } = await database()
    .from('game_actions')
    .select('created_at,game_sessions!inner(games!inner(slug))')
    .eq('user_id', actor)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw new Error('Game history unavailable');
  const rows = data as unknown as {
    game_sessions: { games: { slug: string } };
  }[];
  return [...new Set(rows.map((row) => row.game_sessions.games.slug))]
    .flatMap((slug) => getGame(slug) ?? [])
    .slice(0, 4);
}
export async function createRoom(
  actor: string,
  input: z.infer<typeof createInput>,
) {
  const game = getGame(input.slug),
    engine = gameEngines[input.slug];
  if (!game || game.availability === 'coming-soon' || !engine)
    return failure('GAME_UNAVAILABLE');
  const config = engine.config.safeParse(input.configuration);
  if (!config.success || input.capacity < game.min || input.capacity > game.max)
    return failure('INVALID_INPUT');
  for (let attempt = 0; attempt < 4; attempt++) {
    const result = await rpc('room_create', {
      p_actor: actor,
      p_game: game.slug,
      p_code: generateRoomCode(),
      p_name: input.name,
      p_max: input.capacity,
      p_config: config.data,
      p_request: input.requestId,
      p_dev: devEnabled(),
    });
    if (result.code !== 'CODE_COLLISION') return result;
  }
  return failure('UNAVAILABLE');
}
export async function roomCommand(actor: string, code: string, input: Command) {
  if (input.op === 'bluff_invite')
    return rpc('room_bluff_authorize', {
      p_actor: actor,
      p_code: code,
      p_target: input.target,
      p_username: input.username,
    });
  if (input.op === 'select_seat')
    return rpc('room_mendikot_seat', {
      p_actor: actor,
      p_code: code,
      p_seat: input.seat,
    });
  if (input.op === 'bot_tick') {
    const room = await getRoom(actor, code);
    if (!isSnapshot(room)) return room;
    const requester = room.players.find(
      (player) => player.id === room.me && !player.botDifficulty,
    );
    if (
      !requester ||
      room.spectator ||
      Date.now() - Date.parse(requester.lastSeen) >= botSettings.takeoverMs
    )
      return failure('OK');
    const session = room.session;
    if (
      room.gameSlug === 'bluff' &&
      session &&
      (session.publicState as { phase?: string }).phase === 'reveal'
    ) {
      const due = (session.publicState as { reveal?: { until: number } }).reveal
        ?.until;
      if (due === undefined || Date.now() < due) return failure('OK');
      return roomCommand(actor, code, {
        op: 'action',
        sessionId: session.id,
        expectedVersion: session.version,
        actionId: crypto.randomUUID(),
        action: { type: 'advance_reveal' },
      });
    }
    if (room.gameSlug === 'mangoose' && session) {
      const begin = session.publicState as {
        phase?: string;
        introUntil?: number;
      };
      if (begin.phase === 'intro') {
        if (begin.introUntil === undefined || Date.now() < begin.introUntil)
          return failure('OK');
        return roomCommand(actor, code, {
          op: 'action',
          sessionId: session.id,
          expectedVersion: session.version,
          actionId: crypto.randomUUID(),
          action: { type: 'advance_intro' },
        });
      }
    }
    if (room.gameSlug === 'poker' && session) {
      const view = session.publicState as {
        phase?: string;
        deadline?: number | null;
      };
      if (room.spectator) return failure('ACCESS_DENIED');
      if (
        view.phase === 'waiting' ||
        (view.deadline != null && Date.now() >= view.deadline)
      ) {
        return roomCommand(actor, code, {
          op: 'action',
          sessionId: session.id,
          expectedVersion: session.version,
          actionId: crypto.randomUUID(),
          action: { type: 'tick' },
        });
      }
    }
    if (room.gameSlug === 'teen-patti' && session) {
      const { deadline, departurePending } = session.publicState as {
        deadline?: number | null;
        departurePending?: boolean;
      };
      if (departurePending || (deadline != null && Date.now() >= deadline))
        return roomCommand(actor, code, {
          op: 'action',
          sessionId: session.id,
          expectedVersion: session.version,
          actionId: crypto.randomUUID(),
          action: { type: 'tick' },
        });
    }
    if (room.gameSlug === 'rummy' && session) {
      const view = session.publicState as {
        deadline?: number | null;
        phase?: string;
      };
      if (
        view.deadline != null &&
        ['draw', 'discard'].includes(view.phase ?? '') &&
        Date.now() >= view.deadline
      ) {
        return roomCommand(actor, code, {
          op: 'action',
          sessionId: session.id,
          expectedVersion: session.version,
          actionId: crypto.randomUUID(),
          action: { type: 'timeout' },
        });
      }
    }
    return runBotTurn(room);
  }
  if (
    input.op === 'add_bot' ||
    input.op === 'remove_bot' ||
    input.op === 'configure_bot'
  ) {
    const { data, error } = await database().rpc('room_manage_bot', {
      p_actor: actor,
      p_code: code,
      p_op: input.op,
      p_difficulty: input.op === 'remove_bot' ? null : input.difficulty,
      p_target: input.op === 'add_bot' ? null : input.target,
    });
    if (error?.code === 'PGRST202') return failure('BOTS_SETUP_REQUIRED');
    if (error)
      throw new Error(
        'Database operation failed: room_manage_bot (' + error.code + ')',
      );
    return data as Result;
  }
  if (input.op === 'react')
    return rpc('room_react', {
      p_actor: actor,
      p_code: code,
      p_emoji: input.emoji,
    });
  if (
    input.op === 'ready' ||
    input.op === 'remove' ||
    input.op === 'heartbeat' ||
    input.op === 'leave'
  ) {
    return rpc('room_change', {
      p_actor: actor,
      p_code: code,
      p_op: input.op,
      p_dev: devEnabled(),
      p_ready: input.op === 'ready' ? input.ready : null,
      p_target: input.op === 'remove' ? input.target : null,
    });
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const room = await getRoom(actor, code);
    if (!isSnapshot(room)) return room;
    if (room.spectator) return failure('ACCESS_DENIED');
    if (input.op !== 'action' && room.hostId !== actor)
      return failure('ACCESS_DENIED');
    const engine = gameEngines[room.gameSlug];
    if (!engine) return failure('GAME_UNAVAILABLE');
    const context = {
      actor,
      host: room.hostId ?? undefined,
      seats: room.players,
      capacity: room.capacity,
      players: room.players.map((player) => player.id),
    };
    let projection = null;
    let action: { type: string } | null = null;
    if (
      input.op === 'end' &&
      hasCardBots(room.gameSlug) &&
      room.session &&
      !(
        room.gameSlug === 'poker'
          ? ['result', 'waiting']
          : ['complete', 'abandoned']
      ).includes((room.session.publicState as { phase?: string })?.phase ?? '')
    )
      return failure('INVALID_ACTION');
    if (input.op === 'start' && room.status === 'lobby') {
      if (
        room.players.length <
          (hasSeatReplacement(room.gameSlug) ? room.capacity : room.minimum) ||
        room.players.some((p) => !p.ready)
      )
        return failure('NOT_READY');
      if (room.gameSlug === 'poker') {
        const legacy = engine.config.safeParse({
          points: room.configuration.points,
        });
        projection = engine.start(legacy.success ? legacy.data : {}, context);
      } else {
        projection = engine.start(room.configuration, context);
      }
    }
    if (input.op === 'action') {
      const { data: existing, error: lookupError } = await database()
        .from('game_actions')
        .select('id,game_sessions!inner(room_id)')
        .eq('session_id', input.sessionId)
        .eq('user_id', actor)
        .eq('action_id', input.actionId)
        .eq('game_sessions.room_id', room.id)
        .maybeSingle();
      if (lookupError) throw new Error('Action lookup failed');
      if (existing) return failure('OK');
      if (room.session?.id !== input.sessionId)
        return failure('SESSION_CHANGED');
      const call =
        room.gameSlug === 'mangoose' &&
        (input.action as { type?: unknown } | null)?.type === 'call_mangoose';
      if (call) {
        const current = room.session.publicState as {
          phase?: string;
          window?: { id: number };
        };
        if (
          current.phase !== 'play' ||
          current.window?.id !== (input.action as { window?: unknown }).window
        )
          return failure('MANGOOSE_EXPIRED');
      }
      if (
        hasCardBots(room.gameSlug) &&
        !call &&
        input.expectedVersion !== room.session.version
      )
        return failure('CONFLICT');
      const { data, error } = await database()
        .from('game_server_states')
        .select('state,version')
        .eq('session_id', input.sessionId)
        .maybeSingle();
      if (error) throw new Error('Game state unavailable');
      if (!data || data.version !== room.session.version) continue;
      const transition = engine.transition(data.state, input.action, context);
      if (!transition) return failure('INVALID_ACTION');
      projection = transition;
      action = transition.action;
    }
    const result = await rpc('game_commit', {
      p_actor: actor,
      p_code: code,
      p_op: input.op,
      p_revision: room.revision,
      p_dev: devEnabled(),
      p_session: input.op === 'start' ? null : input.sessionId,
      p_version: room.session?.version ?? 0,
      p_action_id: input.op === 'action' ? input.actionId : null,
      p_action_type: action?.type ?? null,
      p_action: action,
      p_state: projection?.state ?? null,
      p_public: projection?.publicState ?? null,
      p_private: projection?.privateStates ?? null,
      p_result: projection?.result ?? null,
    });
    if (result.code !== 'CONFLICT') return result;
  }
  return failure('CONFLICT');
}
