import { randomIndex } from '@/core/bots/random';
const randomUUID = () => globalThis.crypto.randomUUID();

export const suits = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export const ranks = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
  'A',
] as const;
export type Suit = (typeof suits)[number];
export type Rank = (typeof ranks)[number];
export type Card = Readonly<
  { id: string; deck: number } & (
    { suit: Suit; rank: Rank } | { suit: null; rank: 'joker' }
  )
>;

export function makeDeck({
  decks = 1,
  jokers = 0,
}: { decks?: number; jokers?: number } = {}): Card[] {
  if (
    !Number.isSafeInteger(decks) ||
    decks < 1 ||
    decks > 100 ||
    !Number.isSafeInteger(jokers) ||
    jokers < 0 ||
    jokers > 10
  )
    throw new RangeError(
      'Deck count must be 1–100 and jokers per deck must be 0–10',
    );
  return Array.from({ length: decks }, (_, deck): Card[] => [
    ...suits.flatMap((suit) =>
      ranks.map((rank) => ({ id: randomUUID(), deck, suit, rank })),
    ),
    ...Array.from({ length: jokers }, () => ({
      id: randomUUID(),
      deck,
      suit: null,
      rank: 'joker' as const,
    })),
  ]).flat();
}
export function duplicateIds(cards: readonly Card[]) {
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const card of cards) {
    if (seen.has(card.id)) duplicates.add(card.id);
    seen.add(card.id);
  }
  return [...duplicates];
}
export function validDeck(
  cards: readonly Card[],
  { decks = 1, jokers = 0 }: { decks?: number; jokers?: number } = {},
) {
  if (
    !Number.isSafeInteger(decks) ||
    decks < 1 ||
    !Number.isSafeInteger(jokers) ||
    jokers < 0 ||
    cards.length !== decks * (52 + jokers) ||
    duplicateIds(cards).length
  )
    return false;
  const faces = new Set<string>(),
    jokerCounts = new Map<number, number>();
  for (const card of cards) {
    if (
      !card.id ||
      !Number.isInteger(card.deck) ||
      card.deck < 0 ||
      card.deck >= decks
    )
      return false;
    if (card.rank === 'joker') {
      const count = (jokerCounts.get(card.deck) ?? 0) + 1;
      if (card.suit !== null || count > jokers) return false;
      jokerCounts.set(card.deck, count);
    } else {
      if (!suits.includes(card.suit) || !ranks.includes(card.rank))
        return false;
      const face = [card.deck, card.suit, card.rank].join(':');
      if (faces.has(face)) return false;
      faces.add(face);
    }
  }
  return true;
}
export function shuffle<T>(cards: readonly T[]): T[] {
  const result = [...cards];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomIndex(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
export function draw<T>(deck: readonly T[], count = 1) {
  if (!Number.isSafeInteger(count) || count < 0 || count > deck.length)
    throw new RangeError('Invalid draw count');
  return { drawn: deck.slice(0, count), remaining: deck.slice(count) };
}
export function deal<T>(
  deck: readonly T[],
  players: number,
  cardsPerPlayer: number,
) {
  if (
    !Number.isSafeInteger(players) ||
    players < 1 ||
    players > 100 ||
    !Number.isSafeInteger(cardsPerPlayer) ||
    cardsPerPlayer < 0
  )
    throw new RangeError('Invalid deal configuration');
  const { drawn, remaining } = draw(deck, players * cardsPerPlayer);
  const hands = Array.from({ length: players }, (): T[] => []);
  drawn.forEach((card, index) => hands[index % players].push(card));
  return { hands, remaining };
}
export function discard(
  hand: readonly Card[],
  pile: readonly Card[],
  id: string,
) {
  const card = hand.find((item) => item.id === id);
  if (!card || pile.some((item) => item.id === id))
    throw new RangeError('Cannot discard that card');
  return { hand: hand.filter((item) => item.id !== id), pile: [card, ...pile] };
}
export function sortHand(
  hand: readonly Card[],
  ranking: Readonly<Partial<Record<Card['rank'], number>>> = {},
) {
  const score = (card: Card) =>
    ranking[card.rank] ??
    (card.rank === 'joker' ? ranks.length : ranks.indexOf(card.rank));
  return [...hand].sort(
    (a, b) =>
      score(a) - score(b) ||
      (a.suit ? suits.indexOf(a.suit) : suits.length) -
        (b.suit ? suits.indexOf(b.suit) : suits.length) ||
      a.deck - b.deck,
  );
}
