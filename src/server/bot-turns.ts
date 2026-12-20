import 'server-only';
import { randomUUID } from 'node:crypto';
import { botSettings } from '@/core/bots/config';
import type { Snapshot } from '@/core/multiplayer/contracts';
import { database } from '@/lib/supabase/server';
import { decide, decideOnline, observe } from '@/games/do-teen-panch/bot';
import { botTurn } from '@/games/do-teen-panch/bot-turn';
import {
  doTeenPanch,
  type PublicState,
} from '@/games/do-teen-panch/definition';
import { hasCardBots } from '@/games/catalogue';
import { sattiAtthi } from '@/games/satti-atthi/definition';
import { decideSattiAtthi } from '@/games/satti-atthi/bot';
import { mendikot } from '@/games/mendikot/definition';
import { decideMendikot } from '@/games/mendikot/bot';
import { bluff } from '@/games/bluff/definition';
import { decideBluff } from '@/games/bluff/bot';
import { gameEngines } from '@/games/engine';

export async function runBotTurn(room: Snapshot) {
  const session = room.session;
  if (!hasCardBots(room.gameSlug) || !session || !session.updatedAt)
    return { code: 'OK' };
  const now = Date.now();
  if (now - Date.parse(session.updatedAt) < botSettings.delayMs)
    return { code: 'OK' };
  const seat = botTurn(session.publicState as PublicState, room.players, now);
  if (!seat || seat.id === room.me) return { code: 'OK' };
  const db = database();
  const { data: claimed, error: claimError } = await db.rpc('room_claim_bot', {
    p_actor: room.me,
    p_code: room.roomCode,
    p_session: session.id,
    p_version: session.version,
  });
  if (claimError) throw new Error('Bot decision lease unavailable');
  if (!claimed) return { code: 'OK' };
  const { data, error } = await db
    .from('game_server_states')
    .select('state,version')
    .eq('session_id', session.id)
    .maybeSingle();
  if (error) throw new Error('Bot state unavailable');
  if (!data || data.version !== session.version) return { code: 'CONFLICT' };
  const context = {
    actor: seat.id,
    players: room.players.map((player) => player.id),
  };
  const engine = gameEngines[room.gameSlug];
  let transition;
  if (room.gameSlug === 'bluff') {
    const state = bluff.state.parse(data.state);
    const action = decideBluff(
      bluff.publicState(state),
      bluff.privateState(state, seat.id),
      seat.botDifficulty ?? 'medium',
    );
    transition = action && engine.transition(state, action, context);
  } else if (room.gameSlug === 'mendikot') {
    const state = mendikot.state.parse(data.state);
    const action = decideMendikot(
      mendikot.publicState(state),
      mendikot.privateState(state, seat.id),
      seat.botDifficulty ?? 'medium',
    );
    transition = action && engine.transition(state, action, context);
  } else if (room.gameSlug === 'satti-atthi') {
    const state = sattiAtthi.state.parse(data.state);
    const action = decideSattiAtthi(
      sattiAtthi.publicState(state),
      sattiAtthi.privateState(state, seat.id),
      seat.botDifficulty ?? 'medium',
    );
    transition = action && engine.transition(state, action, context);
  } else {
    const state = doTeenPanch.state.parse(data.state);
    const observation = observe(state, seat.id);
    try {
      const action = await decideOnline(
        observation,
        seat.botDifficulty ?? 'medium',
      );
      transition = action && engine.transition(state, action, context);
    } catch {
      console.error('Bot decision failed for an active room phase');
    }
    if (!transition) {
      const safe = decide(observation, 'easy');
      transition = safe && engine.transition(state, safe, context);
    }
  }
  if (!transition) return { code: 'INVALID_ACTION' };
  const { data: result, error: commitError } = await db.rpc('game_commit_bot', {
    p_requester: room.me,
    p_bot: seat.id,
    p_code: room.roomCode,
    p_session: session.id,
    p_revision: room.revision,
    p_version: session.version,
    p_action_id: randomUUID(),
    p_action_type: transition.action.type,
    p_action: transition.action,
    p_state: transition.state,
    p_public: transition.publicState,
    p_private: transition.privateStates,
    p_result: transition.result,
    p_grace_ms: botSettings.takeoverMs,
    p_delay_ms: botSettings.delayMs,
  });
  if (commitError) throw new Error('Bot action commit failed');
  return result as { code: string };
}
