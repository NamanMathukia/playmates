import { z } from 'zod';
import {
  deal,
  makeDeck,
  ranks,
  shuffle,
  suits,
  type Card,
  type Rank,
} from '@/engines/card-engine/cards';
import { randomIndex } from '@/core/bots/random';
import { handSolver, isJoker, validateGroups } from './rules';
import { bestDiscard } from './strategy';

const rank = z.enum(ranks);
const card = z.union([
  z.object({ id: z.uuid(), deck: z.number().int(), rank, suit: z.enum(suits) }),
  z.object({
    id: z.uuid(),
    deck: z.number().int(),
    rank: z.literal('joker'),
    suit: z.null(),
  }),
]);
const stats = z.object({
  rounds: z.number(),
  roundWins: z.number(),
  penalty: z.number(),
  valid: z.number(),
  invalid: z.number(),
  first: z.number(),
  middle: z.number(),
});
const zero = {
  rounds: 0,
  roundWins: 0,
  penalty: 0,
  valid: 0,
  invalid: 0,
  first: 0,
  middle: 0,
};
const config = z.strictObject({
  rounds: z
    .union([
      z.literal(0),
      z.literal(1),
      z.literal(3),
      z.literal(5),
      z.literal(10),
    ])
    .default(1),
  seconds: z.union([z.literal(30), z.literal(60)]).default(30),
});
const status = z.enum(['active', 'first', 'middle', 'invalid']);
const grouping = z.array(z.array(z.uuid()).max(14)).max(14);
const resultSeat = z.object({
  hand: z.array(card),
  groups: z.array(
    z.object({
      ids: z.array(z.uuid()),
      kind: z.enum(['pure', 'sequence', 'set']).nullable(),
    }),
  ),
  unmatched: z.array(z.uuid()),
  penalty: z.number(),
  total: z.number(),
  status,
});
const result = z.object({
  round: z.number(),
  winner: z.number().int().nullable(),
  seats: z.array(resultSeat),
});
const activity = z.object({
  seat: z.number().int(),
  kind: z.enum([
    'closed',
    'open',
    'discard',
    'declare',
    'invalid',
    'first',
    'middle',
  ]),
  card: card.optional(),
});
const state = z.object({
  phase: z.enum(['draw', 'discard', 'vote', 'complete']),
  round: z.number(),
  dealer: z.number(),
  activeSeat: z.number(),
  deadline: z.number().nullable(),
  settings: config,
  controllers: z.array(z.string()),
  credit: z.array(z.string().nullable()),
  wild: rank,
  closed: z.array(card),
  discard: z.array(card),
  initialDiscard: z.boolean(),
  hands: z.array(z.array(card)),
  drawn: z.array(z.boolean()),
  statuses: z.array(status),
  protectedId: z.uuid().nullable(),
  submitted: z.array(grouping.nullable()),
  results: z.array(result),
  totals: z.array(z.number()),
  stats: z.array(stats),
  votes: z.array(z.string()),
  history: z.array(activity),
  recentDiscards: z.array(card),
});
const action = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('draw'),
    source: z.enum(['closed', 'open']),
  }),
  z.strictObject({ type: z.literal('discard'), card: z.uuid() }),
  z.strictObject({
    type: z.literal('declare'),
    card: z.uuid(),
    groups: grouping,
  }),
  z.strictObject({ type: z.literal('drop') }),
  z.strictObject({ type: z.literal('timeout') }),
  z.strictObject({ type: z.literal('continue_round') }),
  z.strictObject({ type: z.literal('end_game') }),
]);
export type State = z.infer<typeof state>;
export type Action = z.infer<typeof action>;
const active = (s: State) => s.controllers[s.activeSeat];
const next = (s: State, from: number) => {
  for (let i = 1; i <= s.controllers.length; i++) {
    const seat = (from + i) % s.controllers.length;
    if (s.statuses[seat] === 'active') return seat;
  }
  throw new Error('Rummy requires an active seat');
};
const canOpen = (s: State) => {
  const card = s.discard.at(-1);
  return Boolean(card && (s.initialDiscard || !isJoker(card, s.wild)));
};
const winners = (s: State) =>
  s.totals.flatMap((points, i) =>
    points === Math.min(...s.totals) ? [i] : [],
  );
export function createRummy(
  random = { shuffle, index: randomIndex, now: Date.now },
) {
  function start(
    settings: State['settings'],
    players: string[],
    previous?: State,
  ): State {
    if (
      players.length < 2 ||
      players.length > 6 ||
      new Set(players).size !== players.length
    )
      throw new Error('Rummy requires 2 to 6 distinct seats');
    const deck = random.shuffle(makeDeck({ decks: 2, jokers: 1 }));
    const { hands, remaining } = deal(deck, players.length, 13);
    const dealer = previous
      ? (previous.dealer + 1) % players.length
      : random.index(players.length);
    return {
      phase: 'draw',
      round: (previous?.round ?? 0) + 1,
      dealer,
      activeSeat: (dealer + 1) % players.length,
      deadline: random.now() + settings.seconds * 1000,
      settings,
      controllers: players,
      credit: previous?.credit ?? [...players],
      wild: ranks[random.index(ranks.length)],
      closed: remaining.slice(1),
      discard: remaining.slice(0, 1),
      initialDiscard: true,
      hands,
      drawn: players.map(() => false),
      statuses: players.map(() => 'active'),
      protectedId: null,
      submitted: players.map(() => null),
      results: previous?.results ?? [],
      totals: previous?.totals ?? players.map(() => 0),
      stats: previous?.stats ?? players.map(() => ({ ...zero })),
      votes: [],
      history: [],
      recentDiscards: [],
    };
  }
  function scoreRound(s: State, winner: number | null) {
    const seats = s.hands.map((hand, i) => {
      const arrangement = handSolver(hand, s.wild).solve();
      const submitted = s.submitted[i];
      const check = validateGroups(
        hand,
        submitted ?? arrangement.groups,
        s.wild,
      );
      const fixed = {
        active: arrangement.points,
        first: 20,
        middle: 40,
        invalid: 80,
      };
      const penalty = i === winner ? 0 : fixed[s.statuses[i]];
      s.totals[i] += penalty;
      s.stats[i].rounds++;
      s.stats[i].penalty += penalty;
      if (i === winner) s.stats[i].roundWins++;
      const exempt = submitted
        ? check.groups.filter((g) => g.kind).flatMap((g) => g.ids)
        : arrangement.exempt;
      return {
        hand,
        groups: check.groups,
        unmatched: hand.filter((c) => !exempt.includes(c.id)).map((c) => c.id),
        penalty,
        total: s.totals[i],
        status: s.statuses[i],
      };
    });
    s.results.push({ round: s.round, winner, seats });
    s.phase =
      s.settings.rounds !== 0 && s.round === s.settings.rounds
        ? 'complete'
        : 'vote';
    s.deadline = null;
  }
  function deadline(s: State, phase: 'draw' | 'discard') {
    s.phase = phase;
    s.deadline = random.now() + s.settings.seconds * 1000;
  }
  function log(s: State, entry: z.infer<typeof activity>) {
    s.history.push(entry);
    if (entry.kind === 'discard' && entry.card) {
      s.recentDiscards.push(entry.card);
      if (s.recentDiscards.length > 24) s.recentDiscards.shift();
    }
  }
  function advance(s: State) {
    s.protectedId = null;
    s.activeSeat = next(s, s.activeSeat);
    if (!s.closed.length && s.discard.length <= 1) scoreRound(s, null);
    else deadline(s, 'draw');
  }
  function remove(
    s: State,
    seat: number,
    status: Exclude<State['statuses'][number], 'active'>,
  ) {
    s.statuses[seat] = status;
    s.stats[seat][status]++;
    log(s, { seat, kind: status });
    const remaining = s.statuses
      .map((status, i) => (status === 'active' ? i : -1))
      .filter((i) => i >= 0);
    if (remaining.length === 1) scoreRound(s, remaining[0]);
    else if (s.activeSeat === seat) advance(s);
  }
  function draw(s: State, seat: number, source: 'closed' | 'open') {
    if (source === 'open' && !canOpen(s)) return null;
    if (source === 'closed' && !s.closed.length) {
      if (s.discard.length <= 1) {
        scoreRound(s, null);
        return s;
      }
      const top = s.discard.pop()!;
      s.closed = random.shuffle(s.discard);
      s.discard = [top];
    }
    const card = (source === 'closed' ? s.closed : s.discard).pop()!;
    s.hands[seat].push(card);
    s.protectedId = source === 'open' ? card.id : null;
    if (source === 'open') s.initialDiscard = false;
    s.drawn[seat] = true;
    deadline(s, 'discard');
    log(
      s,
      source === 'open'
        ? { seat, kind: 'open', card }
        : { seat, kind: 'closed' },
    );
    return s;
  }
  return {
    config,
    state,
    action,
    initial(settings: State['settings'], { players }: { players: string[] }) {
      return start(settings, players);
    },
    apply(
      old: State,
      a: Action,
      { actor, players }: { actor: string; players: string[] },
    ): State | null {
      const seat = old.controllers.indexOf(actor);
      if (seat < 0 || !players.includes(actor) || old.phase === 'complete')
        return null;
      const s: State = {
        ...old,
        closed: [...old.closed],
        discard: [...old.discard],
        hands: old.hands.map((h) => [...h]),
        drawn: [...old.drawn],
        statuses: [...old.statuses],
        submitted: [...old.submitted],
        results: [...old.results],
        totals: [...old.totals],
        stats: old.stats.map((stats) => ({ ...stats })),
        votes: [...old.votes],
        history: [...old.history],
        recentDiscards: [...old.recentDiscards],
      };
      if (s.phase === 'vote') {
        if (a.type === 'end_game' && s.settings.rounds === 0)
          return { ...s, phase: 'complete' };
        if (a.type !== 'continue_round' || s.votes.includes(actor)) return null;
        s.votes.push(actor);
        return players.length === s.controllers.length &&
          players.every((id) => s.votes.includes(id))
          ? start(s.settings, players, s)
          : s;
      }
      if (a.type === 'drop') {
        if (s.statuses[seat] !== 'active') return null;
        remove(s, seat, s.drawn[seat] ? 'middle' : 'first');
        return s;
      }
      const current = s.activeSeat;
      if (a.type === 'timeout') {
        if (s.deadline === null || random.now() < s.deadline) return null;
        if (s.phase === 'draw') return draw(s, current, 'closed');
        const pick = bestDiscard(
          s.hands[current],
          s.wild,
          s.protectedId,
          'medium',
          s.recentDiscards,
        );
        if (!pick) return null;
        a = { type: 'discard', card: pick.card.id };
      } else if (
        seat !== current ||
        s.statuses[seat] !== 'active' ||
        (s.deadline !== null && random.now() >= s.deadline)
      )
        return null;
      if (a.type === 'draw')
        return s.phase === 'draw' ? draw(s, current, a.source) : null;
      if (
        s.phase !== 'discard' ||
        (a.type !== 'discard' && a.type !== 'declare') ||
        a.card === s.protectedId
      )
        return null;
      const card = s.hands[current].find((c) => c.id === a.card);
      if (!card) return null;
      const after = s.hands[current].filter((c) => c.id !== a.card);
      if (a.type === 'declare') {
        const owned = new Set(s.hands[current].map((c) => c.id));
        if (a.groups.some((group) => group.some((id) => !owned.has(id))))
          return null;
      }
      s.hands[current] = after;
      s.discard.push(card);
      s.initialDiscard = false;
      log(s, { seat: current, kind: 'discard', card });
      if (a.type === 'declare') {
        s.submitted[current] = a.groups;
        if (validateGroups(after, a.groups, s.wild).valid) {
          s.stats[current].valid++;
          log(s, { seat: current, kind: 'declare' });
          scoreRound(s, current);
        } else remove(s, current, 'invalid');
      } else advance(s);
      return s;
    },
    publicState(s: State) {
      const finished = s.phase === 'vote' || s.phase === 'complete';
      return {
        phase: s.phase,
        round: s.round,
        roundLimit: s.settings.rounds,
        active: active(s),
        activeSeat: s.activeSeat,
        dealer: s.dealer,
        deadline: s.deadline,
        wild: s.wild,
        closed: s.closed.length,
        discard: s.discard.at(-1) ?? null,
        canDrawOpen: canOpen(s),
        counts: s.hands.map((hand) => hand.length),
        statuses: s.statuses,
        totals: s.totals,
        votes: s.votes,
        history: s.history.slice(-60),
        recentDiscards: s.recentDiscards,
        result: finished ? (s.results.at(-1) ?? null) : null,
        stats: finished ? s.stats : null,
        winners: s.phase === 'complete' ? winners(s) : [],
      };
    },
    privateState(s: State, id: string) {
      const seat = s.controllers.indexOf(id);
      return {
        id,
        seat,
        hand: s.hands[seat] ?? [],
        protectedId: seat === s.activeSeat ? s.protectedId : null,
        invalid:
          s.statuses[seat] === 'invalid' && s.submitted[seat]
            ? validateGroups(s.hands[seat], s.submitted[seat], s.wild)
            : null,
      };
    },
    result(s: State) {
      if (s.phase !== 'complete') return null;
      const won = winners(s);
      return {
        status: 'complete',
        winners: won.flatMap((i) => (s.credit[i] ? [s.credit[i]] : [])),
        history: s.results.map(({ round, seats }) => ({
          round,
          scores: seats.flatMap((row, i) =>
            s.credit[i] ? [{ id: s.credit[i], penalty: row.penalty }] : [],
          ),
        })),
        rounds: s.results,
        stats: s.stats,
        credit: s.credit,
        totals: s.totals,
      };
    },
  };
}
export const rummy = createRummy();
export type PublicState = ReturnType<typeof rummy.publicState>;
export type PrivateState = ReturnType<typeof rummy.privateState>;
export type RummyCard = Card;
export type WildRank = Rank;
