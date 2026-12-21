import type { Snapshot } from '@/core/multiplayer/contracts';
import { botTurn } from '@/games/do-teen-panch/bot-turn';

export function roomBotTurn(room: Snapshot, now: number) {
  if (!room.session) return;
  const state = room.session.publicState as Parameters<typeof botTurn>[0];
  if (
    room.gameSlug === 'bluff' &&
    (state.phase as string) === 'challenge_select'
  ) {
    return botTurn({ ...state, phase: 'play' }, room.players, now);
  }
  if (room.gameSlug === 'poker') {
    return room.players.find((p) => p.id === state.active && p.botDifficulty);
  }
  if (room.gameSlug === 'teen-patti') {
    if (!['play', 'sideshow'].includes(state.phase)) return;
    return room.players.find(
      (player) => player.id === state.active && player.botDifficulty,
    );
  }
  if (room.gameSlug === 'rummy' && ['draw', 'discard'].includes(state.phase)) {
    return botTurn({ ...state, phase: 'play' }, room.players, now);
  }
  return botTurn(state, room.players, now);
}
