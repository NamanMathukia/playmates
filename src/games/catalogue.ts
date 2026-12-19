export const categories = [
  ['all', 'All games'],
  ['cards', 'Card games'],
  ['board', 'Board games'],
  ['party', 'Party games'],
  ['strategy', 'Strategy games'],
  ['puzzles', 'Puzzles'],
  ['quizzes', 'Quizzes'],
] as const;
export type Game = {
  slug: string;
  name: string;
  description: string;
  category: (typeof categories)[number][0];
  art: 'bluff' | 'mendikot' | 'rummy' | 'judgement' | 'lab' | 'panch';
  min: number;
  max: number;
  availability: 'coming-soon' | 'development' | 'available';
  identifier?: string;
  difficulty?: string;
  duration?: string;
  rules?: string;
  options?: {
    key: string;
    label: string;
    min: number;
    max: number;
    value: number;
  }[];
};
export const catalogue: Game[] = [
  {
    identifier: 'GAME_001',
    slug: 'do-teen-panch',
    name: 'Do Teen Panch',
    description:
      'A classic Indian three-player card game where every trick counts. Choose your trump, outsmart your mates and turn every round into a strategic battle.',
    category: 'cards',
    art: 'panch',
    min: 3,
    max: 3,
    availability: 'available',
    duration: 'Flexible',
    difficulty: 'Medium',
    rules:
      'Three players, ten tricks, and targets of five, three and two. Choose trump after the deal and follow the effective suit. Both special sevens are trump.',
  },
  {
    slug: 'bluff',
    name: 'Bluff',
    description: 'Keep a straight face. Your friends are watching.',
    category: 'cards',
    art: 'bluff',
    min: 3,
    max: 8,
    availability: 'coming-soon',
  },
  {
    slug: 'mendikot',
    name: 'Mendikot',
    description: 'Find your partner and go after the tens.',
    category: 'cards',
    art: 'mendikot',
    min: 4,
    max: 4,
    availability: 'coming-soon',
  },
  {
    slug: 'rummy',
    name: 'Rummy',
    description: 'Find your sets, make your runs, and beat the table.',
    category: 'cards',
    art: 'rummy',
    min: 2,
    max: 6,
    availability: 'coming-soon',
  },
  {
    slug: 'judgement',
    name: 'Judgement',
    description: 'Call your tricks, then see if you can pull it off.',
    category: 'cards',
    art: 'judgement',
    min: 3,
    max: 6,
    availability: 'coming-soon',
  },
  {
    slug: 'multiplayer-test',
    name: 'Multiplayer Test Room',
    description:
      'Open a private table and try a synchronized counter with friends.',
    category: 'party',
    art: 'lab',
    min: 2,
    max: 8,
    availability: 'development',
    options: [
      { key: 'target', label: 'Counter target', min: 5, max: 100, value: 20 },
    ],
    rules:
      'Ready up and have the host start the session. Each player can increment the same counter. Reach the configured target together.',
  },
];
export const categoryName = (category: Game['category']) =>
  categories.find(([id]) => id === category)?.[1];
export const availabilityName = (game: Game) =>
  ({
    'coming-soon': 'Coming soon',
    development: 'Development only',
    available: 'Available',
  })[game.availability];
