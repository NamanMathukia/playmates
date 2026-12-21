'use client';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/controls';
import type { ViewProps } from '../session-views';
import type {
  PublicState,
  PrivateState,
  RummyCard,
  WildRank,
} from './definition';
import { faceLabel, RummyFace } from './cards';
import { RummyHand } from './hand';
import { RummyRules } from './help';
import '../do-teen-panch/table.css';
import './table.css';

function Countdown({ deadline }: { deadline: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const initial = setTimeout(update, 0);
    const interval = setInterval(update, 250);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [deadline]);
  return (
    <span className="rummy-clock">
      {now === null
        ? '—'
        : Math.max(0, Math.ceil((deadline - now) / 1000)) + 's'}
    </span>
  );
}
function CardRow({ cards, wild }: { cards: RummyCard[]; wild: WildRank }) {
  return (
    <div className="panch-hand">
      {cards.map((card) => (
        <div
          key={card.id}
          className="panch-card"
          aria-label={faceLabel(card, wild)}
        >
          <RummyFace card={card} wild={wild} />
        </div>
      ))}
    </div>
  );
}
const groupNames = {
  pure: 'Pure Sequence',
  sequence: 'Impure Sequence',
  set: 'Set',
};
const statusNames = {
  active: 'Played',
  first: 'First drop',
  middle: 'Middle drop',
  invalid: 'Invalid declaration',
};
export function RummyTable({
  publicState,
  privateState,
  viewer,
  sessionId,
  players,
  busy,
  submit,
  onLeave,
}: ViewProps) {
  const s = publicState as PublicState;
  const mine = privateState as PrivateState | null;
  const mySeat = players.find((p) => p.id === viewer)?.seat ?? 0;
  const active = s.active === viewer;
  const playing = s.phase === 'draw' || s.phase === 'discard';
  const name = (i: number) =>
    players.find((p) => p.seat === i + 1)?.name ?? 'Seat ' + (i + 1);
  const result = s.result;
  return (
    <div className="panch rummy-table">
      <header>
        <div>
          <h2>
            Rummy · Round {s.round}
            {s.roundLimit ? ' / ' + s.roundLimit : ''}
          </h2>
          <p>13-card Indian Points Rummy · Dealer: {name(s.dealer)}</p>
        </div>
        <details>
          <summary>Rules</summary>
          <RummyRules />
        </details>
      </header>
      <div className="panch-seats rummy-seats" aria-label="Players">
        {s.counts.map((count, seat) => {
          const p = players.find((p) => p.seat === seat + 1);
          return (
            <div key={seat} data-active={playing && s.activeSeat === seat}>
              <Avatar name={name(seat)} style={p?.avatarStyle} />
              <strong>
                {name(seat)}
                {p?.id === viewer ? ' (you)' : ''}
              </strong>
              {p?.botDifficulty ? (
                <small>Bot · {p.botDifficulty}</small>
              ) : p?.takeover ? (
                <small>Bot cover</small>
              ) : p?.online === false ? (
                <small>Offline</small>
              ) : null}
              <small>
                {playing
                  ? s.statuses[seat] === 'active'
                    ? count + ' cards'
                    : statusNames[s.statuses[seat]]
                  : ''}
              </small>
              <small>{s.totals[seat]} points</small>
            </div>
          );
        })}
      </div>
      {playing && (
        <section className="panch-felt" aria-label="Draw piles">
          <div className="rummy-turn">
            <p role="status">
              {active ? 'Your turn' : name(s.activeSeat) + '’s turn'} ·{' '}
              {s.phase === 'draw' ? 'Draw' : 'Discard or declare'}
            </p>
            {s.deadline !== null && <Countdown deadline={s.deadline} />}
          </div>
          <div className="rummy-piles">
            <button
              className="button outline"
              disabled={busy || !active || s.phase !== 'draw'}
              onClick={() => submit({ type: 'draw', source: 'closed' })}
            >
              <span className="panch-card panch-back" aria-hidden="true">
                ✦
              </span>
              Draw Closed <small>{s.closed} left</small>
            </button>
            <button
              className="button outline"
              disabled={busy || !active || s.phase !== 'draw' || !s.canDrawOpen}
              onClick={() => submit({ type: 'draw', source: 'open' })}
            >
              {s.discard && (
                <span
                  className="panch-card"
                  aria-label={faceLabel(s.discard, s.wild)}
                >
                  <RummyFace card={s.discard} wild={s.wild} />
                </span>
              )}
              Draw Open
            </button>
            <div className="rummy-wild">
              <span className="panch-card">{s.wild}</span>
              <strong>Wild Joker</strong>
            </div>
          </div>
        </section>
      )}
      {mine && playing && mySeat > 0 && s.statuses[mySeat - 1] === 'active' && (
        <>
          <RummyHand
            key={(sessionId ?? viewer) + ':' + s.round}
            hand={mine.hand}
            wild={s.wild}
            storageKey={
              'playmates:rummy:' + sessionId + ':' + viewer + ':' + s.round
            }
            canDiscard={active && s.phase === 'discard'}
            protectedId={mine.protectedId}
            busy={busy}
            submit={submit}
          />
          <button
            className="button outline"
            disabled={busy}
            onClick={() =>
              window.confirm(
                'Drop from this round? The penalty is 20 points before your first draw or 40 afterward.',
              ) && submit({ type: 'drop' })
            }
          >
            Drop
          </button>
        </>
      )}
      {playing && mySeat > 0 && s.statuses[mySeat - 1] === 'invalid' && (
        <p role="alert">
          Invalid declaration · 80 points.{' '}
          {mine?.invalid
            ? 'Your submission had ' +
              mine.invalid.pure +
              ' pure and ' +
              mine.invalid.sequences +
              ' total sequences. ' +
              (mine.invalid.complete
                ? 'Two sequences including one pure are required.'
                : 'Every remaining card must appear once in valid groups.')
            : 'A declaration requires two sequences including a pure sequence and valid groups for all 13 cards.'}
        </p>
      )}
      {result && (
        <section aria-label="Round result" className="form-stack">
          <h3>
            {result.winner === null
              ? 'Stalemate'
              : name(result.winner) + ' wins round ' + result.round}
          </h3>
          {s.phase === 'complete' && (
            <h3>
              {s.winners.map(name).join(' and ')}{' '}
              {s.winners.length === 1 ? 'wins' : 'tie'} the match
            </h3>
          )}
          <div className="rummy-results">
            {result.seats.map((row, i) => {
              const stats = s.stats?.[i];
              return (
                <details key={i} open={i === mySeat - 1}>
                  <summary>
                    {name(i)} · {row.penalty} round · {row.total} match points
                  </summary>
                  <p>
                    {statusNames[row.status]}
                    {stats
                      ? ' · ' +
                        stats.roundWins +
                        '/' +
                        stats.rounds +
                        ' rounds won · ' +
                        (stats.penalty / Math.max(stats.rounds, 1)).toFixed(1) +
                        ' average points'
                      : ''}
                  </p>
                  {stats && (
                    <p>
                      {stats.valid} valid / {stats.invalid} invalid declarations
                      · {stats.first} first / {stats.middle} middle drops
                    </p>
                  )}
                  {row.groups.map((group, index) => (
                    <div key={index}>
                      <strong>
                        {group.kind ? groupNames[group.kind] : 'Invalid Group'}
                      </strong>
                      <CardRow
                        cards={row.hand.filter((c) => group.ids.includes(c.id))}
                        wild={s.wild}
                      />
                    </div>
                  ))}
                  {row.unmatched.length > 0 && (
                    <>
                      <strong>Unprotected cards</strong>
                      <CardRow
                        cards={row.hand.filter((c) =>
                          row.unmatched.includes(c.id),
                        )}
                        wild={s.wild}
                      />
                    </>
                  )}
                </details>
              );
            })}
          </div>
          {s.phase === 'vote' && (
            <p role="status">
              {s.votes.length}/{s.counts.length} ready for the next round
            </p>
          )}
          <div className="actions">
            {s.phase === 'vote' && (
              <button
                className="button primary"
                disabled={busy || s.votes.includes(viewer)}
                onClick={() => submit({ type: 'continue_round' })}
              >
                Play Next Round
              </button>
            )}
            {s.phase === 'vote' && s.roundLimit === 0 && (
              <button
                className="button outline"
                disabled={busy}
                onClick={() => submit({ type: 'end_game' })}
              >
                Finish Match
              </button>
            )}
            {onLeave && (
              <button
                className="button outline"
                disabled={busy}
                onClick={onLeave}
              >
                Leave Room
              </button>
            )}
          </div>
        </section>
      )}
      <details>
        <summary>Match activity</summary>
        <ol className="rummy-activity">
          {s.history.map((entry, i) => (
            <li key={i}>
              {name(entry.seat)} ·{' '}
              {
                {
                  closed: 'Drew closed',
                  open: 'Drew open',
                  discard: 'Discarded',
                  declare: 'Declared',
                  invalid: 'Invalid declaration',
                  first: 'First drop',
                  middle: 'Middle drop',
                }[entry.kind]
              }
              {entry.card ? ' · ' + faceLabel(entry.card, s.wild) : ''}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
