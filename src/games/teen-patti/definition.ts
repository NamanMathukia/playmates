import { z } from 'zod';
import { deal, makeDeck } from '@/engines/card-engine/cards';
import { randomIndex, shuffled } from '@/core/bots/random';
import {
  boot,
  card,
  config,
  inPool,
  limit,
  modeId,
  modes,
  type Card,
} from './modes';
import { compare, evaluate, settleLedger } from './rules';

const numbers = z.array(z.number().int());
const seat = z.object({
  balance: z.number(),
  contribution: z.number(),
  seen: z.boolean(),
  packed: z.boolean(),
  acted: z.boolean(),
});
const stats = z.object({
  score: z.number(),
  wins: z.number(),
  played: z.number(),
  contributed: z.number(),
  won: z.number(),
  refunded: z.number(),
  best: z.number(),
  packs: z.number(),
  blind: z.number(),
  seen: z.number(),
  requests: z.number(),
  comparisons: z.number(),
  shows: z.number(),
  allIns: z.number(),
  bestHand: z.string(),
  bestKey: numbers,
});
const visibleStats = stats.omit({ bestKey: true });
const evaluation = z.object({
  key: numbers,
  label: z.string(),
  cards: z.array(card),
  faces: z.array(card.pick({ rank: true, suit: true })),
});
const result = z.object({
  mode: modeId,
  number: z.number(),
  reason: z.string(),
  winnings: numbers,
  refunds: numbers,
  contributions: numbers,
  net: numbers,
  pots: z.array(
    z.object({ amount: z.number(), winners: numbers, candidates: numbers }),
  ),
  reveals: z.array(
    z.object({ seat: z.number(), hand: z.array(card), evaluation }),
  ),
});
const state = z.object({
  cfg: config,
  controllers: z.array(z.string()),
  departures: numbers.default([]),
  dealer: z.number().int(),
  round: z.number().int(),
  phase: z.enum([
    'announcement',
    'play',
    'sideshow',
    'round_result',
    'choose_mode',
    'complete',
  ]),
  activeSeat: z.number().int(),
  mode: modeId,
  deadline: z.number().nullable(),
  seats: z.array(seat),
  stats: z.array(stats),
  hands: z.array(z.array(card)),
  stock: z.array(card),
  indicators: z.array(card),
  retired: z.array(card),
  hidden: card.nullable(),
  pot: z.number(),
  minimum: z.number(),
  blocked: z.boolean(),
  response: z.number().nullable(),
  turnTime: z.number(),
  comparison: z
    .object({
      seats: numbers,
      hands: z.array(z.array(card)),
      winner: z.number(),
    })
    .nullable(),
  results: z.array(result),
  messages: z.array(z.string()),
  started: z.number(),
  ended: z.number().nullable(),
  ownership: z.array(
    z.object({ seat: z.number(), player: z.string(), round: z.number() }),
  ),
});
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('view') }),
  z.object({ type: z.literal('pack') }),
  z.object({ type: z.literal('all_in') }),
  z.object({ type: z.literal('show') }),
  z.object({
    type: z.literal('play'),
    points: z.number().int().min(1).max(40000),
  }),
  z.object({ type: z.literal('request_sideshow') }),
  z.object({ type: z.literal('respond'), accept: z.boolean() }),
  z.object({ type: z.literal('choose_mode'), mode: modeId }),
  z.object({ type: z.literal('tick') }),
  z.object({ type: z.literal('restart') }),
]);
export type State = z.infer<typeof state>;
export type Action = z.infer<typeof action>;
type Context = { actor: string; players: string[]; host?: string };
const turnMs = 30000;
const emptyStats = () => ({
  score: 0,
  wins: 0,
  played: 0,
  contributed: 0,
  won: 0,
  refunded: 0,
  best: 0,
  packs: 0,
  blind: 0,
  seen: 0,
  requests: 0,
  comparisons: 0,
  shows: 0,
  allIns: 0,
  bestHand: '',
  bestKey: [],
});
const eligible = (s: State) => s.seats.flatMap((p, i) => (p.packed ? [] : [i]));
const actorSeat = (s: State) =>
  s.phase === 'sideshow'
    ? s.response
    : s.phase === 'play'
      ? s.activeSeat
      : null;
const capacity = (s: State) =>
  limit(s.cfg.points, s.controllers.length) - s.pot;
const allActed = (s: State) => s.seats.every((p) => p.acted);
const message = (s: State, text: string) => {
  s.messages = [...s.messages.slice(-7), text];
};
function previous(s: State) {
  for (let step = 1; step < s.seats.length; step++) {
    const i = (s.activeSeat - step + s.seats.length) % s.seats.length;
    if (!s.seats[i].packed) return i;
  }
  return null;
}
function canRequest(s: State) {
  const p = s.seats[s.activeSeat];
  const other = previous(s);
  return (
    s.phase === 'play' &&
    s.mode !== 10 &&
    !s.hidden &&
    !s.blocked &&
    p.seen &&
    other !== null &&
    s.seats[other].seen &&
    s.seats[other].balance > 0 &&
    p.balance >= Math.min(s.minimum, capacity(s))
  );
}
function publicView(s: State) {
  const active = actorSeat(s);
  return {
    phase: s.phase,
    active: active === null ? null : s.controllers[active],
    controllers: s.controllers,
    departurePending: s.departures.length > 0,
    round: s.round,
    mode: s.mode,
    deadline: s.deadline,
    dealer: s.dealer,
    cfg: s.cfg,
    seats: s.seats,
    stats: s.stats.map((value) => visibleStats.parse(value)),
    pot: s.pot,
    minimum: s.minimum,
    limit: limit(s.cfg.points, s.controllers.length),
    indicators: s.indicators,
    mystery: Boolean(s.hidden),
    messages: s.messages,
    results: s.results,
    started: s.started,
    ended: s.ended,
    ownership: s.ownership,
  };
}
function privateView(s: State, player: string) {
  const i = s.controllers.indexOf(player);
  const p = s.seats[i];
  const playing = s.phase === 'play' || s.phase === 'sideshow';
  const own = playing && p?.seen && s.mode !== 10 ? s.hands[i] : [];
  const current = s.phase === 'play' && s.activeSeat === i;
  return {
    seat: i,
    hand: own,
    cobra:
      playing && p && s.mode === 10
        ? s.hands.map((hand, j) => (j === i ? [] : hand))
        : [],
    best: own.length && !s.hidden ? evaluate(s.mode, own, s.indicators) : null,
    comparison: s.comparison?.seats.includes(i) ? s.comparison : null,
    view: Boolean(
      p &&
      p.balance > 0 &&
      s.phase === 'play' &&
      !p.packed &&
      !p.seen &&
      s.mode !== 10,
    ),
    turn: current,
    show: current && allActed(s) && !s.blocked,
    request: current && canRequest(s),
    respond: s.phase === 'sideshow' && s.response === i,
    maximum: current ? Math.min(2 * s.minimum, p.balance, capacity(s)) : 0,
    allIn: current && p.balance < s.minimum,
    fee: current ? Math.min(s.minimum, p.balance, capacity(s)) : 0,
  };
}

export function createTeenPatti(
  random = { index: randomIndex, now: Date.now },
) {
  const now = random.now;
  const shuffle = <T>(items: T[]) => shuffled(items, random.index);
  function announce(s: State, mode: number) {
    Object.assign(s, {
      mode,
      phase: 'announcement',
      deadline: now() + 2500,
      seats: [],
      hands: [],
      stock: [],
      indicators: [],
      retired: [],
      hidden: null,
      pot: 0,
      minimum: boot(s.cfg.points),
      response: null,
      comparison: null,
      blocked: false,
      messages: [modes[mode].name + ' begins shortly.'],
    });
    return s;
  }
  function fresh(cfg: State['cfg'], context: Context): State {
    if (context.players.length < 3 || context.players.length > 10)
      throw new RangeError('Teen Patti requires three to ten players');
    const mode = cfg.strategy === 1 ? randomMode(cfg) : cfg.mode;
    return announce(
      {
        cfg,
        departures: [],
        controllers: context.players,
        round: 1,
        dealer: random.index(context.players.length),
        phase: 'announcement',
        mode,
        deadline: null,
        seats: [],
        hands: [],
        stock: [],
        indicators: [],
        retired: [],
        hidden: null,
        pot: 0,
        minimum: 0,
        blocked: false,
        response: null,
        turnTime: 0,
        comparison: null,
        results: [],
        messages: [],
        activeSeat: 0,
        stats: context.players.map(emptyStats),
        started: now(),
        ended: null,
        ownership: context.players.map((player, seat) => ({
          player,
          seat,
          round: 1,
        })),
      },
      mode,
    );
  }
  function randomMode(cfg: State['cfg']) {
    const choices = modes.flatMap((_, i) => (inPool(cfg.pool, i) ? [i] : []));
    return choices[random.index(choices.length)];
  }
  function nextRound(s: State, mode: number) {
    s.round++;
    s.dealer = (s.dealer + 1) % s.controllers.length;
    return announce(s, mode);
  }
  function revealJoker(s: State) {
    if (!s.hidden) return;
    s.indicators = [s.hidden];
    s.hidden = null;
    message(s, 'The mystery joker rank has been revealed.');
  }
  function finish(s: State, reason: string, show: boolean) {
    const contenders = eligible(s);
    if (show) revealJoker(s);
    const reveals = show
      ? contenders.map((i) => ({
          seat: i,
          hand: s.hands[i],
          evaluation: evaluate(s.mode, s.hands[i], s.indicators),
        }))
      : [];
    const contributions = s.seats.map((p) => p.contribution);
    const { winnings, refunds, pots } = settleLedger(
      contributions,
      contenders,
      new Map(reveals.map((x) => [x.seat, x.evaluation.key])),
      s.dealer,
    );
    const net = s.seats.map((p, i) => {
      p.balance += winnings[i] + refunds[i];
      const delta = p.balance - s.cfg.points;
      const total = s.stats[i];
      total.score += delta;
      total.wins += Number(Boolean(pots[0]?.winners.includes(i)));
      total.played++;
      total.contributed += p.contribution;
      total.won += winnings[i];
      total.refunded += refunds[i];
      total.best = total.played === 1 ? delta : Math.max(total.best, delta);
      const hand = reveals.find((x) => x.seat === i)?.evaluation;
      if (
        hand &&
        (!total.bestKey.length || compare(hand.key, total.bestKey) > 0)
      ) {
        total.bestKey = hand.key;
        total.bestHand = hand.label;
      }
      return delta;
    });
    s.results.push({
      mode: s.mode,
      number: s.round,
      reason,
      winnings,
      refunds,
      contributions,
      net,
      pots,
      reveals,
    });
    s.phase = 'round_result';
    s.deadline = now() + 10000;
    s.pot = 0;
    s.response = null;
    message(s, reason);
    return s;
  }
  function advance(s: State, from: number) {
    const remaining = eligible(s);
    if (remaining.length === 1)
      return finish(s, 'Last remaining player', false);
    if (allActed(s)) revealJoker(s);
    if (capacity(s) === 0)
      return finish(s, 'Automatic Show at the pot limit', true);
    if (remaining.filter((i) => s.seats[i].balance > 0).length <= 1)
      return finish(s, 'Automatic Show after all-in contributions', true);
    for (let offset = 1; offset <= s.seats.length; offset++) {
      const i = (from + offset) % s.seats.length;
      if (!s.seats[i].packed && s.seats[i].balance) {
        s.activeSeat = i;
        break;
      }
    }
    s.phase = 'play';
    s.deadline = now() + turnMs;
    s.response = null;
    s.blocked = false;
    return s;
  }
  function begin(s: State) {
    const n = s.controllers.length;
    for (let tries = 0; tries < 8; tries++) {
      const deck = makeDeck().filter((c): c is Card => c.suit !== null);
      const { hands, remaining } = deal(shuffle(deck), n, modes[s.mode].cards);
      const count = [5, 7].includes(s.mode)
        ? 3
        : [1, 6, 11].includes(s.mode)
          ? 1
          : 0;
      const indicators = remaining.slice(0, count);
      const bust = hands.map(
        (hand) =>
          s.mode === 11 && hand.some((c) => c.rank === indicators[0].rank),
      );
      if (bust.every(Boolean)) continue;
      s.hands = hands;
      s.stock = remaining.slice(count);
      s.hidden = s.mode === 6 ? indicators[0] : null;
      s.indicators = s.hidden ? [] : indicators;
      s.pot = s.minimum * n;
      s.seats = bust.map((packed, i) => {
        if (packed) s.stats[i].packs++;
        return {
          balance: s.cfg.points - s.minimum,
          contribution: s.minimum,
          seen: false,
          packed,
          acted: packed,
        };
      });
      if (bust.some(Boolean))
        message(
          s,
          'Bust rank eliminated ' + bust.filter(Boolean).length + ' players.',
        );
      return advance(s, s.dealer);
    }
    message(s, 'Everyone busted. Redealing this round.');
    s.deadline = now() + 2500;
    return s;
  }
  function pack(s: State, i: number) {
    s.seats[i].packed = true;
    s.seats[i].acted = true;
    s.stats[i].packs++;
    message(s, 'Seat ' + (i + 1) + ' packed.');
    if (eligible(s).length <= 1 || ![5, 7].includes(s.mode)) return;
    s.retired.push(...s.indicators);
    if (s.mode === 7) {
      s.indicators = s.hands[i];
      s.hands[i] = [];
    } else {
      if (s.stock.length < 3) {
        s.stock = shuffle([...s.stock, ...s.retired]);
        s.retired = [];
      }
      s.indicators = s.stock.splice(0, 3);
    }
    message(s, 'The joker indicators changed.');
  }
  function contribute(s: State, i: number, points: number) {
    const p = s.seats[i];
    const paid = Math.min(capacity(s), p.balance, points);
    p.balance -= paid;
    p.contribution += paid;
    s.pot += paid;
    if (!p.balance) {
      s.stats[i].allIns++;
      message(s, 'Seat ' + (i + 1) + ' went all-in.');
    }
    return paid;
  }
  function turn(s: State, i: number) {
    const p = s.seats[i];
    p.acted = true;
    s.stats[i][p.seen ? 'seen' : 'blind']++;
  }
  function reject(s: State) {
    s.phase = 'play';
    s.response = null;
    s.blocked = true;
    s.deadline = now() + s.turnTime;
    message(s, 'Sideshow declined.');
    return s;
  }
  function tick(s: State) {
    if (s.phase === 'announcement') return begin(s);
    if (s.phase === 'sideshow') return reject(s);
    if (s.phase === 'play') {
      turn(s, s.activeSeat);
      pack(s, s.activeSeat);
      return advance(s, s.activeSeat);
    }
    if (s.phase === 'choose_mode') return nextRound(s, s.mode);
    if (s.phase === 'round_result') {
      if (s.round === s.cfg.rounds) {
        s.phase = 'complete';
        s.ended = now();
        s.deadline = null;
      } else if (s.cfg.strategy === 2) {
        s.phase = 'choose_mode';
        s.deadline = now() + 15000;
      } else
        return nextRound(
          s,
          s.cfg.strategy === 1 ? randomMode(s.cfg) : s.cfg.mode,
        );
      return s;
    }
    return null;
  }
  return {
    config,
    state,
    action,
    initial: fresh,
    publicState: publicView,
    privateState: privateView,
    result: () => null,
    apply(
      old: State,
      a: Action,
      { actor, players, host }: Context,
    ): State | null {
      const i = old.controllers.indexOf(actor);
      if (i < 0 || !players.includes(actor)) return null;
      const s = structuredClone(old);
      const expired = s.deadline !== null && now() >= s.deadline;
      if (s.departures.length) {
        if (a.type !== 'tick') return null;
        const departing = s.departures.splice(0);
        const from = s.activeSeat;
        const response = s.response;
        const oldDeadline = s.deadline;
        for (const left of departing) {
          if (!s.seats[left].packed) pack(s, left);
          if (eligible(s).length <= 1)
            return finish(s, 'Last remaining player', false);
        }
        if (eligible(s).filter((i) => s.seats[i].balance > 0).length <= 1)
          return finish(s, 'Automatic Show after all-in contributions', true);
        if (allActed(s)) revealJoker(s);
        if (s.seats[from].packed) return advance(s, from);
        if (response !== null && s.seats[response].packed) return reject(s);
        s.deadline = oldDeadline;
        return s;
      }
      if (a.type === 'tick') return expired ? tick(s) : null;
      if (expired) return null;
      if (a.type === 'restart')
        return s.phase === 'complete' && actor === (host ?? s.controllers[0])
          ? fresh(s.cfg, { actor, players })
          : null;
      if (a.type === 'choose_mode')
        return s.phase === 'choose_mode' && actor === (host ?? s.controllers[0])
          ? nextRound(s, a.mode)
          : null;
      const p = s.seats[i];
      if (!p || p.packed || !p.balance) return null;
      if (a.type === 'view') {
        if (s.phase !== 'play' || p.seen || s.mode === 10) return null;
        p.seen = true;
        return s;
      }
      if (a.type === 'respond') {
        if (s.phase !== 'sideshow' || s.response !== i) return null;
        if (!a.accept) return reject(s);
        const requester = s.activeSeat;
        contribute(s, requester, s.minimum);
        turn(s, requester);
        if (capacity(s) === 0)
          return finish(s, 'Automatic Show at the pot limit', true);
        const aHand = s.hands[requester],
          bHand = s.hands[i];
        const winner =
          compare(
            evaluate(s.mode, aHand, s.indicators).key,
            evaluate(s.mode, bHand, s.indicators).key,
          ) > 0
            ? requester
            : i;
        s.comparison = { seats: [requester, i], hands: [aHand, bHand], winner };
        s.stats[winner].comparisons++;
        pack(s, winner === i ? requester : i);
        message(s, 'Sideshow accepted and resolved privately.');
        return advance(s, requester);
      }
      if (s.phase !== 'play' || s.activeSeat !== i) return null;
      if (a.type === 'request_sideshow') {
        if (!canRequest(s)) return null;
        s.turnTime = Math.max(1, s.deadline! - now());
        s.deadline = now() + 15000;
        s.phase = 'sideshow';
        s.response = previous(s);
        s.stats[i].requests++;
        s.comparison = null;
        message(s, 'A private sideshow was requested.');
        return s;
      }
      if (a.type === 'show') {
        if (s.blocked || !allActed(s)) return null;
        contribute(s, i, s.minimum);
        turn(s, i);
        s.stats[i].shows++;
        return finish(s, 'Group Show', true);
      }
      if (a.type === 'pack') pack(s, i);
      else if (a.type === 'all_in') {
        if (p.balance >= s.minimum) return null;
        contribute(s, i, p.balance);
      } else if (a.type === 'play') {
        const min = Math.min(s.minimum, capacity(s));
        if (a.points < min || a.points > 2 * s.minimum || a.points > p.balance)
          return null;
        const paid = contribute(s, i, a.points);
        if (paid >= s.minimum) s.minimum = paid;
      }
      turn(s, i);
      return advance(s, i);
    },
  };
}
export const teenPatti = createTeenPatti();
export type PublicState = ReturnType<typeof publicView>;
export type PrivateState = ReturnType<typeof privateView>;
