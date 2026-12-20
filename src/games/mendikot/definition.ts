import { z } from 'zod';
import {
  deal,
  makeDeck,
  ranks,
  shuffle,
  suits,
  type Suit,
} from '@/engines/card-engine/cards';
import { randomIndex } from '@/core/bots/random';

const suit = z.enum(suits);
const card = z.object({ id: z.uuid(), suit, rank: z.enum(ranks) });
export type Card = z.infer<typeof card>;
const play = z.object({ seat: z.number().int(), card });
const trick = z.object({ plays: z.array(play), winner: z.number().int() });
const team = z.object({
  kot: z.number().int().nonnegative(),
  won: z.number().int(),
  lost: z.number().int(),
  achieved: z.number().int(),
  conceded: z.number().int(),
  tricks: z.number().int(),
  tens: z.number().int(),
});
const roundTeam = z.object({ tricks: z.number().int(), tens: z.array(suit) });
const roundResult = z.object({
  round: z.number().int(),
  winner: z.number().int(),
  loser: z.number().int(),
  mendikot: z.boolean(),
  early: z.boolean(),
  teams: z.array(roundTeam),
  completed: z.array(trick),
  kot: z.array(z.number().int()),
  kotChange: z.enum(['none', 'cleared', 'assigned']),
});
const mode = z.enum(['open', 'cut']);
export const config = z.strictObject({ mode });
const state = z.object({
  mode,
  round: z.number().int(),
  phase: z.enum(['trump', 'play', 'vote', 'complete', 'abandoned']),
  dealer: z.number().int(),
  selector: z.number().int().nullable(),
  trump: suit.nullable(),
  activeSeat: z.number().int(),
  order: z.array(z.string()),
  hands: z.array(z.array(card)),
  trick: z.array(play),
  completed: z.array(trick),
  teams: z.array(team),
  history: z.array(roundResult),
  votes: z.array(z.string()),
});
export type State = z.infer<typeof state>;
const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('select_trump'), suit }),
  z.strictObject({ type: z.literal('play_card'), card: z.uuid() }),
  z.strictObject({ type: z.literal('continue_round') }),
  z.strictObject({ type: z.literal('end_game') }),
]);
export type Action = z.infer<typeof action>;

export const mendikotRules = {
  seats: 4,
  teams: 2,
  decks: 1,
  cardsPerSeat: 13,
  targetRank: '10',
  targetCount: 4,
  maxTricks: 13,
} as const;
export const teamForSeat = (
  seat: number,
  teams = mendikotRules.teams as number,
) => seat % teams;
export function legalMoves(hand: Card[], lead?: Suit) {
  const matching = hand.filter((c) => c.suit === lead);
  return matching.length ? matching : hand;
}
export function trickWinner(plays: z.infer<typeof play>[], trump: Suit | null) {
  const lead = plays[0].card.suit;
  const strength = (c: Card) =>
    (c.suit === trump ? 2 : c.suit === lead ? 1 : 0) * ranks.length +
    ranks.indexOf(c.rank);
  return plays.reduce((best, current) =>
    strength(current.card) > strength(best.card) ? current : best,
  ).seat;
}

type Rules = {
  seats: number;
  teams: 2;
  decks: number;
  cardsPerSeat: number;
  targetRank: Card['rank'];
  targetCount: number;
  maxTricks: number;
};
export function createMendikot(
  random = { shuffle, index: randomIndex },
  rules: Rules = mendikotRules,
) {
  const teamOf = (seat: number) => teamForSeat(seat, rules.teams);
  const roundStats = (s: State) =>
    s.teams.map((_, id) => {
      const tricks = s.completed.filter((t) => teamOf(t.winner) === id);
      return {
        tricks: tricks.length,
        tens: tricks.flatMap((t) =>
          t.plays.flatMap(({ card }) =>
            card.rank === rules.targetRank ? [card.suit] : [],
          ),
        ),
      };
    });
  function newRound(
    mode: State['mode'],
    order: string[],
    teams: State['teams'],
    history: State['history'],
  ): State {
    if (
      order.length !== rules.seats ||
      new Set(order).size !== rules.seats ||
      rules.seats % rules.teams !== 0
    )
      throw new Error('Mendikot requires a full table');
    const seats = order.map((_, i) => i);
    const previous = history.at(-1);
    function choose(team?: number) {
      const eligible = seats.filter(
        (seat) => team === undefined || teamOf(seat) === team,
      );
      return eligible[random.index(eligible.length)];
    }
    const dealer = choose(previous?.loser);
    const selector = mode === 'open' ? choose(previous?.winner) : null;
    const deck = makeDeck({ decks: rules.decks }).flatMap(
      ({ id, suit, rank }) => (suit ? [{ id, suit, rank }] : []),
    );
    return {
      mode,
      round: history.length + 1,
      phase: selector === null ? 'play' : 'trump',
      dealer,
      selector,
      trump: null,
      activeSeat: selector ?? (dealer + 1) % rules.seats,
      order,
      hands: deal(random.shuffle(deck), rules.seats, rules.cardsPerSeat).hands,
      trick: [],
      completed: [],
      teams,
      history,
      votes: [],
    };
  }
  function resolve(s: State) {
    const winner = trickWinner(s.trick, s.trump);
    const teamIndex = teamOf(winner);
    s.completed.push({ plays: s.trick, winner });
    s.teams[teamIndex].tricks++;
    s.teams[teamIndex].tens += s.trick.filter(
      (p) => p.card.rank === rules.targetRank,
    ).length;
    s.trick = [];
    s.activeSeat = winner;
    const teams = roundStats(s);
    const sweep = teams.findIndex((t) => t.tens.length === rules.targetCount);
    if (sweep === -1 && s.completed.length < rules.maxTricks) return;
    const winning =
      sweep === -1
        ? teams
            .map((_, i) => i)
            .sort(
              (a, b) =>
                teams[b].tens.length - teams[a].tens.length ||
                teams[b].tricks - teams[a].tricks,
            )[0]
        : sweep;
    const losing = teams.findIndex((_, id) => id !== winning);
    const victors = s.teams[winning],
      defeated = s.teams[losing];
    victors.won++;
    defeated.lost++;
    let kotChange: 'none' | 'cleared' | 'assigned' = 'none';
    if (sweep !== -1) {
      victors.achieved++;
      defeated.conceded++;
      if (victors.kot > 0) {
        victors.kot--;
        kotChange = 'cleared';
      } else {
        defeated.kot++;
        kotChange = 'assigned';
      }
    }
    s.history.push({
      round: s.round,
      winner: winning,
      loser: losing,
      mendikot: sweep !== -1,
      early: s.completed.length < rules.maxTricks,
      teams,
      completed: s.completed,
      kot: s.teams.map((t) => t.kot),
      kotChange,
    });
    s.phase = 'vote';
  }
  const active = (s: State) => s.order[s.activeSeat];
  return {
    config,
    state,
    action,
    initial(
      { mode }: z.infer<typeof config>,
      { players }: { players: string[] },
    ) {
      return newRound(
        mode,
        players,
        Array.from({ length: rules.teams }, () => ({
          kot: 0,
          won: 0,
          lost: 0,
          achieved: 0,
          conceded: 0,
          tricks: 0,
          tens: 0,
        })),
        [],
      );
    },
    apply(
      old: State,
      a: Action,
      { actor, players }: { actor: string; players: string[] },
    ): State | null {
      if (
        !players.includes(actor) ||
        old.phase === 'complete' ||
        old.phase === 'abandoned'
      )
        return null;
      const s = structuredClone(old);
      if (s.phase === 'vote') {
        if (a.type === 'end_game') return { ...s, phase: 'complete' };
        if (a.type !== 'continue_round' || s.votes.includes(actor)) return null;
        s.votes = [...s.votes.filter((id) => players.includes(id)), actor];
        if (
          players.length === rules.seats &&
          players.every((id) => s.votes.includes(id))
        )
          return newRound(s.mode, players, s.teams, s.history);
        return s;
      }
      if (
        actor !== active(s) ||
        players.length !== s.order.length ||
        players.some((p, i) => p !== s.order[i])
      )
        return null;
      if (s.phase === 'trump' && a.type === 'select_trump') {
        s.trump = a.suit;
        s.phase = 'play';
        s.activeSeat = (s.dealer + 1) % rules.seats;
        return s;
      }
      if (s.phase !== 'play' || a.type !== 'play_card') return null;
      const lead = s.trick[0]?.card.suit;
      const hand = s.hands[s.activeSeat];
      const picked = legalMoves(hand, lead).find((c) => c.id === a.card);
      if (!picked) return null;
      if (s.mode === 'cut' && !s.trump && lead && picked.suit !== lead)
        s.trump = picked.suit;
      s.hands[s.activeSeat] = hand.filter((c) => c.id !== picked.id);
      s.trick.push({ seat: s.activeSeat, card: picked });
      if (s.trick.length === s.order.length) resolve(s);
      else s.activeSeat = (s.activeSeat + 1) % rules.seats;
      return s;
    },
    publicState(s: State) {
      return {
        mode: s.mode,
        round: s.round,
        phase: s.phase,
        dealer: s.dealer,
        selector: s.selector,
        trump: s.trump,
        active: active(s),
        activeSeat: s.activeSeat,
        trick: s.trick,
        completed: s.completed,
        maxTricks: rules.maxTricks,
        targetCount: rules.targetCount,
        teams: s.teams,
        roundTeams: roundStats(s),
        history: s.history.map(
          ({
            round,
            winner,
            loser,
            mendikot,
            early,
            teams,
            kot,
            kotChange,
          }) => ({
            round,
            winner,
            loser,
            mendikot,
            early,
            teams,
            kot,
            kotChange,
          }),
        ),
        votes: s.votes,
        counts: s.hands.map((h) => h.length),
      };
    },
    privateState(s: State, id: string) {
      const playing = s.phase === 'play' || s.phase === 'trump';
      const hand = playing ? (s.hands[s.order.indexOf(id)] ?? []) : [];
      return {
        id,
        hand,
        legal:
          s.phase === 'play' && id === active(s)
            ? legalMoves(hand, s.trick[0]?.card.suit).map((c) => c.id)
            : [],
      };
    },
    result(s: State) {
      return s.phase === 'complete' || s.phase === 'abandoned'
        ? { status: s.phase, teams: s.teams, rounds: s.history }
        : null;
    },
  };
}
export const mendikot = createMendikot();
export type PublicState = ReturnType<typeof mendikot.publicState>;
export type PrivateState = ReturnType<typeof mendikot.privateState>;
