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
  art:
    | 'bluff'
    | 'mendikot'
    | 'rummy'
    | 'judgement'
    | 'lab'
    | 'panch'
    | 'satti'
    | 'mangoose'
    | 'poker';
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
    choices?: { value: number; label: string }[];
  }[];
};
export const hasCardBots = (slug: string) =>
  slug === 'do-teen-panch' ||
  slug === 'satti-atthi' ||
  slug === 'mendikot' ||
  slug === 'bluff' ||
  slug === 'mangoose' ||
  slug === 'rummy' ||
  slug === 'teen-patti' ||
  slug === 'poker';
export const hasSeatReplacement = (slug: string) =>
  slug === 'bluff' ||
  slug === 'mangoose' ||
  slug === 'rummy' ||
  slug === 'teen-patti';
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
    slug: 'satti-atthi',
    name: 'Satti Atthi (7–8)',
    category: 'cards',
    art: 'satti',
    min: 2,
    max: 2,
    availability: 'available',
    duration: 'Flexible',
    description:
      'A two-player trick-taking game with layered cards, rotating targets, and blind exchanges.',
    rules:
      'The player with target 8 chooses trump and leads. Follow suit across hand and table, or play any available card if you cannot follow suit. Covered cards turn face up after the trick. Score tricks minus target across as many rounds as both players agree to play.',
  },
  {
    slug: 'bluff',
    name: 'Bluff',
    description:
      'Play face-down cards, challenge suspicious declarations, and race to empty your hand.',
    category: 'cards',
    art: 'bluff',
    min: 2,
    max: 12,
    availability: 'available',
    options: [
      { key: 'decks', label: 'Number of decks', min: 1, max: 4, value: 1 },
    ],
    rules:
      'Declare one rank and play any cards face down. On your turn, match the declared rank, pass, or challenge the latest play. An empty hand only earns a place once its last declaration is resolved.',
  },
  {
    slug: 'mendikot',
    name: 'Mendikot',
    description:
      'Play in two teams of two and capture the four tens. Choose Open Trump or discover trump during play.',
    category: 'cards',
    art: 'mendikot',
    min: 4,
    max: 4,
    availability: 'available',
    rules:
      'Follow the lead suit if you can. If you cannot follow, you may discard or trump. Capture all four tens for Mendikot. Otherwise, more tens wins, with tricks breaking a two–two tie.',
  },
  {
    slug: 'mangoose',
    name: 'Mangoose',
    category: 'cards',
    art: 'mangoose',
    min: 2,
    max: 4,
    availability: 'available',
    duration: 'Flexible',
    description:
      'Build the center, transfer cards around the table, and watch for missed moves.',
    rules:
      'Empty both personal piles to win. Build the center ace to king, or transfer to an opponent’s next rank. Call Mangoose when someone misses a compulsory move.',
  },
  {
    slug: 'rummy',
    name: 'Rummy',
    description:
      'Draw, group, and declare in 13-card Indian Points Rummy. The lowest match score wins.',
    category: 'cards',
    art: 'rummy',
    min: 2,
    max: 6,
    availability: 'available',
    rules:
      'Make at least two sequences including one pure sequence, and group all 13 cards before declaring.',
    options: [
      {
        key: 'rounds',
        label: 'Match length',
        min: 0,
        max: 10,
        value: 1,
        choices: [
          { value: 1, label: 'One round' },
          { value: 3, label: '3 rounds' },
          { value: 5, label: '5 rounds' },
          { value: 10, label: '10 rounds' },
          { value: 0, label: 'Unlimited' },
        ],
      },
      {
        key: 'seconds',
        label: 'Time per draw or discard',
        min: 30,
        max: 60,
        value: 30,
        choices: [
          { value: 30, label: '30 seconds' },
          { value: 60, label: '60 seconds' },
        ],
      },
    ],
  },
  {
    slug: 'teen-patti',
    name: 'Teen Patti',
    description:
      'Play Classic Teen Patti and eleven variations with friends, bots, and free match-only playpoints.',
    category: 'cards',
    art: 'rummy',
    min: 3,
    max: 10,
    availability: 'available',
    rules: 'Compare hands, build the round pot, and score across a match.',
  },
  {
    slug: 'poker',
    name: 'Poker',
    description:
      'No-Limit Texas Hold’em with friends, bots and free virtual playpoints.',
    category: 'cards',
    art: 'poker',
    min: 2,
    max: 10,
    availability: 'available',
    rules:
      'Use any five cards from your two private cards and the five shared cards.',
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
