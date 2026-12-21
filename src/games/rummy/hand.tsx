'use client';
import { useEffect, useState, type CSSProperties } from 'react';
import {
  ranks,
  suits,
  type Card,
  type Rank,
} from '@/engines/card-engine/cards';
import { classify, handSolver, validateGroups } from './rules';
import { bestDiscard } from './strategy';
import { faceLabel, RummyFace } from './cards';
import type { Action } from './definition';

const names = {
  pure: 'Pure Sequence',
  sequence: 'Impure Sequence',
  set: 'Set',
};
type Lanes = string[][];
function normalize(layout: Lanes, hand: Card[]): Lanes {
  const left = new Set(hand.map((c) => c.id));
  const [loose = [], ...groups] = layout.map((group) =>
    group.filter((id) => left.delete(id)),
  );
  return [[...loose, ...left], ...groups.filter((group) => group.length)];
}
export function RummyHand({
  hand,
  wild,
  canDiscard,
  protectedId,
  busy,
  storageKey,
  submit,
}: {
  hand: Card[];
  wild: Rank;
  canDiscard: boolean;
  protectedId: string | null;
  busy: boolean;
  storageKey: string;
  submit: (action: Action) => void;
}) {
  const [layout, setLayout] = useState<Lanes>([[]]);
  const [history, setHistory] = useState<Lanes[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const lanes = normalize(layout, hand);
  const cards = new Map(hand.map((c) => [c.id, c]));
  const picked = selected.filter((id) => cards.has(id));
  const discard =
    canDiscard && picked.length === 1 && picked[0] !== protectedId
      ? picked[0]
      : null;
  const groups = lanes
    .slice(1)
    .map((lane) => lane.filter((id) => id !== discard))
    .filter((lane) => lane.length);
  const remaining = hand.filter((c) => c.id !== discard);
  const progress = validateGroups(remaining, groups, wild);
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved: unknown = JSON.parse(
          localStorage.getItem(storageKey) ?? 'null',
        );
        if (
          Array.isArray(saved) &&
          saved.every(
            (lane) =>
              Array.isArray(lane) && lane.every((id) => typeof id === 'string'),
          )
        )
          setLayout(saved);
      } catch {}
      setLoaded(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [storageKey]);
  useEffect(() => {
    if (loaded) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(layout));
      } catch {}
    }
  }, [layout, loaded, storageKey]);
  function change(next: Lanes) {
    setHistory((prior) => [...prior.slice(-19), lanes]);
    setLayout(next);
  }
  function move(ids: string[], destination: number, before?: string) {
    const moving = ids.filter((id) => cards.has(id));
    if (!moving.length || (before && moving.includes(before))) return;
    const next = lanes.map((lane) => lane.filter((id) => !moving.includes(id)));
    if (!next[destination]) next[destination] = [];
    const insert = before ? next[destination].indexOf(before) : -1;
    next[destination].splice(
      insert < 0 ? next[destination].length : insert,
      0,
      ...moving,
    );
    change(next);
    setSelected([]);
  }
  function sort(by: 'rank' | 'suit') {
    const value = (c: Card) =>
      c.rank === 'joker' ? 13 : ranks.indexOf(c.rank);
    const ofSuit = (c: Card) => (c.suit ? suits.indexOf(c.suit) : 4);
    change(
      lanes.map((lane) =>
        [...lane].sort((a, b) => {
          const x = cards.get(a)!,
            y = cards.get(b)!;
          return by === 'rank'
            ? value(x) - value(y) || ofSuit(x) - ofSuit(y)
            : ofSuit(x) - ofSuit(y) || value(x) - value(y);
        }),
      ),
    );
  }
  function auto() {
    const choice = canDiscard ? bestDiscard(hand, wild, protectedId) : null;
    const arranged = choice?.groups ?? handSolver(hand, wild).solve().groups;
    change(normalize([[], ...arranged], hand));
    setSelected(choice ? [choice.card.id] : []);
  }
  function declare() {
    if (!discard) return;
    if (
      !progress.valid &&
      !window.confirm(
        'This arrangement is invalid. Declaring will cost 80 points and eliminate you from this round. Declare anyway?',
      )
    )
      return;
    submit({ type: 'declare', card: discard, groups });
  }
  return (
    <section aria-label="Your hand" className="rummy-hand">
      <div className="section-top">
        <h3>Your hand</h3>
        <span>{picked.length} selected</span>
      </div>
      <div className="actions rummy-tools">
        <button className="button outline compact" onClick={() => sort('suit')}>
          Sort by Suit
        </button>
        <button className="button outline compact" onClick={() => sort('rank')}>
          Sort by Rank
        </button>
        <button
          className="button outline compact"
          disabled={picked.length < 2}
          onClick={() => move(picked, lanes.length)}
        >
          Group Selected
        </button>
        <button
          className="button outline compact"
          disabled={!picked.length}
          onClick={() => move(picked, 0)}
        >
          Ungroup Selected
        </button>
        <button className="button outline compact" onClick={auto}>
          Auto Arrange
        </button>
        <button
          className="button outline compact"
          disabled={!history.length}
          onClick={() => {
            setLayout(history.at(-1) ?? [[]]);
            setHistory(history.slice(0, -1));
            setSelected([]);
          }}
        >
          Undo
        </button>
      </div>
      <div className="rummy-rack">
        {lanes.map((lane, index) => {
          const kind = index
            ? classify(
                lane.map((id) => cards.get(id)!),
                wild,
              )
            : null;
          return (
            <div
              key={index}
              className="rummy-lane"
              data-empty={lane.length === 0}
              style={{ '--rummy-card-count': lane.length } as CSSProperties}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                move([e.dataTransfer.getData('text/plain')], index);
              }}
            >
              <div className="panch-hand">
                {lane.map((id) => {
                  const card = cards.get(id)!;
                  return (
                    <button
                      key={id}
                      draggable
                      className="panch-card"
                      aria-label={
                        faceLabel(card, wild) +
                        (id === protectedId ? ', cannot discard this turn' : '')
                      }
                      aria-pressed={picked.includes(id)}
                      data-card-action={
                        canDiscard && !busy && id !== protectedId
                          ? 'play'
                          : undefined
                      }
                      onDragStart={(e) =>
                        e.dataTransfer.setData('text/plain', id)
                      }
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        move([e.dataTransfer.getData('text/plain')], index, id);
                      }}
                      onClick={() =>
                        setSelected((old) =>
                          old.includes(id)
                            ? old.filter((p) => p !== id)
                            : [...old, id],
                        )
                      }
                    >
                      <RummyFace card={card} wild={wild} />
                    </button>
                  );
                })}
              </div>
              <div className="rummy-group-meta">
                <h4>
                  {index
                    ? 'Group ' +
                      index +
                      ' · ' +
                      (kind ? names[kind] : 'Invalid Group')
                    : 'Ungrouped Cards'}
                </h4>
                {index > 0 && (
                  <div className="rummy-group-actions">
                    <button
                      className="rummy-group-action"
                      disabled={!picked.length}
                      onClick={() => move(picked, index)}
                    >
                      Move Here
                    </button>
                    <button
                      className="rummy-group-action"
                      onClick={() => move(lane, 0)}
                    >
                      Ungroup
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p role="status">
        Pure sequence {progress.pure ? '✓' : 'needed'} ·{' '}
        {Math.min(2, progress.sequences)}/2 sequences ·{' '}
        {progress.complete
          ? '13 cards in valid groups'
          : 'Group all 13 remaining cards'}
      </p>
      {canDiscard && (
        <div className="actions">
          <button
            className="button outline"
            disabled={busy || !discard}
            onClick={() =>
              discard && submit({ type: 'discard', card: discard })
            }
          >
            Discard Selected
          </button>
          <button
            className="button primary"
            disabled={busy || !discard}
            onClick={declare}
          >
            Declare with Selected Discard
          </button>
        </div>
      )}
    </section>
  );
}
