import { z } from 'zod';
import {
  deal,
  makeDeck,
  ranks,
  shuffle,
  suits,
} from '@/engines/card-engine/cards';
import { randomIndex } from '@/core/bots/random';

export const bluffRanks = [
  'A',
  ...ranks.filter((rank) => rank !== 'A'),
] as const;
const rank = z.enum(ranks);
const card = z.object({
  id: z.uuid(),
  deck: z.number().int(),
  rank,
  suit: z.enum(suits),
});
export type Card = z.infer<typeof card>;
export type Rank = Card['rank'];
const counters = {
  played: 0,
  declarations: 0,
  truthful: 0,
  bluffs: 0,
  successful: 0,
  failed: 0,
  challenges: 0,
  correct: 0,
  incorrect: 0,
  passes: 0,
  collected: 0,
  largest: 0,
};
const stats = z.object({
  played: z.number(),
  declarations: z.number(),
  truthful: z.number(),
  bluffs: z.number(),
  successful: z.number(),
  failed: z.number(),
  challenges: z.number(),
  correct: z.number(),
  incorrect: z.number(),
  passes: z.number(),
  collected: z.number(),
  largest: z.number(),
});
const declaration = z.object({
  seat: z.number().int(),
  rank,
  count: z.number().int(),
});
const challenge = z.object({
  id: z.uuid(),
  challenger: z.number().int(),
  options: z.array(z.object({ token: z.uuid(), cardId: z.uuid() })),
});
const outcome = {
  declaration,
  challenger: z.number().int(),
  winner: z.number().int(),
  loser: z.number().int(),
  collected: z.number().int(),
  next: z.number().int().nullable(),
  until: z.number(),
};
const selectedReveal = z.object({
  ...outcome,
  selected: card,
  cards: z.array(card).optional(),
  position: z.number().int().positive(),
  matched: z.boolean(),
});
// Persisted games may still display a challenge resolved under the previous rules.
const legacyReveal = z.object({
  ...outcome,
  cards: z.array(card),
  truthful: z.boolean(),
});
const reveal = z.union([selectedReveal, legacyReveal]);
const event = z.union([
  z.object({ type: z.literal('play'), ...declaration.shape }),
  z.object({ type: z.literal('pass'), seat: z.number().int() }),
  z.object({ type: z.literal('discard'), count: z.number().int() }),
  z.object({
    type: z.literal('challenge_called'),
    declaration,
    challenger: z.number().int(),
  }),
  z.object({ type: z.literal('challenge'), ...selectedReveal.shape }),
  z.object({ type: z.literal('challenge'), ...legacyReveal.shape }),
]);
const finalSeat = z.object({
  seat: z.number().int(),
  place: z.number().int(),
  remaining: z.number().int(),
  controller: z.string().nullable(),
  stats,
});
const summary = z.object({
  duration: z.number(),
  seats: z.array(finalSeat),
  history: z.array(event),
});
const state = z.object({
  decks: z.number().int(),
  phase: z.enum(['play', 'challenge_select', 'reveal', 'vote', 'complete']),
  controllers: z.array(z.string()),
  credit: z.array(z.string().nullable()),
  activeSeat: z.number().int(),
  started: z.number(),
  hands: z.array(z.array(card)),
  pile: z.array(card),
  discarded: z.array(card),
  latest: declaration.nullable(),
  latestBluff: z.boolean().optional(),
  challenge: challenge.nullable().optional(),
  passes: z.array(z.number().int()),
  pending: z.number().int().nullable(),
  ranking: z.array(z.number().int()),
  stats: z.array(stats),
  reveal: reveal.nullable(),
  history: z.array(event),
  matches: z.array(summary),
  votes: z.array(z.string()),
});
const action = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('play_cards'),
    rank,
    ids: z.array(z.uuid()).min(1).max(208),
  }),
  z.strictObject({ type: z.literal('pass') }),
  z.strictObject({ type: z.literal('challenge') }),
  z.strictObject({
    type: z.literal('select_challenge_card'),
    challengeId: z.uuid(),
    token: z.uuid(),
  }),
  z.strictObject({ type: z.literal('advance_reveal') }),
  z.strictObject({ type: z.literal('continue_round') }),
  z.strictObject({ type: z.literal('end_game') }),
]);
export type State = z.infer<typeof state>;
export type Action = z.infer<typeof action>;
type Summary = z.infer<typeof summary>;
const config = z.strictObject({ decks: z.number().int().min(1).max(4) });
export const revealMs = 2400;

const latestCards = (s: State) =>
  s.latest ? s.pile.slice(-s.latest.count) : [];
const wasBluff = (s: State) =>
  s.latestBluff ?? latestCards(s).some((c) => c.rank !== s.latest?.rank);
const available = (s: State, seat: number) =>
  !s.ranking.includes(seat) && s.pending !== seat;
function nextSeat(s: State, seat: number) {
  for (let n = 1; n <= s.controllers.length; n++) {
    const next = (seat + n) % s.controllers.length;
    if (available(s, next)) return next;
  }
  throw new Error('Bluff has no available seat');
}
function confirm(s: State) {
  if (s.pending === null) return;
  s.ranking.push(s.pending);
  s.pending = null;
}
function finish(s: State, at: number) {
  if (s.ranking.length !== s.hands.length - 1) return false;
  s.ranking.push(s.hands.findIndex((_, i) => !s.ranking.includes(i)));
  s.matches.push({
    duration: Math.max(0, at - s.started),
    history: s.history,
    seats: s.ranking.map((seat, i) => ({
      seat,
      place: i + 1,
      remaining: s.hands[seat].length,
      controller: s.credit[seat],
      stats: s.stats[seat],
    })),
  });
  return true;
}
function clear(s: State) {
  s.latest = null;
  s.latestBluff = false;
  s.challenge = null;
  s.pile = [];
  s.passes = [];
}
function acceptPrevious(s: State) {
  if (s.latest && wasBluff(s)) s.stats[s.latest.seat].successful++;
  confirm(s);
}
function publicCounters(value: z.infer<typeof stats>) {
  const {
    played,
    declarations,
    challenges,
    correct,
    incorrect,
    passes,
    collected,
    largest,
  } = value;
  return {
    played,
    declarations,
    challenges,
    correct,
    incorrect,
    passes,
    collected,
    largest,
  };
}
function totals(matches: Summary[], seat: number) {
  const total = { ...counters, games: 0, wins: 0 };
  for (const match of matches) {
    const row = match.seats.find((p) => p.seat === seat);
    if (!row) continue;
    total.games++;
    if (row.place === 1) total.wins++;
    for (const key of Object.keys(counters) as (keyof typeof counters)[]) {
      total[key] =
        key === 'largest'
          ? Math.max(total[key], row.stats[key])
          : total[key] + row.stats[key];
    }
  }
  return total;
}
export function createBluff(
  random = { shuffle, index: randomIndex, now: Date.now },
) {
  function start(decks: number, players: string[], matches: Summary[]): State {
    if (
      players.length < 2 ||
      players.length > 12 ||
      new Set(players).size !== players.length
    )
      throw new Error('Bluff requires distinct players in 2 to 12 seats');
    const pack = makeDeck({ decks }).flatMap((c) => (c.suit ? [c] : []));
    const { hands, remaining } = deal(
      random.shuffle(pack),
      players.length,
      Math.floor(pack.length / players.length),
    );
    return {
      decks,
      phase: 'play',
      controllers: players,
      credit: [...players],
      activeSeat: random.index(players.length),
      started: random.now(),
      hands,
      discarded: remaining,
      pile: [],
      latest: null,
      latestBluff: false,
      challenge: null,
      passes: [],
      pending: null,
      ranking: [],
      stats: players.map(() => ({ ...counters })),
      reveal: null,
      history: [],
      matches,
      votes: [],
    };
  }
  return {
    config,
    state,
    action,
    initial(
      { decks }: z.infer<typeof config>,
      { players }: { players: string[] },
    ) {
      return start(decks, players, []);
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
        hands: old.hands.map((hand) => [...hand]),
        pile: [...old.pile],
        discarded: [...old.discarded],
        passes: [...old.passes],
        ranking: [...old.ranking],
        stats: old.stats.map((entry) => ({ ...entry })),
        history: [...old.history],
        matches: [...old.matches],
        votes: [...old.votes],
      };
      if (a.type === 'advance_reveal') {
        if (s.phase !== 'reveal' || !s.reveal || random.now() < s.reveal.until)
          return null;
        s.phase = s.reveal.next === null ? 'vote' : 'play';
        return s;
      }
      if (s.phase === 'challenge_select') {
        const pending = s.challenge;
        const previous = s.latest;
        if (
          a.type !== 'select_challenge_card' ||
          !pending ||
          !previous ||
          pending.id !== a.challengeId ||
          pending.challenger !== seat ||
          s.activeSeat !== seat ||
          !available(s, seat)
        )
          return null;
        const position = pending.options.findIndex(
          (option) => option.token === a.token,
        );
        if (position < 0) return null;
        const byId = new Map(latestCards(s).map((card) => [card.id, card]));
        const cards = pending.options
          .map((option) => byId.get(option.cardId))
          .filter((card) => card !== undefined);
        if (cards.length !== pending.options.length) return null;
        const selected = cards[position];
        const matched = selected.rank === previous.rank;
        const loser = matched ? seat : previous.seat;
        const winner = matched ? previous.seat : seat;
        const collected = s.pile.length;
        s.stats[seat].challenges++;
        if (matched) {
          s.stats[seat].incorrect++;
          // Truth-dependent accounting is independent of which seat wins.
          if (wasBluff(s)) s.stats[previous.seat].successful++;
          confirm(s);
        } else {
          s.stats[seat].correct++;
          s.stats[previous.seat].failed++;
          s.pending = null;
        }
        s.hands[loser].push(...s.pile);
        s.stats[loser].collected += collected;
        s.stats[loser].largest = Math.max(s.stats[loser].largest, collected);
        clear(s);
        const now = random.now();
        const next = finish(s, now)
          ? null
          : matched && available(s, previous.seat)
            ? previous.seat
            : seat;
        s.phase = 'reveal';
        if (next !== null) s.activeSeat = next;
        s.reveal = {
          declaration: previous,
          challenger: seat,
          selected,
          cards,
          position: position + 1,
          matched,
          winner,
          loser,
          collected,
          next,
          until: now + revealMs,
        };
        s.history.push({ type: 'challenge', ...s.reveal });
        return s;
      }
      if (s.phase === 'vote') {
        if (a.type === 'end_game') return { ...s, phase: 'complete' };
        if (a.type !== 'continue_round' || s.votes.includes(actor)) return null;
        s.votes.push(actor);
        return players.length === s.controllers.length &&
          players.every((id) => s.votes.includes(id))
          ? start(
              s.decks,
              players,
              s.matches.map((match) => ({ ...match, history: [] })),
            )
          : s;
      }
      if (s.phase !== 'play' || s.activeSeat !== seat || !available(s, seat))
        return null;
      const previous = s.latest;
      if (a.type === 'play_cards') {
        const ids = new Set(a.ids);
        const selected = s.hands[seat].filter((c) => ids.has(c.id));
        if (
          !ids.size ||
          ids.size !== a.ids.length ||
          selected.length !== ids.size ||
          (previous && previous.rank !== a.rank)
        )
          return null;
        acceptPrevious(s);
        s.reveal = null;
        s.hands[seat] = s.hands[seat].filter((c) => !ids.has(c.id));
        s.pile.push(...selected);
        const declaration = { seat, rank: a.rank, count: selected.length };
        s.latest = declaration;
        s.passes = [];
        if (!s.hands[seat].length) s.pending = seat;
        const stats = s.stats[seat];
        stats.played += selected.length;
        stats.declarations++;
        s.latestBluff = selected.some((card) => card.rank !== a.rank);
        if (s.latestBluff) stats.bluffs++;
        else stats.truthful++;
        s.history.push({ type: 'play', ...declaration });
        if (s.ranking.length === s.hands.length - 1) {
          if (wasBluff(s)) stats.successful++;
          // The final seat receives the remaining placing; there is no eligible challenger.
          s.pending = null;
          finish(s, random.now());
          s.history.push({ type: 'discard', count: s.pile.length });
          s.discarded.push(...s.pile);
          clear(s);
          s.phase = 'vote';
        } else {
          s.activeSeat = nextSeat(s, seat);
        }
        return s;
      }
      if (!previous) return null;
      if (a.type === 'pass') {
        s.stats[seat].passes++;
        s.passes.push(seat);
        s.history.push({ type: 'pass', seat });
        const cleared = s.hands.every(
          (_, i) =>
            !available(s, i) ||
            s.passes.filter((passed) => passed === i).length >= 2,
        );
        if (!cleared) {
          s.activeSeat = nextSeat(s, seat);
          return s;
        }
        acceptPrevious(s);
        s.history.push({ type: 'discard', count: s.pile.length });
        s.discarded.push(...s.pile);
        clear(s);
        if (finish(s, random.now())) s.phase = 'vote';
        else
          s.activeSeat = available(s, previous.seat)
            ? previous.seat
            : nextSeat(s, previous.seat);
        return s;
      }
      if (a.type !== 'challenge' || previous.seat === seat) return null;
      s.phase = 'challenge_select';
      s.reveal = null;
      s.challenge = {
        id: crypto.randomUUID(),
        challenger: seat,
        options: random.shuffle(latestCards(s)).map((card) => ({
          token: crypto.randomUUID(),
          cardId: card.id,
        })),
      };
      s.history.push({
        type: 'challenge_called',
        declaration: previous,
        challenger: seat,
      });
      return s;
    },
    publicState(s: State) {
      const done = s.phase === 'vote' || s.phase === 'complete';
      const matches =
        s.phase === 'reveal' && s.reveal?.next === null
          ? s.matches.slice(0, -1)
          : s.matches;
      const latest = s.matches.at(-1);
      return {
        decks: s.decks,
        phase: s.phase,
        active: s.controllers[s.activeSeat],
        activeSeat: s.activeSeat,
        latest: s.latest,
        challenge: s.challenge
          ? { id: s.challenge.id, challenger: s.challenge.challenger }
          : null,
        pile: s.pile.length,
        passes: s.passes,
        pending: s.pending,
        ranking: s.ranking,
        seats: s.hands.map((hand, i) => ({
          count: hand.length,
          stats: publicCounters(s.stats[i]),
          total: totals(matches, i),
        })),
        history: s.history.slice(-100),
        reveal: s.reveal,
        votes: s.votes,
        games: matches.length,
        result:
          done && latest
            ? {
                duration: latest.duration,
                seats: latest.seats.map(
                  ({ seat, place, remaining, stats }) => ({
                    seat,
                    place,
                    remaining,
                    stats,
                  }),
                ),
              }
            : null,
      };
    },
    privateState(s: State, id: string) {
      const seat = s.controllers.indexOf(id);
      return {
        id,
        seat,
        hand: seat >= 0 && !s.ranking.includes(seat) ? s.hands[seat] : [],
        challengeTokens:
          s.challenge?.challenger === seat
            ? s.challenge.options.map((option) => option.token)
            : [],
      };
    },
    result(s: State) {
      return s.phase === 'complete'
        ? { status: 'complete', decks: s.decks, matches: s.matches }
        : null;
    },
  };
}
export const bluff = createBluff();
export type PublicState = ReturnType<typeof bluff.publicState>;
export type PrivateState = ReturnType<typeof bluff.privateState>;
