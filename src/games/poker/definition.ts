import { z } from 'zod';
import { makeDeck } from '@/engines/card-engine/cards';
import { randomIndex, shuffled } from '@/core/bots/random';
import {
  card,
  config,
  evaluate,
  ledger,
  splitPots,
  type Card,
  type Config,
} from './rules';

const street = z.enum(['preflop', 'flop', 'turn', 'river']);
const phase = z.enum([...street.options, 'result', 'waiting']);
const seat = z.object({
  id: z.string(),
  name: z.string(),
  balance: z.number().int(),
  sitting: z.boolean(),
  dealt: z.boolean(),
  folded: z.boolean(),
  stage: z.number().int(),
  total: z.number().int(),
  acted: z.number().nullable(),
  threshold: z.number(),
  vpip: z.boolean(),
  pfr: z.boolean(),
  hole: z.array(card),
});
const event = z.object({
  seat: z.number(),
  action: z.string(),
  amount: z.number(),
});
const reveal = z.object({
  seat: z.number(),
  hole: z.array(card),
  cards: z.array(card),
  category: z.string(),
  key: z.array(z.number()),
});
const handResult = ledger.extend({
  number: z.number(),
  dealer: z.number(),
  small: z.number(),
  big: z.number(),
  board: z.array(card),
  showdown: z.boolean(),
  events: z.array(event),
  reveals: z.array(reveal),
  players: z.array(
    z.object({
      seat: z.number(),
      id: z.string(),
      name: z.string(),
      contributed: z.number(),
      won: z.number(),
      refunded: z.number(),
      net: z.number(),
      folded: z.boolean(),
      vpip: z.boolean(),
      pfr: z.boolean(),
      category: z.string().nullable(),
      strength: z.number().nullable(),
    }),
  ),
});
const state = z.object({
  cfg: config,
  seats: z.array(seat.nullable()),
  phase,
  number: z.number(),
  dealer: z.number(),
  small: z.number(),
  big: z.number(),
  activeSeat: z.number().nullable(),
  required: z.number(),
  increment: z.number(),
  deck: z.array(card),
  burns: z.array(card),
  board: z.array(card),
  events: z.array(event),
  history: z.array(handResult),
  privateRanks: z.record(
    z.string(),
    z.object({ category: z.string(), strength: z.number() }),
  ),
  deadline: z.number().nullable(),
  injected: z.number(),
});
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('check') }),
  z.object({ type: z.literal('call') }),
  z.object({ type: z.literal('fold') }),
  z.object({ type: z.literal('all_in') }),
  z.object({
    type: z.literal('bet'),
    to: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('raise'),
    to: z.number().int().positive(),
  }),
  z.object({ type: z.literal('tick') }),
  z.object({ type: z.literal('refill') }),
  z.object({ type: z.literal('sit'), out: z.boolean() }),
  z.object({ type: z.literal('reveal') }),
]);
export type State = z.infer<typeof state>;
export type Action = z.infer<typeof action>;
type Context = {
  actor: string;
  players: string[];
  seats?: {
    id: string;
    seat: number;
    name?: string;
    inheritsStack?: boolean;
    botDifficulty?: string | null;
  }[];
  capacity?: number;
};
type Seat = z.infer<typeof seat>;
const turnMs = 30000;
const interHandMs = 8500;
const occupied = (s: State) => s.seats.flatMap((p, i) => (p ? [i] : []));
const live = (s: State) =>
  occupied(s).filter((i) => s.seats[i]!.dealt && !s.seats[i]!.folded);
const canAct = (s: State) => live(s).filter((i) => s.seats[i]!.balance > 0);
const betting = (s: State) => s.phase !== 'result' && s.phase !== 'waiting';
const toCall = (s: State, i: number) => {
  const required =
    canAct(s).length > 1
      ? s.required
      : Math.min(
          s.required,
          Math.max(
            0,
            ...live(s)
              .filter((j) => j !== i)
              .map((j) => s.seats[j]!.stage),
          ),
        );
  return Math.max(0, required - s.seats[i]!.stage);
};
const toRaise = (s: State) =>
  s.required < s.cfg.big ? s.cfg.big : s.required + s.increment;
const pot = (s: State) =>
  betting(s) ? s.seats.reduce((sum, p) => sum + (p?.total ?? 0), 0) : 0;
function clockwise(s: State, from: number) {
  return Array.from(
    { length: s.seats.length },
    (_, i) => (from + i + 1 + s.seats.length) % s.seats.length,
  );
}
function log(s: State, i: number, type: string, amount = 0) {
  s.events.push({ seat: i, action: type, amount });
}
function contribution(p: Seat, amount: number) {
  p.balance -= amount;
  p.stage += amount;
  p.total += amount;
}
function legal(s: State, i: number) {
  const p = s.seats[i];
  if (
    !p ||
    !betting(s) ||
    s.activeSeat !== i ||
    p.folded ||
    !p.dealt ||
    !p.balance
  )
    return null;
  const due = toCall(s, i);
  const max = p.stage + p.balance;
  const min = toRaise(s);
  const open =
    canAct(s).length > 1 &&
    (p.acted === null || s.required - p.acted >= p.threshold);
  return {
    due,
    cost: Math.min(due, p.balance),
    check: due === 0,
    call: due > 0,
    fold: true,
    bet: open && s.required === 0 && max >= min,
    raise: open && s.required > 0 && max >= min,
    allIn: due >= p.balance || open,
    min,
    max,
  };
}
function sync(s: State, context: Context) {
  const members = new Map(
    (
      context.seats ??
      context.players.map((id, i) => ({ id, seat: i + 1, name: id }))
    ).map((p) => [p.seat - 1, p]),
  );
  for (let i = 0; i < s.seats.length; i++) {
    const member = members.get(i),
      id = member?.id,
      old = s.seats[i];
    if (!id) s.seats[i] = null;
    else if (old?.id !== id) {
      const inherits = Boolean(
        old && 'inheritsStack' in member! && member.inheritsStack,
      );
      const balance = inherits ? old!.balance : s.cfg.points;
      if (!inherits) s.injected += balance;
      s.seats[i] = {
        id,
        name: member?.name ?? 'Seat ' + (i + 1),
        balance,
        sitting: false,
        dealt: false,
        folded: false,
        stage: 0,
        total: 0,
        acted: null,
        threshold: s.cfg.big,
        vpip: false,
        pfr: false,
        hole: [],
      };
    }
  }
}
function nextEligible(s: State) {
  return occupied(s).filter(
    (i) => !s.seats[i]!.sitting && s.seats[i]!.balance > 0,
  );
}
const publicView = (s: State) => ({
  cfg: s.cfg,
  phase: s.phase,
  number: s.number,
  dealer: s.dealer,
  small: s.small,
  big: s.big,
  activeSeat: s.activeSeat,
  active: s.activeSeat === null ? null : (s.seats[s.activeSeat]?.id ?? null),
  seats: s.seats.map((p) =>
    p
      ? {
          id: p.id,
          name: p.name,
          balance: p.balance,
          sitting: p.sitting,
          dealt: p.dealt,
          folded: p.folded,
          stage: p.stage,
          total: p.total,
          allIn: p.dealt && !p.folded && p.balance === 0,
        }
      : null,
  ),
  board: s.board,
  deadline: s.deadline,
  pot: pot(s),
  potLayers:
    betting(s) && live(s).some((i) => s.seats[i]!.balance === 0)
      ? splitPots(
          s.seats.map((p) => p?.total ?? 0),
          live(s),
          new Map(),
          s.dealer,
        ).pots.map((layer) => ({
          amount: layer.amount,
          eligible: layer.eligible.length,
        }))
      : [],
  required: s.required,
  history: s.history,
  events: s.events.slice(-16),
});
const privateView = (s: State, id: string) => {
  const i = s.seats.findIndex((p) => p?.id === id);
  const p = s.seats[i];
  return {
    seat: i,
    hole: p?.hole ?? [],
    legal: legal(s, i),
    strength:
      p?.hole.length === 2 && s.board.length >= 3
        ? evaluate([...p.hole, ...s.board]).category
        : null,
    refill: !betting(s) && s.cfg.refill && p?.balance === 0,
    sit: !betting(s) && Boolean(p),
    sitting: p?.sitting ?? false,
    reveal:
      s.phase === 'result' &&
      Boolean(p) &&
      Boolean(s.history.at(-1)?.pots.some((pot) => pot.winners.includes(i))) &&
      !s.history.at(-1)?.showdown &&
      !s.history.at(-1)?.reveals.length,
  };
};

export function createPoker(random = { index: randomIndex, now: Date.now }) {
  const now = random.now;
  function settle(s: State) {
    const survivors = live(s),
      showdown = survivors.length > 1;
    const reveals = showdown
      ? survivors.map((i) => ({
          seat: i,
          hole: s.seats[i]!.hole,
          ...evaluate([...s.seats[i]!.hole, ...s.board]),
        }))
      : [];
    const amounts = s.seats.map((p) => p?.total ?? 0);
    const paid = splitPots(
      amounts,
      survivors,
      new Map(reveals.map((r) => [r.seat, r.key])),
      s.dealer,
    );
    s.privateRanks =
      s.board.length >= 3
        ? Object.fromEntries(
            occupied(s).flatMap((i) => {
              const p = s.seats[i]!;
              if (!p.dealt) return [];
              const best =
                reveals.find((row) => row.seat === i) ??
                evaluate([...p.hole, ...s.board]);
              return [
                [p.id, { category: best.category, strength: best.key[0] }],
              ];
            }),
          )
        : {};
    const players = occupied(s)
      .filter((i) => s.seats[i]!.dealt)
      .map((i) => {
        const p = s.seats[i]!,
          hand = reveals.find((r) => r.seat === i);
        p.balance += paid.awards[i] + paid.refunds[i];
        return {
          seat: i,
          id: p.id,
          name: p.name,
          contributed: p.total - paid.refunds[i],
          won: paid.awards[i],
          refunded: paid.refunds[i],
          net: paid.awards[i] + paid.refunds[i] - p.total,
          folded: p.folded,
          vpip: p.vpip,
          pfr: p.pfr,
          category: hand?.category ?? null,
          strength: hand?.key[0] ?? null,
        };
      });
    s.history = [
      ...s.history.slice(-23),
      {
        ...paid,
        number: s.number,
        dealer: s.dealer,
        small: s.small,
        big: s.big,
        board: s.board,
        showdown,
        events: s.events.slice(),
        reveals,
        players,
      },
    ];
    s.phase = 'result';
    s.activeSeat = null;
    s.deadline = now() + interHandMs;
    return s;
  }
  function boardNext(s: State) {
    const streetIndex = street.options.indexOf(
      s.phase as z.infer<typeof street>,
    );
    s.phase = street.options[streetIndex + 1];
    s.burns.push(s.deck.shift()!);
    s.board.push(...s.deck.splice(0, s.phase === 'flop' ? 3 : 1));
    s.required = 0;
    s.increment = s.cfg.big;
    for (const p of s.seats)
      if (p) {
        p.stage = 0;
        p.acted = null;
        p.threshold = s.cfg.big;
      }
  }
  function advance(s: State, from: number) {
    if (live(s).length === 1) return settle(s);
    while (true) {
      const actors = canAct(s);
      const next = clockwise(s, from).find(
        (i) =>
          actors.includes(i) &&
          (toCall(s, i) > 0 ||
            (actors.length > 1 && s.seats[i]!.acted === null)),
      );
      if (next !== undefined) {
        s.activeSeat = next;
        s.deadline = now() + turnMs;
        return s;
      }
      if (s.phase === 'river') return settle(s);
      boardNext(s);
      from = s.dealer;
    }
  }
  function start(s: State, context: Context) {
    sync(s, context);
    const refilled = (context.seats ?? []).filter((member) => {
      const p = s.seats[member.seat - 1];
      return (
        s.cfg.refill && member.botDifficulty && p?.balance === 0 && !p.sitting
      );
    });
    if (nextEligible(s).length + refilled.length >= 2)
      for (const member of refilled) {
        s.seats[member.seat - 1]!.balance = s.cfg.points;
        s.injected += s.cfg.points;
      }
    const ready = nextEligible(s);
    if (ready.length < 2) {
      s.phase = 'waiting';
      s.activeSeat = null;
      s.deadline = null;
      s.board = [];
      s.deck = [];
      s.burns = [];
      s.seats.forEach((p) => {
        if (p)
          Object.assign(p, {
            dealt: false,
            folded: false,
            hole: [],
            stage: 0,
            total: 0,
          });
      });
      return s;
    }
    s.dealer =
      s.number === 0
        ? ready[random.index(ready.length)]
        : clockwise(s, s.dealer).find((i) => ready.includes(i))!;
    s.number++;
    const order = clockwise(s, s.dealer).filter((i) => ready.includes(i));
    s.small = ready.length === 2 ? s.dealer : order[0];
    s.big = ready.length === 2 ? order[0] : order[1];
    s.deck = shuffled(
      makeDeck().filter((c): c is Card => c.suit !== null),
      random.index,
    );
    s.board = [];
    s.burns = [];
    s.events = [];
    for (const member of refilled)
      log(s, member.seat - 1, 'Refill', s.cfg.points);
    s.phase = 'preflop';
    s.required = s.cfg.big;
    s.increment = s.cfg.big;
    s.seats.forEach((p, i) => {
      if (p)
        Object.assign(p, {
          dealt: ready.includes(i),
          folded: false,
          stage: 0,
          total: 0,
          acted: null,
          threshold: s.cfg.big,
          vpip: false,
          pfr: false,
          hole: [],
        });
    });
    for (let pass = 0; pass < 2; pass++)
      for (const i of order) s.seats[i]!.hole.push(s.deck.shift()!);
    for (const [i, amount, type] of [
      [s.small, s.cfg.small, 'Small blind'],
      [s.big, s.cfg.big, 'Big blind'],
    ] as const) {
      const actual = Math.min(amount, s.seats[i]!.balance);
      contribution(s.seats[i]!, actual);
      log(s, i, type, actual);
    }
    return advance(s, s.big);
  }
  return {
    config,
    state,
    action,
    publicState: publicView,
    privateState: privateView,
    result: () => null,
    initial(cfg: Config, context: Context): State {
      const s: State = {
        cfg,
        seats: Array.from(
          { length: context.capacity ?? context.players.length },
          () => null,
        ),
        phase: 'waiting',
        number: 0,
        dealer: 0,
        small: 0,
        big: 0,
        activeSeat: null,
        required: 0,
        increment: cfg.big,
        deck: [],
        burns: [],
        board: [],
        events: [],
        history: [],
        privateRanks: {},
        deadline: null,
        injected: 0,
      };
      return start(s, context);
    },
    apply(old: State, a: Action, context: Context): State | null {
      if (!context.players.includes(context.actor)) return null;
      const s = structuredClone(old);
      const expired = s.deadline !== null && now() >= s.deadline;
      if (a.type === 'tick') {
        if (s.phase === 'waiting') {
          const resumed = start(s, context);
          return resumed.phase === 'waiting' ? null : resumed;
        }
        if (!expired) return null;
        if (s.phase === 'result') return start(s, context);
        const i = s.activeSeat!,
          p = s.seats[i]!;
        if (toCall(s, i) > 0) {
          p.folded = true;
          log(s, i, 'Timed out · Fold');
        } else {
          p.acted = s.required;
          p.threshold = s.increment;
          log(s, i, 'Timed out · Check');
        }
        return advance(s, i);
      }
      if (expired) return null;
      if (!betting(s) && a.type !== 'reveal') sync(s, context);
      const i = s.seats.findIndex((p) => p?.id === context.actor);
      const p = s.seats[i];
      if (!p) return null;
      if (!betting(s)) {
        if (a.type === 'refill' && s.cfg.refill && !p.balance) {
          p.balance = s.cfg.points;
          s.injected += p.balance;
          log(s, i, 'Refill', p.balance);
          return s;
        }
        if (a.type === 'sit' && a.out !== p.sitting) {
          p.sitting = a.out;
          return s;
        }
        if (a.type === 'reveal' && privateView(s, p.id).reveal) {
          s.history.at(-1)!.reveals.push({
            seat: i,
            hole: p.hole,
            cards: [],
            category: 'Voluntary reveal',
            key: [],
          });
          return s;
        }
        return null;
      }
      const ops = legal(s, i);
      if (!ops) return null;
      if (a.type === 'fold') {
        p.folded = true;
        log(s, i, 'Fold');
        return advance(s, i);
      }
      let paid = 0;
      let raised = false;
      if (a.type === 'call' && ops.call) paid = ops.cost;
      else if (a.type === 'check' && ops.check) paid = 0;
      else if (a.type === 'all_in' && ops.allIn) paid = p.balance;
      else if (
        ((a.type === 'bet' && ops.bet) || (a.type === 'raise' && ops.raise)) &&
        'to' in a &&
        a.to >= ops.min &&
        a.to <= ops.max
      )
        paid = a.to - p.stage;
      else return null;
      if (paid) {
        const next = p.stage + paid;
        if (next > s.required) {
          const full = next >= ops.min;
          if (full)
            s.increment = s.required < s.cfg.big ? next : next - s.required;
          s.required = next;
          raised = true;
        }
        contribution(p, paid);
        if (s.phase === 'preflop') {
          p.vpip = true;
          if (raised) p.pfr = true;
        }
      }
      p.acted = s.required;
      p.threshold = s.increment;
      log(s, i, a.type, paid);
      return advance(s, i);
    },
  };
}
export const poker = createPoker();
export type PublicState = ReturnType<typeof publicView>;
export type PrivateState = ReturnType<typeof privateView>;
