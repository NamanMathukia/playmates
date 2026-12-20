import { z } from 'zod';
import { deal, makeDeck, shuffle } from '@/engines/card-engine/cards';
import { randomIndex } from '@/core/bots/random';
import {
  card,
  destinations,
  hasDestination,
  openingStrength,
  suit,
  type Card,
} from './rules';

const seat = z.number().int().min(0).max(3);
const stats = z.object({
  central: z.number(),
  sent: z.number(),
  received: z.number(),
  calls: z.number(),
  correct: z.number(),
  incorrect: z.number(),
  penalized: z.number(),
  penaltyReceived: z.number(),
  penaltyGiven: z.number(),
  recycled: z.number(),
  longest: z.number(),
});
const counters = {
  central: 0,
  sent: 0,
  received: 0,
  calls: 0,
  correct: 0,
  incorrect: 0,
  penalized: 0,
  penaltyReceived: 0,
  penaltyGiven: 0,
  recycled: 0,
  longest: 0,
};
const center = z.object({
  clubs: z.array(card),
  diamonds: z.array(card),
  hearts: z.array(card),
  spades: z.array(card),
});
const tops = z.object({
  clubs: card.nullable(),
  diamonds: card.nullable(),
  hearts: card.nullable(),
  spades: card.nullable(),
});
const observation = z.object({
  card,
  center: tops,
  tops: z.array(card.nullable()),
  missedBy: z.enum(['reveal', 'own']),
});
const call = z.object({
  caller: seat,
  target: seat,
  penalized: seat,
  correct: z.boolean(),
  count: z.number(),
  window: z.number(),
});
const notice = z.object({
  type: z.enum(['reveal', 'recycle', 'central', 'transfer', 'own', 'call']),
  seat,
  move: z.number(),
  to: seat.optional(),
});
const results = z.object({
  round: z.number(),
  winners: z.array(seat),
  seats: z.array(z.object({ stats, controller: z.string().nullable() })),
});
const state = z.object({
  phase: z.enum(['intro', 'play', 'vote', 'complete']),
  round: z.number(),
  controllers: z.array(z.string()),
  credit: z.array(z.string().nullable()),
  activeSeat: seat,
  starter: seat,
  introUntil: z.number(),
  hidden: z.array(z.array(card)),
  played: z.array(z.array(card)),
  center,
  revealed: card.nullable(),
  move: z.number(),
  turnPlacements: z.number(),
  window: z
    .object({ id: z.number(), seat, observations: z.array(observation) })
    .nullable(),
  lastCall: call.nullable(),
  payments: z.array(
    z.object({ window: z.number(), cards: z.array(card) }).nullable(),
  ),
  notice: notice.nullable(),
  history: z.array(notice),
  stats: z.array(stats),
  rounds: z.array(results),
  votes: z.array(z.string()),
});
const source = z.enum(['revealed', 'played']);
const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('advance_intro') }),
  z.strictObject({ type: z.literal('reveal_card') }),
  z.strictObject({ type: z.literal('place_central'), source, suit }),
  z.strictObject({ type: z.literal('transfer_card'), source, to: seat }),
  z.strictObject({ type: z.literal('place_own') }),
  z.strictObject({
    type: z.literal('call_mangoose'),
    window: z.number().int().positive(),
  }),
  z.strictObject({ type: z.literal('continue_round') }),
  z.strictObject({ type: z.literal('end_game') }),
]);
export type State = z.infer<typeof state>;
export type Action = z.infer<typeof action>;
const visibleCenter = (s: State) => ({
  clubs: s.center.clubs.at(-1) ?? null,
  diamonds: s.center.diamonds.at(-1) ?? null,
  hearts: s.center.hearts.at(-1) ?? null,
  spades: s.center.spades.at(-1) ?? null,
});
function note(
  s: State,
  type: z.infer<typeof notice>['type'],
  seat: number,
  to?: number,
) {
  const event =
    to === undefined
      ? { type, seat, move: s.move }
      : { type, seat, move: s.move, to };
  s.notice = event;
  s.history.push(event);
}
function checkWinners(s: State) {
  const winners = s.hidden.flatMap((stack, i) =>
    !stack.length && !s.played[i].length && !(i === s.activeSeat && s.revealed)
      ? [i]
      : [],
  );
  if (!winners.length) return;
  s.phase = 'vote';
  s.window = null;
  s.rounds.push({
    round: s.round,
    winners,
    seats: s.stats.map((stats, i) => ({ stats, controller: s.credit[i] })),
  });
}
function placement(s: State, actor: number) {
  s.turnPlacements++;
  s.stats[actor].longest = Math.max(s.stats[actor].longest, s.turnPlacements);
}
function startWindow(s: State, actor: number) {
  s.move++;
  if (s.window?.seat !== actor)
    s.window = { id: s.move, seat: actor, observations: [] };
}
function copy(old: State): State {
  return {
    ...old,
    hidden: old.hidden.map((pile) => [...pile]),
    played: old.played.map((pile) => [...pile]),
    center: {
      clubs: [...old.center.clubs],
      diamonds: [...old.center.diamonds],
      hearts: [...old.center.hearts],
      spades: [...old.center.spades],
    },
    stats: old.stats.map((value) => ({ ...value })),
    payments: [...old.payments],
    window: old.window
      ? { ...old.window, observations: [...old.window.observations] }
      : null,
    rounds: [...old.rounds],
    votes: [...old.votes],
    history: [...old.history],
  };
}
export const introMs = 2600;
export function createMangoose(
  random = { shuffle, index: randomIndex, now: Date.now },
) {
  function start(players: string[], rounds: State['rounds'], move = 0): State {
    if (
      players.length < 2 ||
      players.length > 4 ||
      new Set(players).size !== players.length
    )
      throw new Error('Mangoose requires 2 to 4 distinct seats');
    const pack = random.shuffle(
      makeDeck().flatMap((c) =>
        c.suit ? [{ id: c.id, rank: c.rank, suit: c.suit }] : [],
      ),
    );
    const { hands, remaining } = deal(
      pack,
      players.length,
      Math.floor(52 / players.length),
    );
    const extraSeat = remaining.length ? random.index(players.length) : 0;
    remaining.forEach((card, i) =>
      hands[(extraSeat + i) % hands.length].push(card),
    );
    const starter = hands.reduce(
      (best, pile, i) =>
        openingStrength(pile.at(-1)!) > openingStrength(hands[best].at(-1)!)
          ? i
          : best,
      0,
    );
    return {
      phase: 'intro',
      round: rounds.length + 1,
      controllers: players,
      credit: [...players],
      activeSeat: starter,
      starter,
      introUntil: random.now() + introMs,
      hidden: hands,
      played: players.map(() => []),
      center: { spades: [], hearts: [], diamonds: [], clubs: [] },
      revealed: null,
      move,
      turnPlacements: 0,
      window: null,
      lastCall: null,
      payments: players.map(() => null),
      notice: null,
      history: [],
      stats: players.map(() => ({ ...counters })),
      rounds,
      votes: [],
    };
  }
  return {
    config: z.strictObject({}),
    state,
    action,
    initial(_config: object, { players }: { players: string[] }) {
      return start(players, []);
    },
    apply(
      old: State,
      a: Action,
      { actor, players }: { actor: string; players: string[] },
    ): State | null {
      const index = old.controllers.indexOf(actor);
      if (index < 0 || !players.includes(actor) || old.phase === 'complete')
        return null;
      if (old.phase === 'intro') {
        return a.type === 'advance_intro' && random.now() >= old.introUntil
          ? { ...old, phase: 'play' }
          : null;
      }
      if (old.phase === 'vote') {
        if (a.type === 'end_game') return { ...old, phase: 'complete' };
        if (a.type !== 'continue_round' || old.votes.includes(actor))
          return null;
        const votes = [...old.votes, actor];
        return players.length === old.controllers.length &&
          players.every((id) => votes.includes(id))
          ? start(players, old.rounds, old.move)
          : { ...old, votes };
      }
      if (a.type === 'call_mangoose') {
        if (old.window?.id !== a.window || old.window.seat === index)
          return null;
        const s = copy(old);
        const target = old.window.seat;
        const correct = old.window.observations.some((o) =>
          hasDestination(destinations(o.card, o.center, o.tops, target)),
        );
        const penalized = correct ? target : index;
        const paid: Card[] = [];
        const caller = s.stats[index];
        caller.calls++;
        if (correct) caller.correct++;
        else caller.incorrect++;
        const recipient = s.stats[penalized];
        recipient.penalized++;
        for (let offset = 1; offset < s.controllers.length; offset++) {
          const giver = (penalized + offset) % s.controllers.length;
          const card = s.hidden[giver].pop() ?? s.played[giver].shift();
          if (card) {
            paid.push(card);
            s.stats[giver].penaltyGiven++;
          }
        }
        s.hidden[penalized].push(...paid);
        recipient.penaltyReceived += paid.length;
        s.payments[penalized] = { window: a.window, cards: paid };
        s.lastCall = {
          caller: index,
          target,
          penalized,
          correct,
          count: paid.length,
          window: a.window,
        };
        s.window = null;
        s.move++;
        note(s, 'call', index, penalized);
        checkWinners(s);
        return s;
      }
      if (old.activeSeat !== index) return null;
      const s = copy(old);
      const visible = visibleCenter(s);
      const personalTops = s.played.map((pile) => pile.at(-1) ?? null);
      if (a.type === 'reveal_card') {
        if (s.revealed || (!s.hidden[index].length && !s.played[index].length))
          return null;
        startWindow(s, index);
        if (personalTops[index])
          s.window!.observations.push({
            card: personalTops[index],
            center: visible,
            tops: personalTops,
            missedBy: 'reveal',
          });
        const recycling = !s.hidden[index].length;
        if (recycling) {
          s.hidden[index] = s.played[index];
          s.played[index] = [];
          s.stats[index].recycled++;
        }
        s.revealed = s.hidden[index].shift()!;
        note(s, recycling ? 'recycle' : 'reveal', index);
        return s;
      }
      if (a.type === 'place_own') {
        if (!s.revealed) return null;
        startWindow(s, index);
        s.window!.observations.push({
          card: s.revealed,
          center: visible,
          tops: personalTops,
          missedBy: 'own',
        });
        const top = personalTops[index];
        if (top)
          s.window!.observations.push({
            card: top,
            center: visible,
            tops: personalTops,
            missedBy: 'own',
          });
        s.played[index].push(s.revealed);
        s.revealed = null;
        placement(s, index);
        s.turnPlacements = 0;
        s.activeSeat = (index + 1) % s.controllers.length;
        note(s, 'own', index);
        return s;
      }
      if (a.type !== 'place_central' && a.type !== 'transfer_card') return null;
      if (s.revealed && a.source === 'played') return null;
      const selected =
        a.source === 'revealed' ? s.revealed : personalTops[index];
      if (!selected) return null;
      const options = destinations(selected, visible, personalTops, index);
      if (
        a.type === 'place_central'
          ? !options.central || selected.suit !== a.suit
          : !options.opponents.includes(a.to)
      )
        return null;
      startWindow(s, index);
      if (a.source === 'revealed') s.revealed = null;
      else s.played[index].pop();
      placement(s, index);
      if (a.type === 'place_central') {
        s.center[a.suit].push(selected);
        s.stats[index].central++;
        note(s, 'central', index);
      } else {
        s.played[a.to].push(selected);
        s.stats[index].sent++;
        s.stats[a.to].received++;
        note(s, 'transfer', index, a.to);
      }
      checkWinners(s);
      return s;
    },
    publicState(s: State) {
      return {
        phase: s.phase,
        round: s.round,
        active: s.controllers[s.activeSeat],
        activeSeat: s.activeSeat,
        starter: s.starter,
        introUntil: s.phase === 'intro' ? s.introUntil : null,
        opening:
          s.phase === 'intro' ? s.hidden.map((pile) => pile.at(-1)!) : [],
        played: s.played.map((pile) => pile.at(-1) ?? null),
        center: visibleCenter(s),
        revealed: s.revealed,
        window: s.window ? { id: s.window.id, seat: s.window.seat } : null,
        lastCall: s.lastCall,
        notice: s.notice,
        votes: s.votes,
        results: s.rounds.map(({ round, winners, seats }) => ({
          round,
          winners,
          seats: seats.map((entry) => entry.stats),
        })),
      };
    },
    privateState(s: State, id: string) {
      const seat = s.controllers.indexOf(id);
      return {
        id,
        seat,
        hiddenCount: s.hidden[seat]?.length ?? 0,
        playedCount: s.played[seat]?.length ?? 0,
        payment: s.payments[seat] ?? null,
      };
    },
    result(s: State) {
      return s.phase === 'complete'
        ? { status: 'complete', rounds: s.rounds }
        : null;
    },
  };
}
export const mangoose = createMangoose();
export type PublicState = ReturnType<typeof mangoose.publicState>;
export type PrivateState = ReturnType<typeof mangoose.privateState>;
export type Observation = z.infer<typeof observation>;
