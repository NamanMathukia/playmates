import { z } from 'zod';
import { ranks, suits } from '@/engines/card-engine/cards';

export const disclaimer =
  'Teen Patti on PlayMates is a free recreational card game. Playpoints have no monetary value and cannot be purchased, transferred, redeemed or exchanged for money or prizes.';
export const modes = [
  {
    name: 'Classic',
    cards: 3,
    category: 'Standard',
    difficulty: 'Easy',
    rules: 'The strongest three-card hand wins. There are no jokers.',
    example: 'A♠ A♥ A♦ beats K♠ Q♠ J♠.',
  },
  {
    name: 'Joker',
    cards: 3,
    category: 'Joker variations',
    difficulty: 'Easy',
    rules: 'Cards matching the public indicator rank are wild.',
    example: 'With 8♣ showing, Q♠ Q♥ 8♦ can make three Queens.',
  },
  {
    name: 'AK47',
    cards: 3,
    category: 'Joker variations',
    difficulty: 'Medium',
    rules: 'All Aces, Kings, Fours and Sevens are wild.',
    example: '9♠ 9♥ K♦ can make three Nines.',
  },
  {
    name: 'Lowest Joker',
    cards: 3,
    category: 'Joker variations',
    difficulty: 'Medium',
    rules:
      'All cards tied for the lowest original rank in your hand are wild. Ace is high.',
    example: 'Q♠ 4♥ 4♦ can make three Queens.',
  },
  {
    name: 'Highest Joker',
    cards: 3,
    category: 'Joker variations',
    difficulty: 'Medium',
    rules:
      'All cards tied for the highest original rank in your hand are wild. Ace is high.',
    example: 'A♠ 6♥ 6♦ can make three Sixes.',
  },
  {
    name: 'Revolving Joker',
    cards: 3,
    category: 'Joker variations',
    difficulty: 'Hard',
    rules:
      'The three indicator ranks are wild. The indicators change whenever a player packs and play continues.',
    example: 'With 3♣ 7♥ J♦ showing, all Threes, Sevens and Jacks are wild.',
  },
  {
    name: 'Zandu',
    cards: 3,
    category: 'Joker variations',
    difficulty: 'Hard',
    rules:
      'The indicator stays hidden until everyone acts or an automatic Show requires it. Sideshow unlocks after the reveal.',
    example: 'If Q♣ is revealed, all Queens become wild.',
  },
  {
    name: 'Pack Jack',
    cards: 3,
    category: 'Joker variations',
    difficulty: 'Hard',
    rules:
      'The three indicator ranks are wild. A player who packs reveals their hand as the new indicators if play continues. This includes the losing hand in a sideshow.',
    example:
      'If 2♣ 9♠ K♥ become the indicators, Twos, Nines and Kings are wild.',
  },
  {
    name: 'Muflis',
    cards: 3,
    category: 'Special variations',
    difficulty: 'Medium',
    rules:
      'The weakest category and rank win. The usual physical suit order breaks ties.',
    example: '7♠ 4♥ 2♣ beats A♠ A♥ A♦.',
  },
  {
    name: 'Best of Four',
    cards: 4,
    category: 'Special variations',
    difficulty: 'Medium',
    rules:
      'The best three of your four cards determine your hand. There are no jokers.',
    example: 'A♠ A♥ A♦ 5♣ plays as three Aces.',
  },
  {
    name: 'Cobra',
    cards: 1,
    category: 'Special variations',
    difficulty: 'Hard',
    rules:
      'You see everyone else’s card. Your own stays hidden until Show. Highest rank wins, then suit. Viewing and sideshow are unavailable.',
    example: 'A♣ beats K♠.',
  },
  {
    name: 'Bust Card',
    cards: 3,
    category: 'Special variations',
    difficulty: 'Medium',
    rules:
      'Players holding the public Bust rank pack automatically. The strongest surviving hand wins. If everyone busts, the round is redealt.',
    example: 'With 6♠ showing, any Six busts its holder.',
  },
] as const;
export const modeId = z
  .number()
  .int()
  .min(0)
  .max(modes.length - 1);
export const card = z.object({
  id: z.uuid(),
  deck: z.number().int(),
  rank: z.enum(ranks),
  suit: z.enum(suits),
});
export type Card = z.infer<typeof card>;
export const config = z.strictObject({
  rounds: z.number().int().min(5).max(20).default(10),
  points: z.number().int().min(5000).max(20000).default(10000),
  strategy: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(0),
  mode: modeId.default(0),
  pool: z.number().int().min(1).max(4095).default(4095),
});
export const boot = (points: number) => Math.floor((points + 99) / 100);
export const limit = (points: number, seats: number) =>
  Math.floor((points * seats) / 2);
export const inPool = (pool: number, mode: number) =>
  Boolean(pool & (1 << mode));
