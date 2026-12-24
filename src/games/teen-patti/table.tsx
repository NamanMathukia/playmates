'use client';
import { TableHeader } from '../table-header';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/controls';
import type { ViewProps } from '../session-views';
import { suitSymbols } from '../trick-card';
import type { Action, PrivateState, PublicState } from './definition';
import { modes, type Card } from './modes';
import { wildCards } from './rules';
import { TeenPattiRules } from './options';
import '../do-teen-panch/table.css';
import './table.css';

function Cards({
  hand,
  hidden = 0,
  marked = [],
  unused = [],
}: {
  hand: Card[];
  hidden?: number;
  marked?: string[];
  unused?: string[];
}) {
  return (
    <div className="panch-hand teen-cards">
      {hand.map((c) => (
        <div
          role="img"
          className="panch-card"
          key={c.id}
          data-joker={marked.includes(c.id)}
          data-unused={unused.includes(c.id)}
          aria-label={
            c.rank + ' of ' + c.suit + (marked.includes(c.id) ? ', wild' : '')
          }
        >
          <span
            className={
              ['hearts', 'diamonds'].includes(c.suit) ? 'panch-red' : ''
            }
          >
            {c.rank}
            <span>{suitSymbols[c.suit]}</span>
            {marked.includes(c.id) && <small>Wild</small>}
          </span>
        </div>
      ))}
      {Array.from({ length: hidden }, (_, i) => (
        <div
          role="img"
          aria-label="Face-down card"
          key={i}
          className="panch-card panch-back"
        >
          ✦
        </div>
      ))}
    </div>
  );
}
function Clock({ deadline }: { deadline: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="teen-clock">
      {now === null
        ? '—'
        : Math.max(0, Math.ceil((deadline - now) / 1000)) + 's'}
    </span>
  );
}

export function TeenPattiTable({
  publicState,
  privateState,
  players,
  viewer,
  submit,
  busy,
  host,
  onLobby,
}: ViewProps) {
  const s = publicState as PublicState;
  const mine = privateState as PrivateState | null;
  const [amount, setAmount] = useState<{
    round: number;
    minimum: number;
    value: string;
  } | null>(null);
  const mode = modes[s.mode];
  const seat = s.controllers.indexOf(viewer);
  const order = s.controllers.map(
    (_, i) => (i + seat + 1 + s.controllers.length) % s.controllers.length,
  );
  const last = s.results.at(-1);
  const finished = s.phase === 'complete';
  const roundOver = s.phase === 'round_result' || s.phase === 'choose_mode';
  const name = (i: number) =>
    players.find((p) => p.id === s.controllers[i])?.name ?? 'Seat ' + (i + 1);
  const act = (a: Action) => submit(a);
  const min = mine?.fee ?? 0;
  const max = mine?.maximum ?? 0;
  const value =
    amount?.round === s.round && amount.minimum === min
      ? amount.value
      : String(min);
  const update = (value: string) =>
    setAmount({ round: s.round, minimum: min, value });
  const rank = s.stats
    .map((stats, i) => ({ ...stats, i }))
    .sort((a, b) => b.score - a.score || b.wins - a.wins);
  const winners = rank.filter(
    (row) => row.score === rank[0].score && row.wins === rank[0].wins,
  );
  const hand = mine?.hand ?? [];
  const marked = wildCards(s.mode, hand, s.indicators).flatMap((isWild, i) =>
    isWild ? [hand[i].id] : [],
  );
  return (
    <div className="panch teen-table">
      <TableHeader
        title="Teen Patti"
        context={
          <>
            {mode.name} · Round {s.round} of {s.cfg.rounds}
          </>
        }
        rules={
          <>
            <TeenPattiRules />
          </>
        }
        tools={<>{s.deadline !== null && <Clock deadline={s.deadline} />}</>}
      />
      <div className="panch-seats teen-seats" aria-label="Players">
        {order.map((i) => {
          const p = s.seats[i];
          const player = players.find((row) => row.id === s.controllers[i]);
          return (
            <div key={i} data-active={s.active === s.controllers[i]}>
              <Avatar name={name(i)} style={player?.avatarStyle} />
              <strong>
                {name(i)}
                {i === seat && ' (you)'}
              </strong>
              <small>
                {player?.botDifficulty
                  ? 'Bot · ' + player.botDifficulty
                  : player?.online
                    ? 'Online'
                    : 'Offline'}
                {i === s.dealer && ' · Dealer'}
              </small>
              {p && (
                <>
                  <small>
                    {p.balance.toLocaleString()} available ·{' '}
                    {p.contribution.toLocaleString()} contributed
                  </small>
                  <small>
                    {p.packed
                      ? 'Packed'
                      : p.balance === 0
                        ? 'All-in'
                        : p.seen
                          ? 'Seen'
                          : 'Blind'}
                  </small>
                </>
              )}
              {!!mine?.cobra[i]?.length && <Cards hand={mine.cobra[i]} />}
            </div>
          );
        })}
      </div>
      <section className="panch-felt" aria-label="Round pot">
        <strong>{s.pot.toLocaleString()} playpoints in the pot</strong>
        <progress
          aria-label="Automatic Show pot limit"
          max={s.limit}
          value={s.pot}
        />
        <p>
          Show limit {s.limit.toLocaleString()} · Minimum contribution{' '}
          {s.minimum.toLocaleString()}
        </p>
        <p>{mode.rules}</p>
        {(s.indicators.length > 0 || s.mystery) && (
          <div>
            <strong>
              {s.mode === 11 ? 'Bust indicator' : 'Joker indicators'}
            </strong>
            <Cards hand={s.indicators} hidden={Number(s.mystery)} />
          </div>
        )}
        <p role="status">
          {s.phase === 'announcement'
            ? 'The next deal is about to begin.'
            : s.phase === 'choose_mode'
              ? 'Waiting for the host to choose a variation.'
              : s.phase === 'sideshow'
                ? 'Waiting for a private sideshow response.'
                : s.phase === 'play'
                  ? name(s.controllers.indexOf(s.active ?? '')) + ' to play'
                  : last?.reason}
        </p>
      </section>
      {(s.phase === 'play' || s.phase === 'sideshow') && (
        <section aria-label="Your cards and actions">
          <h3>Your cards</h3>
          <p>Match score {s.stats[seat]?.score.toLocaleString()}</p>
          <Cards
            hand={hand}
            hidden={hand.length || s.seats[seat]?.packed ? 0 : mode.cards}
            marked={marked}
            unused={
              s.mode === 9
                ? hand
                    .filter(
                      (c) => !mine?.best?.cards.some((x) => x.id === c.id),
                    )
                    .map((c) => c.id)
                : []
            }
          />
          {mine?.best && <p>{mine.best.label}</p>}
          <div className="actions">
            {mine?.view && (
              <button
                className="button outline"
                disabled={busy}
                onClick={() => act({ type: 'view' })}
              >
                View Cards
              </button>
            )}
            {mine?.turn && (
              <>
                {!mine.allIn && (
                  <>
                    <label>
                      Point contribution{' '}
                      <input
                        type="number"
                        min={min}
                        max={max}
                        step={1}
                        value={value}
                        onChange={(e) => update(e.target.value)}
                      />
                    </label>
                    <button
                      className="button outline"
                      onClick={() => update(String(min))}
                    >
                      Minimum
                    </button>
                    <button
                      className="button outline"
                      onClick={() => update(String(max))}
                    >
                      Maximum
                    </button>
                    <button
                      className="button primary"
                      disabled={
                        busy ||
                        !Number.isInteger(Number(value)) ||
                        Number(value) < min ||
                        Number(value) > max
                      }
                      onClick={() =>
                        act({ type: 'play', points: Number(value) })
                      }
                    >
                      Play
                    </button>
                  </>
                )}
                {mine.allIn && (
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={() => act({ type: 'all_in' })}
                  >
                    All-in ({mine.fee})
                  </button>
                )}
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => act({ type: 'pack' })}
                >
                  Pack
                </button>
                {s.mode === 7 && (
                  <small>
                    Packing can reveal your hand as joker indicators.
                  </small>
                )}
                {mine.request && (
                  <button
                    className="button outline"
                    disabled={busy}
                    onClick={() => act({ type: 'request_sideshow' })}
                  >
                    Request Sideshow
                  </button>
                )}
                {mine.show && (
                  <button
                    className="button outline"
                    disabled={busy}
                    onClick={() => act({ type: 'show' })}
                  >
                    Group Show ({mine.fee})
                  </button>
                )}
              </>
            )}
            {mine?.respond && (
              <>
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => act({ type: 'respond', accept: true })}
                >
                  Accept Sideshow
                </button>
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => act({ type: 'respond', accept: false })}
                >
                  Decline Sideshow
                </button>
              </>
            )}
          </div>
        </section>
      )}
      {mine?.comparison && (
        <details open>
          <summary>
            Private sideshow · {name(mine.comparison.winner)} wins
          </summary>
          {mine.comparison.hands.map((hand, i) => (
            <div key={i}>
              <strong>{name(mine.comparison!.seats[i])}</strong>
              <Cards hand={hand} />
            </div>
          ))}
        </details>
      )}
      {roundOver && last && (
        <section aria-label="Round result">
          <h3>Round {last.number} results</h3>
          <p>
            {last.reason} · {modes[last.mode].name}
          </p>
          {last.pots.map((pot, i) => (
            <p key={i}>
              {i === 0 ? 'Main pot' : 'Side pot ' + i} ·{' '}
              {pot.amount.toLocaleString()} · {pot.winners.map(name).join(', ')}
            </p>
          ))}
          {last.reveals.map((row) => (
            <div key={row.seat}>
              <strong>
                {name(row.seat)} · {row.evaluation.label}
              </strong>
              <Cards hand={row.hand} />
              <p>
                Best hand:{' '}
                {row.evaluation.faces
                  .map((c) => c.rank + suitSymbols[c.suit])
                  .join(' ')}
              </p>
            </div>
          ))}
          <div className="teen-score-list">
            {s.stats.map((total, i) => (
              <div key={i}>
                <strong>{name(i)}</strong>
                <p>
                  Start {s.cfg.points} · Contributed {last.contributions[i]} ·
                  Won {last.winnings[i]} · Refunded {last.refunds[i]} · Final{' '}
                  {s.cfg.points + last.net[i]} · Net {last.net[i]} · Match{' '}
                  {total.score} · Round wins {total.wins}
                </p>
              </div>
            ))}
          </div>
          {s.phase === 'choose_mode' && host && (
            <label>
              Next variation{' '}
              <select
                defaultValue=""
                disabled={busy}
                onChange={(e) =>
                  act({ type: 'choose_mode', mode: Number(e.target.value) })
                }
              >
                <option value="" disabled>
                  Choose a variation
                </option>
                {modes.map((entry, i) => (
                  <option value={i} key={entry.name}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>
      )}
      {finished && (
        <section aria-label="Final leaderboard">
          <h3>
            {winners.length > 1 ? 'Joint winners' : 'Match winner'} ·{' '}
            {winners.map((row) => name(row.i)).join(', ')}
          </h3>
          <p>
            {s.round} rounds ·{' '}
            {Math.ceil(((s.ended ?? s.started) - s.started) / 60000)} minutes
          </p>
          <ol>
            {rank.map((row) => (
              <li key={row.i}>
                <details>
                  <summary>
                    {name(row.i)} · {row.score} match score · {row.wins}/
                    {row.played} rounds won
                  </summary>
                  <p>
                    Contributed {row.contributed} · Won {row.won} · Refunded{' '}
                    {row.refunded} · Best round {row.best}
                  </p>
                  <p>
                    Packs {row.packs} · Blind turns {row.blind} · Seen turns{' '}
                    {row.seen} · All-ins {row.allIns} · Sideshow requests{' '}
                    {row.requests} · Sideshow wins {row.comparisons} · Shows{' '}
                    {row.shows}
                  </p>
                  {row.bestHand && <p>Best revealed hand: {row.bestHand}</p>}
                  {modes.map((entry, i) => {
                    const rounds = s.results.filter((r) => r.mode === i);
                    return (
                      rounds.length > 0 && (
                        <p key={entry.name}>
                          {entry.name} · {rounds.length} rounds ·{' '}
                          {rounds.reduce((sum, r) => sum + r.net[row.i], 0)} net
                        </p>
                      )
                    );
                  })}
                </details>
              </li>
            ))}
          </ol>
          <details>
            <summary>Round history</summary>
            {s.results.map((r) => (
              <p key={r.number}>
                Round {r.number} · {modes[r.mode].name} ·{' '}
                {r.pots[0]?.winners.map(name).join(', ')} ·{' '}
                {r.net.map((net, i) => name(i) + ' ' + net).join(' · ')}
              </p>
            ))}
          </details>
          {host && (
            <div className="actions">
              <button
                className="button primary"
                disabled={busy}
                onClick={() => act({ type: 'restart' })}
              >
                Play Again
              </button>
              <button
                className="button outline"
                disabled={busy}
                onClick={onLobby}
              >
                Return to Lobby
              </button>
            </div>
          )}
        </section>
      )}
      <details>
        <summary>Table activity</summary>
        <ul>
          {s.messages.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
