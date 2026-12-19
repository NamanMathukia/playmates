import { shuffled } from '@/core/bots/random';
import { z } from 'zod';
import {
  deck,
  effectiveSuit,
  exchangeQueue,
  legalCards,
  returnCards,
  suitSchema,
  winner,
} from '../do-teen-panch/rules';

const position = z.object({
  id: z.number().int().min(0).max(14),
  card: z.string().nullable(),
  status: z.enum(['private', 'visible', 'covered', 'pending', 'played']),
});
type Position = z.infer<typeof position>;
const player = z.object({
  id: z.string(),
  target: z.union([z.literal(7), z.literal(8)]),
  won: z.number().int(),
  total: z.number().int(),
  slots: z.array(position),
});
const play = z.object({ player: z.string(), card: z.string() });
const score = player
  .pick({ id: true, target: true, won: true, total: true })
  .extend({ difference: z.number().int() });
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
  players: z.array(player).length(2),
  stock: z.array(z.string()),
  trump: suitSchema.nullable(),
  active: z.string(),
  trick: z.array(play),
  completed: z.array(z.object({ plays: z.array(play), winner: z.string() })),
  history: z.array(
    z.object({ round: z.number().int(), scores: z.array(score) }),
  ),
  queue: z.array(z.object({ from: z.string(), to: z.string() })),
  pending: z.number().int().nullable(),
  exchangeCompleted: z.boolean(),
  votes: z.array(z.string()),
});
const slot = position.shape.id;
const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('select_trump'), suit: suitSchema }),
  z.strictObject({ type: z.literal('fetch_card'), position: slot }),
  z.strictObject({ type: z.literal('return_card'), position: slot.nullable() }),
  z.strictObject({ type: z.literal('play_card'), position: slot }),
  z.strictObject({ type: z.literal('continue_round') }),
  z.strictObject({ type: z.literal('end_game') }),
]);
export type State = z.infer<typeof state>;
export type Action = z.infer<typeof action>;
type Player = z.infer<typeof player>;

const holdings = (p: Player) =>
  p.slots.filter(
    (s): s is Position & { card: string } =>
      s.card !== null && (s.status === 'private' || s.status === 'visible'),
  );
const openingPlayer = (s: State) => s.players.find((p) => p.target === 8)!.id;
const winners = (s: State) =>
  s.players
    .filter((p) => p.total === Math.max(...s.players.map((p) => p.total)))
    .map((p) => p.id);
const side = (s: State, id: string) => s.players.find((p) => p.id === id)!;
const at = (p: Player, id: number) => p.slots.find((s) => s.id === id);
const makePositions = (
  cards: string[],
  offset: number,
  status: Position['status'],
) => cards.map((card, i) => ({ id: i + offset, card, status }));
function playOptions(s: State, p: Player) {
  if (!s.trump) return [];
  const trump = s.trump;
  const pool = holdings(p);
  const lead = s.trick[0]?.card;
  let legal = legalCards(
    pool.map((x) => x.card),
    lead,
    trump,
  );
  if (
    lead &&
    !legal.some(
      (card) => effectiveSuit(card, trump) === effectiveSuit(lead, trump),
    )
  ) {
    const trumps = legal.filter((card) => effectiveSuit(card, trump) === trump);
    if (trumps.length) legal = trumps;
  }
  return pool.filter((x) => legal.includes(x.card)).map((x) => x.id);
}
function fetchOptions(p: Player) {
  return p.slots
    .filter((x) => x.status === 'private' || x.status === 'covered')
    .map((x) => x.id);
}
function returnOptions(
  s: State,
  p: Player,
  fetched: string,
): (number | null)[] {
  if (!s.trump) return [];
  const pool = holdings(p);
  const eligible = returnCards(
    pool.map((x) => x.card),
    fetched,
    s.trump,
  );
  const positions = pool
    .filter((x) => eligible.includes(x.card))
    .map((x) => x.id);
  return positions.length ? positions : [null];
}
function advanceExchange(s: State) {
  s.pending = null;
  s.phase = s.queue.length ? 'fetch' : 'play';
  s.active = s.queue[0]?.to ?? openingPlayer(s);
}

export function assertState(s: State) {
  const all = [
    ...s.stock,
    ...s.players.flatMap((p) =>
      p.slots.flatMap((x) => (x.card === null ? [] : [x.card])),
    ),
    ...s.trick.map((p) => p.card),
    ...s.completed.flatMap((t) => t.plays.map((p) => p.card)),
  ];
  if (
    all.length !== 30 ||
    new Set(all).size !== 30 ||
    deck.some((c) => !all.includes(c.id)) ||
    new Set(s.players.map((p) => p.target)).size !== 2 ||
    s.players.some((p) => p.slots.length !== (s.trump ? 15 : 5)) ||
    s.completed.length > 15 ||
    s.completed.some((t) => t.plays.length !== 2) ||
    s.players.reduce((n, p) => n + p.won, 0) !== s.completed.length ||
    s.players.reduce((n, p) => n + p.total, 0) !== 0 ||
    s.trick.length > 1
  )
    throw new Error('Satti Atthi state invariant failed');
  return s;
}

export function createSattiAtthi(shuffle: typeof shuffled = shuffled) {
  function newRound(players: Player[], history: State['history']): State {
    const stock = shuffle(deck.map((card) => card.id));
    return assertState({
      phase: 'trump',
      round: history.length + 1,
      players: players.map((p) => ({
        ...p,
        won: 0,
        slots: makePositions(stock.splice(0, 5), 0, 'private'),
      })),
      stock,
      trump: null,
      active: players.find((p) => p.target === 8)!.id,
      trick: [],
      completed: [],
      history,
      queue: [],
      pending: null,
      exchangeCompleted: false,
      votes: [],
    });
  }

  return {
    config: z.strictObject({}),
    state,
    action,
    initial(_config: object, { players }: { players: string[] }) {
      if (players.length !== 2 || new Set(players).size !== 2)
        throw new Error('Two distinct players required');
      const targets = shuffle([7, 8] as const);
      return newRound(
        players.map((id, i) => ({
          id,
          target: targets[i],
          won: 0,
          total: 0,
          slots: [],
        })),
        [],
      );
    },
    apply(
      old: State,
      action: Action,
      { actor, players }: { actor: string; players: string[] },
    ): State | null {
      if (
        !old.players.some((p) => p.id === actor) ||
        ['complete', 'abandoned'].includes(old.phase)
      )
        return null;
      if (old.players.some((p) => !players.includes(p.id)))
        return { ...old, phase: 'abandoned' };
      const s = structuredClone(old);
      const me = side(s, actor);
      const other = s.players.find((p) => p.id !== actor)!;
      if (s.phase === 'vote') {
        if (action.type === 'end_game') return { ...s, phase: 'complete' };
        if (action.type !== 'continue_round' || s.votes.includes(actor))
          return null;
        s.votes.push(actor);
        return s.votes.length === 2
          ? newRound(
              s.players.map((p) => ({ ...p, target: p.target === 8 ? 7 : 8 })),
              s.history,
            )
          : s;
      }
      if (s.active !== actor) return null;
      if (action.type === 'select_trump' && s.phase === 'trump') {
        s.trump = action.suit;
        for (const p of s.players) {
          p.slots.push(
            ...makePositions(s.stock.splice(0, 5), 10, 'covered'),
            ...makePositions(s.stock.splice(0, 5), 5, 'visible'),
          );
        }
        const previous = s.history.at(-1);
        if (previous)
          s.queue = exchangeQueue(
            s.players.map((p) => p.id),
            Object.fromEntries(
              previous.scores.map((p) => [p.id, p.difference]),
            ),
          );
        advanceExchange(s);
      } else if (action.type === 'fetch_card' && s.phase === 'fetch') {
        if (!fetchOptions(other).includes(action.position)) return null;
        s.pending = action.position;
        s.exchangeCompleted = false;
        s.phase = 'return';
      } else if (
        action.type === 'return_card' &&
        s.phase === 'return' &&
        s.pending !== null
      ) {
        const source = at(other, s.pending)!;
        if (
          !source.card ||
          !returnOptions(s, me, source.card).includes(action.position)
        )
          return null;
        if (action.position !== null) {
          const destination = at(me, action.position)!;
          [destination.card, source.card] = [source.card, destination.card];
        }
        s.queue.shift();
        s.exchangeCompleted = true;
        advanceExchange(s);
      } else if (action.type === 'play_card' && s.phase === 'play' && s.trump) {
        if (!playOptions(s, me).includes(action.position)) return null;
        s.exchangeCompleted = false;
        const selected = at(me, action.position)!;
        s.trick.push({ player: actor, card: selected.card! });
        selected.card = null;
        selected.status = 'played';
        if (selected.id >= 5 && selected.id < 10)
          at(me, selected.id + 5)!.status = 'pending';
        s.active = other.id;
        if (s.trick.length === 2) {
          const won = winner(s.trick, s.trump);
          side(s, won).won++;
          s.completed.push({ plays: s.trick, winner: won });
          s.trick = [];
          for (const p of s.players) {
            for (const x of p.slots) {
              if (x.status === 'pending') x.status = 'visible';
            }
          }
          s.active = won;
          if (s.completed.length === 15) {
            s.history.push({
              round: s.round,
              scores: s.players.map((p) => {
                const difference = p.won - p.target;
                p.total += difference;
                return {
                  id: p.id,
                  target: p.target,
                  won: p.won,
                  difference,
                  total: p.total,
                };
              }),
            });
            s.phase = 'vote';
          }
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
        completed: s.completed,
        count: s.completed.length,
        players: s.players.map(({ id, target, won, total, slots }) => ({
          id,
          target,
          won,
          total,
          remaining: slots.filter((x) => x.card !== null).length,
          privateCount: slots.filter((x) => x.status === 'private').length,
          table: slots
            .filter((x) => x.id >= 5)
            .map(({ id, status, card }) => ({
              id,
              status,
              card: status === 'visible' ? card : null,
            })),
        })),
        exchange: s.queue[0] ?? null,
        exchangeCompleted: s.exchangeCompleted,
        remaining: s.queue.length,
        votes: s.votes,
        history: s.history,
        winners: s.phase === 'complete' ? winners(s) : [],
      };
    },
    privateState(s: State, id: string) {
      const me = side(s, id);
      const other = s.players.find((p) => p.id !== id);
      const active = s.active === id;
      const fetched =
        active && s.phase === 'return' && s.pending !== null && other
          ? (at(other, s.pending)?.card ?? null)
          : null;
      return {
        id,
        hand:
          me?.slots
            .filter((x) => x.status === 'private')
            .map(({ id, card }) => ({ id, card })) ?? [],
        legal: active && s.phase === 'play' && me ? playOptions(s, me) : [],
        fetch:
          active && s.phase === 'fetch' && other ? fetchOptions(other) : [],
        fetched,
        returns: fetched && me ? returnOptions(s, me, fetched) : [],
      };
    },
    result(s: State) {
      return s.phase === 'complete' || s.phase === 'abandoned'
        ? {
            status: s.phase,
            winners: s.phase === 'complete' ? winners(s) : [],
            history: s.history,
          }
        : null;
    },
  };
}
export const sattiAtthi = createSattiAtthi();
export type PublicState = ReturnType<typeof sattiAtthi.publicState>;
export type PrivateState = ReturnType<typeof sattiAtthi.privateState>;
