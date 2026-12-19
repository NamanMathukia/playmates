import { seededIndex, shuffled } from '@/core/bots/random';
import type { Difficulty } from '@/core/bots/config';
import { assertState, createGame, type State } from './definition';
import { decide, observe } from './bot';

export function simulate({
  games,
  rounds,
  seed,
  difficulties,
  samples,
}: {
  games: number;
  rounds: number;
  seed: number;
  difficulties: readonly [Difficulty, Difficulty, Difficulty];
  samples: number;
}) {
  const index = seededIndex(seed);
  let nonce = 0;
  const engine = createGame({
    shuffle: (items) => shuffled(items, index),
    token: () => '00000000-0000-4000-8000-' + String(++nonce).padStart(12, '0'),
    now: () => 0,
  });
  const ids = ['a', 'b', 'c'];
  const metrics = {
    games: 0,
    rounds: 0,
    tricks: 0,
    ties: 0,
    invalid: 0,
    deadlocks: 0,
    invariantFailures: 0,
    timeouts: 0,
    fallbacks: 0,
    decisions: 0,
    decisionMs: 0,
    maxDecisionMs: 0,
  };
  const byDifficulty = Object.fromEntries(
    ['easy', 'medium', 'hard'].map((d) => [
      d,
      { played: 0, wins: 0, tricks: 0, surplus: 0 },
    ]),
  ) as Record<
    Difficulty,
    { played: number; wins: number; tricks: number; surplus: number }
  >;
  for (let game = 0; game < games; game++) {
    const difficulty = (id: string) =>
      difficulties[(ids.indexOf(id) + game) % 3];
    let state = engine.initial({}, { players: ids });
    for (
      let steps = 0;
      state.phase !== 'complete' && steps < rounds * 85;
      steps++
    ) {
      const actor =
        state.phase === 'vote'
          ? ids.find((id) => !state.votes.includes(id))!
          : state.active;
      const started = performance.now();
      const observation = observe(state, actor);
      const action =
        state.phase === 'vote' && state.round >= rounds
          ? { type: 'end_game' as const }
          : decide(observation, difficulty(actor), {
              index,
              samples,
              now: () => 0,
              report: (fallback) => {
                if (fallback) metrics.fallbacks++;
              },
            });
      const elapsed = performance.now() - started;
      metrics.decisions++;
      metrics.decisionMs += elapsed;
      metrics.maxDecisionMs = Math.max(metrics.maxDecisionMs, elapsed);
      if (!action) {
        metrics.deadlocks++;
        break;
      }
      let next: State | null;
      try {
        next = engine.apply(state, action, { actor, players: ids });
        if (next) assertState(next);
      } catch {
        metrics.invariantFailures++;
        break;
      }
      if (!next) {
        metrics.invalid++;
        break;
      }
      state = next;
    }
    if (state.phase !== 'complete') {
      if (!metrics.invalid && !metrics.invariantFailures) metrics.deadlocks++;
      continue;
    }
    const result = engine.result(state)!;
    metrics.games++;
    metrics.rounds += result.history.length;
    metrics.tricks += result.history.length * 10;
    if (result.winners.length > 1) metrics.ties++;
    for (const id of ids) {
      const stats = byDifficulty[difficulty(id)];
      stats.played++;
      stats.wins += Number(result.winners.includes(id)) / result.winners.length;
      stats.tricks += result.history.reduce(
        (n, round) => n + round.scores.find((p) => p.id === id)!.won,
        0,
      );
      stats.surplus += result.history.reduce(
        (n, round) => n + round.scores.find((p) => p.id === id)!.difference,
        0,
      );
    }
  }
  return {
    ...metrics,
    averageDecisionMs: metrics.decisionMs / Math.max(1, metrics.decisions),
    byDifficulty,
  };
}
