import { botSettings, type Difficulty } from '@/core/bots/config';
import { randomIndex, shuffled } from '@/core/bots/random';
import { doTeenPanch, type Action, type State } from './definition';
import {
  cards,
  deck,
  effectiveSuit,
  legalCards,
  ranks,
  suits,
  winner,
  type Play,
  type Suit,
} from './rules';

export function observe(state: State, id: string) {
  return structuredClone({
    ...doTeenPanch.publicState(state),
    mine: doTeenPanch.privateState(state, id),
    played: state.completed.map((trick) => trick.plays),
    known: state.knowledge?.[id] ?? {},
  });
}
export type Observation = ReturnType<typeof observe>;
type Index = (length: number) => number;
type Search = {
  index?: Index;
  samples?: number;
  timeMs?: number;
  now?: () => number;
  report?: (fallback: boolean) => void;
};
const weights = {
  trump: 5,
  top: 2,
  win: 9,
  urgency: 5,
  lead: 0.35,
  shortage: 1.1,
  searchPrior: 0.12,
};
function power(card: string, trump: Suit) {
  if (card === 'HEARTS_7') return 15;
  if (card === 'SPADES_7') return 14;
  return (
    ranks.findIndex((rank) => rank === cards.get(card)?.rank) +
    (effectiveSuit(card, trump) === trump ? weights.trump : 0)
  );
}
function trumpValue(hand: string[], trump: Suit) {
  const density = hand.filter(
    (card) => effectiveSuit(card, trump) === trump,
  ).length;
  return hand.reduce(
    (n, card) =>
      n + power(card, trump) + (card.endsWith('_A') ? weights.top : 0),
    density * density * 0.25,
  );
}
function best<T>(items: readonly T[], score: (item: T) => number): T {
  return items.reduce((chosen, item) =>
    score(item) > score(chosen) ? item : chosen,
  );
}
export function shortages(played: Play[][], trump: Suit) {
  const result = new Map<string, Set<Suit>>();
  for (const trick of played) {
    const lead = effectiveSuit(trick[0]?.card, trump);
    if (!lead) continue;
    for (const p of trick.slice(1)) {
      if (effectiveSuit(p.card, trump) === lead) continue;
      const missing = result.get(p.player) ?? new Set<Suit>();
      missing.add(lead);
      result.set(p.player, missing);
    }
  }
  return result;
}
function candidates(o: Observation): Action[] {
  if (o.phase === 'vote' && !o.votes.includes(o.mine.id))
    return [{ type: 'continue_round' }];
  if (o.active !== o.mine.id) return [];
  switch (o.phase) {
    case 'trump':
      return suits.map((suit) => ({ type: 'select_trump', suit }));
    case 'fetch':
      return o.mine.tokens.map((token) => ({ type: 'fetch_card', token }));
    case 'return':
      return o.mine.returns.map((card) => ({ type: 'return_card', card }));
    case 'play':
      return o.mine.legal.map((card) => ({ type: 'play_card', card }));
    default:
      return [];
  }
}
function heuristic(o: Observation): (action: Action) => number {
  const trump = o.trump;
  const me = o.players.find((p) => p.id === o.mine.id)!;
  const missing = trump ? shortages([...o.played, o.trick], trump) : null;
  return (action) => {
    if (action.type === 'select_trump')
      return trumpValue(o.mine.hand, action.suit);
    if (!trump) return 0;
    if (action.type === 'return_card') return -power(action.card, trump);
    if (action.type !== 'play_card') return 0;
    const card = action.card;
    const strength = power(card, trump);
    if (!o.trick.length) {
      const suit = effectiveSuit(card, trump)!;
      const threatened = o.players.filter(
        (p) => p.id !== me.id && missing?.get(p.id)?.has(suit),
      ).length;
      const seen = o.played
        .flat()
        .filter((p) => effectiveSuit(p.card, trump) === suit).length;
      return (
        strength * weights.lead + seen * 0.65 - threatened * weights.shortage
      );
    }
    const wins = winner([...o.trick, { player: me.id, card }], trump) === me.id;
    const pressure =
      Math.max(0, me.target - me.won) / Math.max(1, 10 - o.count);
    const behind = Math.max(...o.players.map((p) => p.total)) - me.total;
    return (
      (wins
        ? weights.win + weights.urgency * pressure + Math.min(3, behind) * 0.5
        : 0) - strength
    );
  };
}
export function sampleHands(o: Observation, trump: Suit, index: Index) {
  const opponents = o.players.filter((p) => p.id !== o.mine.id);
  const [left, right] = opponents;
  const missing = o.trump
    ? shortages([...o.played, o.trick], trump)
    : new Map<string, Set<Suit>>();
  const excluded = new Set([
    ...o.mine.hand,
    ...o.played.flat().map((p) => p.card),
    ...o.trick.map((p) => p.card),
    ...(o.mine.fetched ? [o.mine.fetched] : []),
  ]);
  const hands: Record<string, string[]> = {
    [o.mine.id]: [...o.mine.hand],
    [left.id]: [],
    [right.id]: [],
  };
  const flex: string[] = [];
  for (const { id } of deck) {
    if (excluded.has(id)) continue;
    const suit = effectiveSuit(id, trump)!;
    const known = o.known[id];
    const fits = opponents.filter(
      (p) => (!known || p.id === known) && !missing.get(p.id)?.has(suit),
    );
    if (!fits.length) return null;
    if (fits.length === 1) hands[fits[0].id].push(id);
    else flex.push(id);
  }
  const need = left.remaining - hands[left.id].length;
  if (
    need < 0 ||
    need > flex.length ||
    hands[right.id].length + flex.length - need !== right.remaining
  )
    return null;
  const randomized = shuffled(flex, index);
  hands[left.id].push(...randomized.slice(0, need));
  hands[right.id].push(...randomized.slice(need));
  return hands;
}
function rollout(
  o: Observation,
  action: Action,
  trump: Suit,
  sampled: Record<string, string[]>,
) {
  const hands = Object.fromEntries(
    Object.entries(sampled).map(([id, hand]) => [id, [...hand]]),
  );
  const order = [...o.players]
    .sort((a, b) => b.target - a.target)
    .map((p) => p.id);
  const won = Object.fromEntries(o.players.map((p) => [p.id, p.won]));
  const trick = [...o.trick];
  const me = o.mine.id;
  let active =
    action.type === 'return_card' || action.type === 'select_trump'
      ? order[0]
      : me;
  if (action.type === 'return_card' && o.mine.fetched && o.exchange) {
    if (action.card !== o.mine.fetched)
      hands[me] = hands[me]
        .filter((c) => c !== action.card)
        .concat(o.mine.fetched);
    hands[o.exchange.from].push(action.card);
  }
  for (let turn = 0; turn < 30 && hands[active].length; turn++) {
    const actor = active;
    const legal = legalCards(hands[actor], trick[0]?.card, trump);
    const card =
      turn === 0 && action.type === 'play_card'
        ? action.card
        : best(legal, (id) => {
            const chance =
              !trick.length ||
              winner([...trick, { player: actor, card: id }], trump) === actor;
            return chance
              ? trick.length
                ? 18 - power(id, trump)
                : power(id, trump) * 0.4
              : -power(id, trump);
          });
    hands[actor] = hands[actor].filter((id) => id !== card);
    trick.push({ player: actor, card });
    if (trick.length === 3) {
      active = winner(trick, trump);
      won[active]++;
      trick.length = 0;
    } else active = order[(order.indexOf(actor) + 1) % 3];
  }
  const score = (p: Observation['players'][number]) =>
    p.total + won[p.id] - p.target;
  const own = score(o.players.find((p) => p.id === me)!);
  return (
    own - 0.48 * Math.max(...o.players.filter((p) => p.id !== me).map(score))
  );
}
function* decisionSteps(
  o: Observation,
  difficulty: Difficulty,
  options: Search = {},
): Generator<void, Action | null, void> {
  const actions = candidates(o);
  if (!actions.length) return null;
  const index = options.index ?? randomIndex;
  if (actions.length === 1) return actions[0];
  if (difficulty === 'easy' || o.phase === 'fetch')
    return actions[index(actions.length)];
  const prior = heuristic(o);
  const fallback = best(actions, prior);
  if (difficulty === 'medium') return fallback;
  const now = options.now ?? (() => performance.now());
  const until = now() + (options.timeMs ?? botSettings.searchMs);
  const scores = actions.map(() => 0);
  let complete = 0;
  for (
    let iteration = 0;
    iteration < (options.samples ?? botSettings.searchSamples) && now() < until;
    iteration++
  ) {
    const sample = sampleHands(o, o.trump ?? suits[0], index);
    if (!sample) break;
    const batch: number[] = [];
    for (let i = 0; i < actions.length; i++) {
      const candidate = actions[i];
      if (now() >= until) {
        options.report?.(!complete);
        return complete ? pick() : fallback;
      }
      const trump =
        candidate.type === 'select_trump' ? candidate.suit : o.trump!;
      batch.push(rollout(o, candidate, trump, sample));
    }
    for (let i = 0; i < scores.length; i++) scores[i] += batch[i];
    complete++;
    yield;
  }
  function pick() {
    return best(
      actions,
      (c) =>
        scores[actions.indexOf(c)] / complete + prior(c) * weights.searchPrior,
    );
  }
  options.report?.(!complete);
  return complete ? pick() : fallback;
}

export function decide(
  o: Observation,
  difficulty: Difficulty,
  options: Search = {},
): Action | null {
  const steps = decisionSteps(o, difficulty, options);
  while (true) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

let runningSearches = 0;
export async function decideOnline(
  o: Observation,
  difficulty: Difficulty,
): Promise<Action | null> {
  if (
    difficulty !== 'hard' ||
    runningSearches >= botSettings.concurrentSearches
  )
    return decide(o, difficulty === 'hard' ? 'medium' : difficulty);
  runningSearches++;
  try {
    const steps = decisionSteps(o, difficulty, {
      report: (fallback) => {
        if (fallback) console.warn('Bot search used its bounded fallback');
      },
    });
    while (true) {
      const step = steps.next();
      if (step.done) return step.value;
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  } finally {
    runningSearches--;
  }
}
