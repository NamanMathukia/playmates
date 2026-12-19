import { botSettings, type Difficulty } from '@/core/bots/config';
import type { PublicState } from './definition';

export type BotSeat = {
  id: string;
  botDifficulty?: Difficulty | null;
  lastSeen: string;
};
export function botTurn(state: PublicState, seats: BotSeat[], now: number) {
  if (state.phase === 'vote') {
    return seats.find(
      (seat) => seat.botDifficulty && !state.votes.includes(seat.id),
    );
  }
  if (!['trump', 'fetch', 'return', 'play'].includes(state.phase)) return;
  const active = seats.find((seat) => seat.id === state.active);
  if (
    active &&
    (active.botDifficulty ||
      now - Date.parse(active.lastSeen) >= botSettings.takeoverMs)
  )
    return active;
}
