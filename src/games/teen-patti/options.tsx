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
  const [pool, setPool] = useState(4095);
  const [search, setSearch] = useState('');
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
        Search variations{' '}
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {['Standard', 'Joker variations', 'Special variations'].map(
        (category) => {
          const options = modes.flatMap((entry, i) =>
            entry.category === category &&
            (entry.name + ' ' + entry.rules)
              .toLowerCase()
              .includes(search.toLowerCase().trim())
              ? [{ entry, i }]
              : [],
          );
          return (
            options.length > 0 && (
              <fieldset key={category}>
                <legend>{category}</legend>
                <div className="teen-modes">
                  {options.map(({ entry, i }) => (
                    <div className="teen-mode" key={entry.name}>
                      <label>
                        <input
                          type={strategy === 1 ? 'checkbox' : 'radio'}
                          name="variation-picker"
                          checked={
                            strategy === 1 ? inPool(pool, i) : mode === i
                          }
                          onChange={() => {
                            if (strategy !== 1) setMode(i);
                            else
                              setPool(
                                (previous) => previous ^ (1 << i) || previous,
                              );
                          }}
                        />{' '}
                        {entry.name}
                      </label>
                      <p>
                        {entry.difficulty} · {entry.cards}{' '}
                        {entry.cards === 1 ? 'card' : 'cards'} · 3–10 players
                      </p>
                      <p>{entry.rules}</p>
                      <details>
                        <summary>Rules and example</summary>
                        <p>{entry.example}</p>
                        <p>
                          {i === 8
                            ? 'Weakest hand wins.'
                            : i === 10
                              ? 'Highest card wins.'
                              : 'Strongest eligible hand wins at Show.'}
                        </p>
                      </details>
                    </div>
                  ))}
                </div>
              </fieldset>
            )
          );
        },
      )}
      <p>
        <strong>
          {capacity} seats · {rounds || '—'} rounds ·{' '}
          {Number(points).toLocaleString()} starting playpoints
        </strong>
        <br />
        Boot {boot(Number(points))} per seat · Automatic Show at{' '}
        {limit(Number(points), capacity).toLocaleString()}
        <br />
        {strategies[strategy]} ·{' '}
        {strategy === 1
          ? modes
              .filter((_, i) => inPool(pool, i))
              .map((entry) => entry.name)
              .join(', ')
          : modes[mode].name}
      </p>
      <p>{disclaimer}</p>
    </>
  );
}
