export const difficulties = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof difficulties)[number];
export const botSettings = {
  delayMs: 1400,
  takeoverMs: 30000,
  heartbeatMs: 10000,
  searchSamples: 16,
  searchMs: 18,
  concurrentSearches: 4,
} as const;
export type BotStrategy<Observation, Action> = (
  observation: Observation,
  difficulty: Difficulty,
) => Action | null;
