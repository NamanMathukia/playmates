import { suitSymbols } from '../trick-card';
import type { Card, Rank } from '@/engines/card-engine/cards';
import { isJoker } from './rules';

export const faceLabel = (card: Card, wild: Rank) =>
  card.suit
    ? card.rank +
      ' of ' +
      card.suit +
      (card.rank === wild ? ' (wild joker)' : '')
    : 'Printed Joker';
export function RummyFace({ card, wild }: { card: Card; wild: Rank }) {
  return (
    <span
      className={
        card.suit === 'hearts' || card.suit === 'diamonds' ? 'panch-red' : ''
      }
    >
      {card.rank === 'joker' ? '★' : card.rank}
      <span>{card.suit ? suitSymbols[card.suit] : 'Joker'}</span>
      {card.suit && isJoker(card, wild) && <small>Wild</small>}
    </span>
  );
}
