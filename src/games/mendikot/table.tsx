'use client';
import { TrickFeedback } from '../trick-feedback';
import { TableHeader } from '../table-header';
import { useState } from 'react';
import { ranks, suits, type Suit } from '@/engines/card-engine/cards';
import { Avatar } from '@/components/ui/controls';
import { suitSymbols } from '../trick-card';
import type { ViewProps } from '../session-views';
import {
  teamForSeat,
  type Card,
  type PrivateState,
  type PublicState,
} from './definition';
import '../do-teen-panch/table.css';
import './table.css';

const teamName = (id: number) => 'Team ' + String.fromCharCode(65 + id);
const cardLabel = ({ rank, suit }: Card) => rank + ' of ' + suit;
function Face({ card }: { card: Card }) {
  return (
    <span
      className={
        card.suit === 'diamonds' || card.suit === 'hearts' ? 'panch-red' : ''
      }
    >
      {card.rank}
      <span>{suitSymbols[card.suit]}</span>
    </span>
  );
}
function TrumpPicker({ busy, submit }: Pick<ViewProps, 'busy' | 'submit'>) {
  const [selected, setSelected] = useState<Suit>();
  return (
    <section aria-label="Select trump">
      <div className="actions">
        {suits.map((suit) => (
          <button
            key={suit}
            type="button"
            className="button outline panch-trump-choice"
            disabled={busy}
            aria-pressed={suit === selected}
            onClick={() => setSelected(suit)}
          >
            {suitSymbols[suit]} {suit}
          </button>
        ))}
      </div>
      <button
        className="button primary"
        disabled={busy || !selected}
        onClick={() => submit({ type: 'select_trump', suit: selected })}
      >
        Confirm Trump
      </button>
    </section>
  );
}

export function MendikotTable({
  publicState,
  privateState,
  viewer,
  players,
  busy,
  submit,
}: ViewProps) {
  const s = publicState as PublicState;
  const mine = privateState as PrivateState | null;
  const last = s.completed.at(-1);
  const result = s.history.at(-1);
  const vote = s.phase === 'vote';
  const finished = s.phase === 'complete' || s.phase === 'abandoned';
  const approved = players.filter((p) => s.votes.includes(p.id)).length;
  const seatName = (index: number) =>
    players.find((p) => p.seat === index + 1)?.name ?? 'Seat ' + (index + 1);
  const hand = [...(mine?.hand ?? [])].sort(
    (a, b) =>
      suits.indexOf(a.suit) - suits.indexOf(b.suit) ||
      ranks.indexOf(b.rank) - ranks.indexOf(a.rank),
  );
  const summary =
    result &&
    (result.kotChange === 'cleared'
      ? teamName(result.winner) +
        ' achieves Mendikot and clears one outstanding Kot.'
      : result.kotChange === 'assigned'
        ? teamName(result.winner) +
          ' achieves Mendikot. ' +
          teamName(result.loser) +
          ' receives one Kot.'
        : teamName(result.winner) +
          ' wins on ' +
          (result.teams[result.winner].tens.length === 2 ? 'tricks' : 'tens') +
          '. Kot remains unchanged.');
  return (
    <div className="panch mendikot-table">
      <TrickFeedback
        trick={
          last
            ? {
                key: s.round + ':' + s.completed.length,
                winner: seatName(last.winner),
                cards: last.plays.map((p) => ({
                  name: seatName(p.seat),
                  face: (
                    <span
                      className={
                        p.card.suit === 'hearts' || p.card.suit === 'diamonds'
                          ? 'panch-red'
                          : ''
                      }
                    >
                      {p.card.rank}
                      {suitSymbols[p.card.suit]}
                    </span>
                  ),
                  won: p.seat === last.winner,
                })),
              }
            : null
        }
        round={
          vote && result
            ? {
                key: String(s.round),
                winner: teamName(result.winner) + ' wins',
                rows: [result.winner, result.loser].flatMap((team, i) =>
                  [team, team + 2].map((seat) => ({
                    id: String(seat),
                    name: seatName(seat),
                    rank: i + 1,
                    detail:
                      teamName(team) +
                      ' · ' +
                      result.teams[team].tens.length +
                      ' tens · ' +
                      result.teams[team].tricks +
                      ' tricks',
                  })),
                ),
              }
            : null
        }
      />
      <TableHeader
        title="Mendikot"
        context={
          <>
            Round {s.round} · {s.mode === 'open' ? 'Open Trump' : 'Cut Trump'} ·
            Dealer {seatName(s.dealer)}
          </>
        }
        rules={
          <>
            <p>
              Seats alternate between teams. Follow the led suit if you can. If
              you cannot follow suit, you may discard or trump.
            </p>
            <p>
              In Open Trump, the designated player chooses the suit after the
              deal. In Cut Trump, the first off-suit play establishes trump
              immediately.
            </p>
            <p>
              All four tens end the round with Mendikot. Otherwise the team with
              more tens wins, or more tricks if the tens are split evenly. A
              Mendikot clears one of your team’s outstanding Kot penalties or
              adds one to the opposing team.
            </p>
          </>
        }
      />
      <div className="panch-seats" aria-label="Seats">
        {Array.from({ length: s.counts.length }, (_, index) => {
          const p = players.find((p) => p.seat === index + 1);
          return (
            <div
              key={index}
              data-active={!vote && !finished && s.activeSeat === index}
            >
              {p && <Avatar name={p.name} style={p.avatarStyle} />}
              <strong>
                {p?.name ?? 'Vacant'}
                {p?.id === viewer ? ' (you)' : ''}
              </strong>
              <small>
                {teamName(teamForSeat(index))} · Seat {index + 1}
              </small>
              {p?.botDifficulty ? (
                <small>Bot · {p.botDifficulty}</small>
              ) : p?.takeover ? (
                <small>Bot cover</small>
              ) : p?.online === false ? (
                <small>Offline</small>
              ) : null}
              {!vote && !finished && <small>{s.counts[index]} cards</small>}
            </div>
          );
        })}
      </div>
      <section className="panch-felt" aria-label="Current trick">
        <p>
          {s.trump
            ? 'Trump: ' + suitSymbols[s.trump] + ' ' + s.trump
            : 'Trump not established'}{' '}
          · {s.completed.length}/{s.maxTricks} tricks
        </p>
        <div className="panch-trick">
          {(s.trick.length ? s.trick : (last?.plays ?? [])).map((p) => (
            <div key={p.card.id}>
              <div
                className="panch-card"
                data-winning={!s.trick.length && last?.winner === p.seat}
                aria-label={cardLabel(p.card)}
              >
                <Face card={p.card} />
              </div>
              <small>{seatName(p.seat)}</small>
            </div>
          ))}
        </div>
        <p role="status">
          {s.phase === 'trump'
            ? seatName(s.activeSeat) + ' is choosing trump'
            : s.phase === 'play'
              ? seatName(s.activeSeat) + ' to play'
              : ''}
        </p>
        {!s.trick.length && last && (
          <p>{teamName(teamForSeat(last.winner))} won the last trick</p>
        )}
      </section>
      {s.phase === 'trump' && s.active === viewer && (
        <TrumpPicker key={s.round} busy={busy} submit={submit} />
      )}
      {hand.length > 0 && (
        <section aria-label="Your hand">
          <h3>Your hand</h3>
          <div className="panch-hand">
            {hand.map((card) => {
              const playable = mine?.legal.includes(card.id);
              return (
                <button
                  key={card.id}
                  type="button"
                  className="panch-card"
                  aria-label={cardLabel(card)}
                  data-card-action={playable ? 'play' : undefined}
                  disabled={!playable || busy}
                  onClick={() => submit({ type: 'play_card', card: card.id })}
                >
                  <Face card={card} />
                </button>
              );
            })}
          </div>
        </section>
      )}
      <section aria-label="Team scoreboard" className="mendikot-scores">
        {s.teams.map((team, id) => (
          <article key={id}>
            <h3>{teamName(id)}</h3>
            <p>
              {players
                .filter((p) => teamForSeat(p.seat - 1) === id)
                .map((p) => p.name)
                .join(' · ') || 'Vacant'}
            </p>
            <p>
              <strong>{s.roundTeams[id].tricks}</strong> tricks ·{' '}
              <strong>{s.roundTeams[id].tens.length}</strong> tens
            </p>
            <p>
              Captured tens:{' '}
              {s.roundTeams[id].tens.length
                ? s.roundTeams[id].tens
                    .map((suit) => '10' + suitSymbols[suit])
                    .join(' ')
                : 'None'}
            </p>
            <p className="mendikot-penalty">
              Outstanding Kot: <strong>{team.kot}</strong>
            </p>
            <dl>
              <dt>Rounds won / lost</dt>
              <dd>
                {team.won} / {team.lost}
              </dd>
              <dt>Mendikots achieved / conceded</dt>
              <dd>
                {team.achieved} / {team.conceded}
              </dd>
              <dt>Session tricks / tens</dt>
              <dd>
                {team.tricks} / {team.tens}
              </dd>
            </dl>
          </article>
        ))}
      </section>
      {(vote || s.phase === 'complete') && result && (
        <section>
          <h3>
            {teamName(result.winner)} —{' '}
            {result.mendikot ? 'Mendikot victory' : 'Normal victory'}
          </h3>
          <p>
            {summary}{' '}
            {result.early &&
              'The round ended early after all four tens were captured.'}
          </p>
          {vote && (
            <>
              <p role="status">
                {approved}/{s.counts.length} approved
                {players.length < s.counts.length
                  ? ' · Waiting for replacements'
                  : ''}
              </p>
              <div className="actions">
                <button
                  className="button primary"
                  disabled={busy || s.votes.includes(viewer)}
                  onClick={() => submit({ type: 'continue_round' })}
                >
                  Play Again
                </button>
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => submit({ type: 'end_game' })}
                >
                  Finish Session
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {s.phase === 'abandoned' && <p role="status">Session abandoned</p>}
      {s.history.length > 0 && (
        <details>
          <summary>Round history</summary>
          <ul>
            {s.history.map((r) => (
              <li key={r.round}>
                Round {r.round} · {teamName(r.winner)} ·{' '}
                {r.mendikot ? 'Mendikot' : 'Normal win'} ·{' '}
                {r.teams
                  .map(
                    (t, i) =>
                      teamName(i) +
                      ' ' +
                      t.tricks +
                      ' tricks, ' +
                      t.tens.length +
                      ' tens',
                  )
                  .join(' · ')}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
