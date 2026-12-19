import { expect, it } from 'vitest';
import { difficulties, type Difficulty } from '@/core/bots/config';
import { simulate } from '@/games/do-teen-panch/simulation';

it.skipIf(!process.env.PLAYMATES_BOT_BENCH)(
  'benchmarks seeded bot matchups',
  () => {
    const { games, rounds, seed, samples, modes } = JSON.parse(
      process.env.PLAYMATES_BOT_BENCH!,
    );
    for (const mode of modes as [Difficulty, Difficulty, Difficulty][]) {
      expect(mode.every((d) => difficulties.includes(d))).toBe(true);
      const result = simulate({
        games,
        rounds,
        seed,
        samples,
        difficulties: mode,
      });
      console.log(JSON.stringify({ mode, seed, samples, ...result }));
      expect(result).toMatchObject({
        games,
        rounds: games * rounds,
        deadlocks: 0,
        invalid: 0,
        invariantFailures: 0,
      });
    }
  },
  180000,
);
