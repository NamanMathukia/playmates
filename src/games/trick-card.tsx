import { cards } from './do-teen-panch/rules';
export const suitSymbols = {
  hearts: '♥',
  spades: '♠',
  diamonds: '♦',
  clubs: '♣',
};
export function cardFace(id: string) {
  const card = cards.get(id);
  return card ? (
    <span
      className={
        card.suit === 'hearts' || card.suit === 'diamonds' ? 'panch-red' : ''
      }
    >
      {card.rank}
      <span>{suitSymbols[card.suit]}</span>
    </span>
  ) : null;
}
