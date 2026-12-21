'use client';
import { useState } from 'react';
import { boot, disclaimer, inPool, limit, modes } from './modes';
import './table.css';

export function TeenPattiRules() {
  return (
    <div className="teen-rules">
      <p>{disclaimer}</p>
      <p>
        Each round starts with fresh playpoints and a 1% boot contribution. Play
        contributes between the current minimum and twice that amount. The
        latest full contribution sets the minimum. If you cannot afford it, you
        may go all-in. Pack to sit out the rest of the round.
      </p>
      <p>
        Everyone begins Blind. You can view your cards to become Seen. Both
        states contribute the same amounts. Seen players can ask the preceding
        eligible Seen player for a private sideshow. Acceptance costs the
        current minimum. The weaker hand packs.
      </p>
      <p>
        After everyone has acted, a player can pay the minimum for Group Show.
        Reaching the pot cap also triggers Show. All-in players can only win the
        layers they funded. Unmatched contributions are refunded. Your match
        score is the sum of each round’s net change.
      </p>
      <p>
        Strongest first: Trail, Pure Sequence, Sequence, Colour, Pair, High
        Card. A-K-Q beats A-2-3, which beats K-Q-J. Equal hands favour fewer
        jokers, then original suits in Spades, Hearts, Diamonds, Clubs order.
        Muflis reverses category and rank strength.
      </p>
      <div className="teen-modes">
        {modes.map((mode) => (
          <details key={mode.name}>
            <summary>{mode.name}</summary>
            <p>{mode.rules}</p>
            <p>{mode.example}</p>
          </details>
        ))}
      </div>
    </div>
  );
}

export function TeenPattiOptions({ capacity }: { capacity: number }) {
  const [points, setPoints] = useState('10000');
  const [rounds, setRounds] = useState('10');
  const [mode, setMode] = useState(0);
  const [strategy, setStrategy] = useState(0);
  const allModes = (1 << modes.length) - 1;
  const [pool, setPool] = useState(allModes);
  const [preview, setPreview] = useState(0);
  const selected = strategy === 1 ? preview : mode;
  const variation = modes[selected];
  const selectedBit = 1 << selected;
  const included = inPool(pool, selected);
  const poolModes = modes.filter((_, index) => inPool(pool, index));
  const strategies = ['Fixed mode', 'Random mode', 'Host-selected mode'];
  return (
    <>
      <label>
        Rounds{' '}
        <input
          name="rounds"
          type="number"
          required
          min={5}
          max={20}
          value={rounds}
          onChange={(e) => setRounds(e.target.value)}
        />
      </label>
      <label>
        Starting playpoints{' '}
        <input
          name="points"
          type="number"
          required
          min={5000}
          max={20000}
          value={points}
          onChange={(e) => setPoints(e.target.value)}
        />
      </label>
      <label>
        Adjust starting playpoints{' '}
        <input
          type="range"
          min={5000}
          max={20000}
          value={Number(points)}
          onChange={(e) => setPoints(e.target.value)}
        />
      </label>
      <label>
        Mode strategy{' '}
        <select
          name="strategy"
          value={strategy}
          onChange={(e) => setStrategy(Number(e.target.value))}
        >
          {strategies.map((name, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="pool" value={pool} />
      <label>
        {strategy === 1
          ? 'Choose a variation for the pool'
          : strategy === 2
            ? 'First-round variation'
            : 'Variation'}
        <select
          value={selected}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (strategy === 1) setPreview(next);
            else setMode(next);
          }}
        >
          {(
            ['Standard', 'Joker variations', 'Special variations'] as const
          ).map((category) => (
            <optgroup key={category} label={category}>
              {modes.map(
                (entry, index) =>
                  entry.category === category && (
                    <option key={entry.name} value={index}>
                      {entry.name}
                      {strategy === 1 && inPool(pool, index)
                        ? ' (included)'
                        : ''}
                    </option>
                  ),
              )}
            </optgroup>
          ))}
        </select>
      </label>
      <p className="teen-mode-preview">
        <strong>{variation.name}</strong> · {variation.difficulty} ·{' '}
        {variation.cards} {variation.cards === 1 ? 'card' : 'cards'} per player
        <br />
        {variation.rules}
      </p>
      <details className="teen-mode-example">
        <summary>Card example</summary>
        <p>{variation.example}</p>
        <p>
          {selected === 8
            ? 'Weakest hand wins.'
            : selected === 10
              ? 'Highest card wins.'
              : 'Strongest eligible hand wins at Show.'}
        </p>
      </details>
      {strategy === 1 && (
        <div className="teen-pool">
          <div className="actions">
            <button
              type="button"
              className="button outline compact"
              disabled={included && poolModes.length === 1}
              onClick={() => setPool(pool ^ selectedBit)}
            >
              {included ? 'Remove from pool' : 'Add to pool'}
            </button>
            <button
              type="button"
              className="button outline compact"
              disabled={pool === selectedBit}
              onClick={() => setPool(selectedBit)}
            >
              Use only {variation.name}
            </button>
            <button
              type="button"
              className="button outline compact"
              disabled={pool === allModes}
              onClick={() => setPool(allModes)}
            >
              Include all
            </button>
          </div>
          <details>
            <summary>
              {poolModes.length}{' '}
              {poolModes.length === 1 ? 'variation' : 'variations'} in the pool
            </summary>
            <p>{poolModes.map((entry) => entry.name).join(', ')}</p>
          </details>
        </div>
      )}
      <p>
        <strong>
          {capacity} seats · {rounds || '—'} rounds ·{' '}
          {Number(points).toLocaleString()} starting playpoints
        </strong>
        <br />
        Boot {boot(Number(points))} per seat · Automatic Show at{' '}
        {limit(Number(points), capacity).toLocaleString()}
      </p>
      <p>{disclaimer}</p>
    </>
  );
}
