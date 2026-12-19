import { describe, expect, it } from 'vitest';
import {
  deal,
  discard,
  draw,
  duplicateIds,
  makeDeck,
  shuffle,
  sortHand,
  validDeck,
} from '@/engines/card-engine/cards';

describe('card utilities', () => {
  it('makes unique standard cards and configurable multi-deck packs', () => {
    const single = makeDeck(),
      multi = makeDeck({ decks: 2, jokers: 2 });
    expect(single).toHaveLength(52);
    expect(multi).toHaveLength(108);
    expect(multi.filter((card) => card.rank === 'joker')).toHaveLength(4);
    expect(validDeck(single)).toBe(true);
    expect(validDeck(multi, { decks: 2, jokers: 2 })).toBe(true);
    expect(new Set([...single, ...multi].map((card) => card.id)).size).toBe(
      160,
    );
    expect(() => makeDeck({ decks: 0 })).toThrow(RangeError);
    expect(() => makeDeck({ jokers: 1.5 })).toThrow(RangeError);
  });
  it('detects repeated IDs and repeated faces with different IDs', () => {
    const deck = makeDeck();
    expect(duplicateIds([...deck, deck[0], deck[0]])).toEqual([deck[0].id]);
    expect(validDeck([...deck.slice(1), deck[1]])).toBe(false);
    expect(validDeck([...deck.slice(1), { ...deck[1], id: deck[0].id }])).toBe(
      false,
    );
    expect(validDeck(deck.slice(1))).toBe(false);
  });
  it('shuffles without dropping, duplicating or mutating cards', () => {
    const deck = makeDeck(),
      original = [...deck];
    const shuffled = shuffle(deck);
    expect(shuffled).not.toBe(deck);
    expect(shuffled).toHaveLength(deck.length);
    expect(new Set(shuffled)).toEqual(new Set(deck));
    expect(deck).toEqual(original);
    expect(shuffle([])).toEqual([]);
  });
  it('deals round robin and draws from the top without mutating the input', () => {
    const deck = [1, 2, 3, 4, 5, 6, 7];
    expect(deal(deck, 3, 2)).toEqual({
      hands: [
        [1, 4],
        [2, 5],
        [3, 6],
      ],
      remaining: [7],
    });
    expect(draw(deck, 2)).toEqual({
      drawn: [1, 2],
      remaining: [3, 4, 5, 6, 7],
    });
    expect(draw(deck, 0).remaining).toEqual(deck);
    expect(() => draw(deck, 8)).toThrow(RangeError);
    expect(() => deal(deck, 0, 1)).toThrow(RangeError);
  });
  it('discards from a hand and sorts using default and overridden ranks', () => {
    const deck = makeDeck();
    const two = deck[0],
      ace = deck[12];
    const hand = [ace, two];
    expect(sortHand(hand)).toEqual([two, ace]);
    expect(sortHand([two, ace], { A: -1 })).toEqual([ace, two]);
    expect(hand).toEqual([ace, two]);
    expect(discard(hand, [], two.id)).toEqual({ hand: [ace], pile: [two] });
    expect(() => discard(hand, [two], two.id)).toThrow(RangeError);
    expect(() => discard(hand, [], 'missing')).toThrow(RangeError);
  });
});
