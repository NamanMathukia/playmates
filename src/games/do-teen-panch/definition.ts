import { shuffled } from '@/core/bots/random';
import { z } from 'zod';
import { deal } from '@/engines/card-engine/cards';
import {
  deck,
  suitSchema,
  legalCards,
  returnCards,
  winner,
  rotate,
  exchangeQueue,
} from './rules';
const player = z.object({
  id: z.string(),
  target: z.union([z.literal(5), z.literal(3), z.literal(2)]),
  hand: z.array(z.string()),
  won: z.number().int(),
  total: z.number().int(),
});
const play = z.object({ player: z.string(), card: z.string() });
const exchange = z.object({ from: z.string(), to: z.string() });
const state = z.object({
  phase: z.enum([
    'trump',
    'fetch',
    'return',
    'play',
    'vote',
    'complete',
    'abandoned',
  ]),
  round: z.number().int(),
  players: z.array(player).length(3),
  trump: suitSchema.nullable(),
  active: z.string(),
  trick: z.array(play),
  completed: z.array(
    z.object({
      plays: z.array(play),
      winner: z.string(),
      resolvedAt: z.number(),
    }),
  ),
  history: z.array(
    z.object({
      round: z.number(),
      scores: z.array(
        z.object({
          id: z.string(),
          target: z.number(),
          won: z.number(),
          difference: z.number(),
          total: z.number(),
        }),
      ),
    }),
  ),
  queue: z.array(exchange),
  tokens: z.record(z.string(), z.string()),
  pending: z.string().nullable(),
  votes: z.array(z.string()),
  knowledge: z.record(z.string(), z.record(z.string(), z.string())).optional(),
});
export type State = z.infer<typeof state>;
const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('select_trump'), suit: suitSchema }),
  z.strictObject({ type: z.literal('fetch_card'), token: z.uuid() }),
  z.strictObject({ type: z.literal('return_card'), card: z.string() }),
  z.strictObject({ type: z.literal('play_card'), card: z.string() }),
  z.strictObject({ type: z.literal('continue_round') }),
  z.strictObject({ type: z.literal('end_game') }),
]);
export type Action = z.infer<typeof action>;
const order = (s: State) =>
  [...s.players].sort((a, b) => b.target - a.target).map((p) => p.id);
const get = (s: State, id: string) => s.players.find((p) => p.id === id)!;
const finalists = (s: State) =>
  s.players
    .filter((p) => p.total === Math.max(...s.players.map((p) => p.total)))
    .map((p) => p.id);
type Random = {
  shuffle: <T>(items: readonly T[]) => T[];
  token: () => string;
  now?: () => number;
};
const defaultRandom = {
  shuffle: shuffled,
  token: () => globalThis.crypto.randomUUID(),
};
function round(
  players: State['players'],
  history: State['history'],
  random: Random,
): State {
  const { hands } = deal(random.shuffle(deck.map((c) => c.id)), 3, 10);
  return {
    phase: 'trump',
    round: history.length + 1,
    players: players.map((p, i) => ({ ...p, hand: hands[i], won: 0 })),
    trump: null,
    active: players.find((p) => p.target === 5)!.id,
    trick: [],
    completed: [],
    history,
    queue: [],
    tokens: {},
    pending: null,
    votes: [],
  };
}
function advance(s: State, random: Random) {
  const next = s.queue[0];
  s.pending = null;
  s.tokens = next
    ? Object.fromEntries(
        get(s, next.from).hand.map((id) => [random.token(), id]),
      )
    : {};
  s.phase = next ? 'fetch' : 'play';
  s.active = next ? next.to : order(s)[0];
}
export function assertState(s: State) {
  const ids = s.players.map((p) => p.id);
  const holding = [
    ...s.players.flatMap((p) => p.hand),
    ...s.trick.map((c) => c.card),
    ...s.completed.flatMap((t) => t.plays.map((c) => c.card)),
    ...(s.pending ? [s.pending] : []),
  ];
  if (
    new Set(ids).size !== 3 ||
    new Set(s.players.map((p) => p.target)).size !== 3 ||
    holding.length !== 30 ||
    new Set(holding).size !== 30 ||
    deck.some((c) => !holding.includes(c.id)) ||
    s.completed.length > 10 ||
    s.players.reduce((n, p) => n + p.won, 0) !== s.completed.length ||
    s.players.reduce((n, p) => n + p.total, 0) !== 0 ||
    !ids.includes(s.active) ||
    s.trick.length > 2 ||
    new Set(s.trick.map((p) => p.player)).size !== s.trick.length ||
    s.history.some((h) => h.scores.reduce((n, p) => n + p.difference, 0) !== 0)
  )
    throw new Error('Do Teen Panch state invariant failed');
  return s;
}
export function createGame(random: Random = defaultRandom) {
  return {
    config: z.strictObject({}),
    state,
    action,
    initial(_config: object, { players }: { players: string[] }) {
      if (players.length !== 3 || new Set(players).size !== 3)
        throw new Error('Three distinct players required');
      const targets = random.shuffle([5, 3, 2] as const);
      return assertState(
        round(
          players.map((id, i) => ({
            id,
            target: targets[i],
            hand: [],
            won: 0,
            total: 0,
          })),
          [],
          random,
        ),
      );
    },
    apply(
      old: State,
      a: Action,
      { actor, players }: { actor: string; players: string[] },
    ): State | null {
      if (
        !old.players.some((p) => p.id === actor) ||
        old.phase === 'complete' ||
        old.phase === 'abandoned'
      )
        return null;
      const s = structuredClone(old);
      if (s.players.some((p) => !players.includes(p.id)))
        return { ...s, phase: 'abandoned' };
      const me = get(s, actor);
      if (s.phase === 'vote') {
        if (a.type === 'end_game') return { ...s, phase: 'complete' };
        if (a.type !== 'continue_round' || s.votes.includes(actor)) return null;
        s.votes.push(actor);
        if (s.votes.length === 3)
          return assertState(
            round(
              s.players.map((p) => ({ ...p, target: rotate(p.target) })),
              s.history,
              random,
            ),
          );
        return s;
      }
      if (s.active !== actor) return null;
      if (a.type === 'select_trump' && s.phase === 'trump') {
        s.trump = a.suit;
        const previous = s.history.at(-1);
        s.queue = previous
          ? exchangeQueue(
              order(s),
              Object.fromEntries(
                previous.scores.map((p) => [p.id, p.difference]),
              ),
            )
          : [];
        advance(s, random);
      } else if (a.type === 'fetch_card' && s.phase === 'fetch') {
        const fetched = s.tokens[a.token];
        if (!fetched) return null;
        const owing = get(s, s.queue[0].from);
        owing.hand = owing.hand.filter((c) => c !== fetched);
        s.pending = fetched;
        s.tokens = {};
        s.phase = 'return';
      } else if (
        a.type === 'return_card' &&
        s.phase === 'return' &&
        s.pending &&
        s.trump
      ) {
        if (!returnCards(me.hand, s.pending, s.trump).includes(a.card))
          return null;
        const owing = get(s, s.queue[0].from);
        if (a.card !== s.pending)
          me.hand = [...me.hand.filter((c) => c !== a.card), s.pending];
        owing.hand.push(a.card);
        // A later exchange can move a known card. Discard observations about either hand.
        s.knowledge ??= {};
        for (const known of Object.values(s.knowledge)) {
          for (const [card, id] of Object.entries(known)) {
            if (id === owing.id || id === actor) delete known[card];
          }
        }
        (s.knowledge[actor] ??= {})[a.card] = owing.id;
        s.queue.shift();
        advance(s, random);
      } else if (a.type === 'play_card' && s.phase === 'play' && s.trump) {
        if (!legalCards(me.hand, s.trick[0]?.card, s.trump).includes(a.card))
          return null;
        me.hand = me.hand.filter((c) => c !== a.card);
        for (const known of Object.values(s.knowledge ?? {}))
          delete known[a.card];
        s.trick.push({ player: actor, card: a.card });
        if (s.trick.length === 3) {
          const won = winner(s.trick, s.trump);
          get(s, won).won++;
          s.completed.push({
            plays: s.trick,
            winner: won,
            resolvedAt: random.now?.() ?? Date.now(),
          });
          s.trick = [];
          s.active = won;
          if (s.completed.length === 10) {
            const scores = s.players.map((p) => {
              const difference = p.won - p.target;
              p.total += difference;
              return {
                id: p.id,
                target: p.target,
                won: p.won,
                difference,
                total: p.total,
              };
            });
            s.history.push({ round: s.round, scores });
            s.phase = 'vote';
          }
        } else {
          const cycle = order(s);
          s.active = cycle[(cycle.indexOf(actor) + 1) % 3];
        }
      } else return null;
      return assertState(s);
    },
    publicState(s: State) {
      return {
        phase: s.phase,
        round: s.round,
        trump: s.trump,
        active: s.active,
        trick: s.trick,
        resolved: s.completed.at(-1) ?? null,
        count: s.completed.length,
        players: s.players.map(({ id, target, won, total, hand }) => ({
          id,
          target,
          won,
          total,
          remaining: hand.length,
        })),
        exchange: s.queue[0] ?? null,
        remaining: s.queue.length,
        votes: s.votes,
        history: s.history,
        winners: s.phase === 'complete' ? finalists(s) : [],
      };
    },
    privateState(s: State, id: string) {
      const hand = get(s, id)?.hand ?? [];
      const active = s.active === id;
      return {
        id,
        hand,
        legal:
          active && s.phase === 'play' && s.trump
            ? legalCards(hand, s.trick[0]?.card, s.trump)
            : [],
        tokens: active && s.phase === 'fetch' ? Object.keys(s.tokens) : [],
        fetched: active && s.phase === 'return' ? s.pending : null,
        returns:
          active && s.phase === 'return' && s.pending && s.trump
            ? returnCards(hand, s.pending, s.trump)
            : [],
      };
    },
    result(s: State) {
      return s.phase === 'complete' || s.phase === 'abandoned'
        ? {
            status: s.phase,
            winners: s.phase === 'complete' ? finalists(s) : [],
            history: s.history,
          }
        : null;
    },
  };
}
export const doTeenPanch = createGame();
export type PublicState = ReturnType<typeof doTeenPanch.publicState>;
export type PrivateState = ReturnType<typeof doTeenPanch.privateState>;
