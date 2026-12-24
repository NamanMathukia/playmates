'use client';
import { TrickFeedback, roundStandings } from '../trick-feedback';
import { TableHeader } from '../table-header';
import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Avatar } from '@/components/ui/controls';
import { cards, suits, type Suit } from '../do-teen-panch/rules';
import { cardFace, suitSymbols } from '../trick-card';
import type { ViewProps } from '../session-views';
import type { Action, PrivateState, PublicState } from './definition';
import '../do-teen-panch/table.css';
import './table.css';

const signed = (n: number) => (n > 0 ? '+' + n : String(n));
const label = (id: string) => {
  const card = cards.get(id);
  return card ? card.rank + ' of ' + card.suit : 'Card';
};
function TrumpPicker({
  busy,
  submit,
}: {
  busy: boolean;
  submit: (a: Action) => void;
}) {
  const [suit, setSuit] = useState<Suit>();
  return (
    <section aria-label="Choose trump">
      <div className="actions">
        {suits.map((value) => (
          <button
            key={value}
            type="button"
            className="button outline panch-trump-choice"
            aria-pressed={suit === value}
            disabled={busy}
            onClick={() => setSuit(value)}
          >
            {suitSymbols[value]} {value}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="button primary"
        disabled={!suit || busy}
        onClick={() => suit && submit({ type: 'select_trump', suit })}
      >
        Confirm Trump
      </button>
    </section>
  );
}
export function SattiTable({
  publicState,
  privateState,
  busy,
  players,
  submit,
}: ViewProps) {
  const s = publicState as PublicState;
  const mine = privateState as PrivateState | null;
  const reduced = useReducedMotion();
  const active = s.active === mine?.id;
  const name = (id: string) =>
    players.find((p) => p.id === id)?.name ?? 'Departed player';
  const last = s.completed.at(-1);
  const final = s.phase === 'complete' || s.phase === 'abandoned';
  const result = s.history.at(-1);
  const isExchange = s.phase === 'fetch' || s.phase === 'return';
  const fetchButton = (position: number, description: string) => (
    <button
      type="button"
      className="panch-card panch-back"
      aria-label={description}
      disabled={busy}
      onClick={() => submit({ type: 'fetch_card', position })}
    >
      ?
    </button>
  );
  const playButton = (
    card: string,
    position: number,
    choice: 'play_card' | 'return_card',
    description = label(card),
  ) => (
    <button
      type="button"
      className="panch-card"
      aria-label={description}
      data-card-action={choice === 'play_card' ? 'play' : 'return'}
      disabled={busy}
      onClick={() => submit({ type: choice, position })}
    >
      {cardFace(card)}
    </button>
  );
  const visibleCard = (card: string) => (
    <div className="panch-card" aria-label={label(card)}>
      {cardFace(card)}
    </div>
  );
  const back = (description: string) => (
    <div className="panch-card panch-back" aria-label={description} role="img">
      ?
    </div>
  );
  const choice = (position: number) =>
    mine?.legal.includes(position)
      ? 'play_card'
      : mine?.returns.includes(position)
        ? 'return_card'
        : null;

  const opponent = s.players.find((p) => p.id !== mine?.id);
  const self = s.players.find((p) => p.id === mine?.id);
  const renderStacks = (p: PublicState['players'][number]) => (
    <section key={p.id} aria-label={name(p.id) + ' table'}>
      <h3>
        {p.id === mine?.id ? 'Your table cards' : name(p.id) + '’s table cards'}
      </h3>
      <div className="satti-stacks">
        {Array.from({ length: 5 }, (_, i) => {
          const top = p.table.find((x) => x.id === i + 5)!;
          const bottom = p.table.find((x) => x.id === i + 10)!;
          const isMine = p.id === mine?.id;
          const visible = top.card ? top : bottom;
          const play = isMine ? choice(visible.id) : null;
          const canFetch = !isMine && mine?.fetch.includes(bottom.id);
          return (
            <div
              className="satti-stack"
              key={top.id}
              aria-label={'Stack ' + (i + 1)}
            >
              {bottom.status === 'covered' || bottom.status === 'pending' ? (
                <div
                  className={
                    'satti-bottom' + (top.card ? ' satti-layered' : '')
                  }
                >
                  {back(
                    bottom.status === 'pending'
                      ? 'Covered card awaiting trick resolution'
                      : 'Covered card',
                  )}
                </div>
              ) : null}
              {visible.card && (
                <motion.div
                  className="satti-face"
                  key={visible.id}
                  initial={
                    visible.id >= 10 && !reduced ? { rotateY: 90 } : false
                  }
                  animate={{ rotateY: 0 }}
                  transition={{ duration: 0.22 }}
                >
                  {play
                    ? playButton(visible.card, visible.id, play)
                    : visibleCard(visible.card)}
                </motion.div>
              )}
              {bottom.status === 'played' && (
                <div className="satti-empty" aria-label="Empty stack" />
              )}
              {canFetch && (
                <button
                  type="button"
                  className="button outline satti-fetch"
                  disabled={busy}
                  aria-label={'Fetch covered card ' + (i + 1)}
                  onClick={() =>
                    submit({ type: 'fetch_card', position: bottom.id })
                  }
                >
                  Fetch
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );

  const standings =
    s.phase === 'vote'
      ? roundStandings(s.history.at(-1)?.scores ?? [], name)
      : [];
  const leaders = standings.filter((player) => player.rank === 1);
  return (
    <div className="panch satti">
      <TrickFeedback
        trick={
          last
            ? {
                key: s.round + ':' + s.count,
                winner: name(last.winner),
                cards: last.plays.map((p) => ({
                  name: name(p.player),
                  face: cardFace(p.card),
                  won: p.player === last.winner,
                })),
              }
            : null
        }
        round={
          s.phase === 'vote' && standings.length
            ? {
                key: String(s.round),
                winner:
                  leaders.map((player) => player.name).join(' & ') +
                  (leaders.length === 1 ? ' wins the round' : ' tie for first'),
                rows: standings,
              }
            : null
        }
      />
      <TableHeader
        title="Satti Atthi"
        context={<>Round {s.round}</>}
        rules={
          <>
            <p>
              Target 8 chooses trump from five private cards and leads. Follow
              suit using your hand or visible table cards. If you can’t follow
              suit, play any available card. The 7♥ and 7♠ are the highest
              trumps, in that order.
            </p>
            <p>
              Covered cards become available after the trick ends. In later
              rounds, surplus earns blind exchanges. Select an opponent’s
              private or covered position and swap an eligible card into that
              slot, or return the fetched card to use the exchange without
              swapping.
            </p>
            <p>
              A round lasts 15 tricks. Tricks won minus target adds to your
              match score. Both players must agree to continue.
            </p>
          </>
        }
      />
      <div className="panch-seats">
        {s.players.map((p) => {
          const seat = players.find((x) => x.id === p.id);
          return (
            <div key={p.id} data-active={!final && s.active === p.id}>
              <Avatar name={name(p.id)} style={seat?.avatarStyle} />
              <strong>
                {name(p.id)}
                {p.id === mine?.id ? ' (you)' : ''}
              </strong>
              {seat?.botDifficulty ? (
                <small>Bot · {seat.botDifficulty}</small>
              ) : seat?.takeover ? (
                <small>Bot cover</small>
              ) : seat && seat.online === false ? (
                <small>Offline</small>
              ) : null}
              <small>
                Target {p.target} · {p.won} won · {p.remaining} cards
              </small>
              <small>Cumulative {signed(p.total)}</small>
            </div>
          );
        })}
      </div>
      {opponent && opponent.privateCount > 0 && (
        <section aria-label="Opponent private positions">
          <h3>{name(opponent.id)}&rsquo;s hand</h3>
          <div className="panch-hand">
            {Array.from({ length: opponent.privateCount }, (_, id) => (
              <div key={id}>
                {active && mine?.fetch.includes(id)
                  ? fetchButton(id, 'Fetch private card ' + (id + 1))
                  : back('Private card ' + (id + 1))}
              </div>
            ))}
          </div>
        </section>
      )}
      {opponent?.table.length ? renderStacks(opponent) : null}
      <section className="panch-felt" aria-label="Trick">
        <p>
          {s.count}/15 tricks
          {s.trump ? ' · Trump ' + suitSymbols[s.trump] + ' ' + s.trump : ''}
        </p>
        <div className="panch-trick">
          {(s.trick.length ? s.trick : (last?.plays ?? [])).map((x) => (
            <div key={x.card} className="satti-play">
              {visibleCard(x.card)}
              <small>{name(x.player)}</small>
            </div>
          ))}
        </div>
        {!s.trick.length && last && <p>Last trick · {name(last.winner)} won</p>}
        <p aria-live="polite">
          {s.phase === 'trump'
            ? name(s.active) + ' is choosing trump'
            : isExchange
              ? name(s.active) +
                ' is exchanging · ' +
                s.remaining +
                ' remaining'
              : s.phase === 'play'
                ? name(s.active) + ' to play'
                : ''}
        </p>
      </section>
      {s.exchangeCompleted && (
        <p role="status">
          Exchange completed
          {s.remaining ? ' · ' + s.remaining + ' remaining' : ''}
        </p>
      )}
      {s.phase === 'trump' && active && (
        <TrumpPicker key={s.round} busy={busy} submit={submit} />
      )}
      {active && s.phase === 'fetch' && (
        <p>Select a private or covered position to inspect.</p>
      )}
      {active && s.phase === 'return' && mine?.fetched && (
        <section
          className="satti-inspection"
          aria-label="Privately inspected card"
        >
          <h3>Fetched card</h3>
          {visibleCard(mine.fetched)}
          {mine.returns.includes(null) ? (
            <button
              className="button outline"
              disabled={busy}
              onClick={() => submit({ type: 'return_card', position: null })}
            >
              Return Fetched Card
            </button>
          ) : null}
          {mine.returns.some((position) => position !== null) && (
            <p>To swap, choose a highlighted card from your hand or table.</p>
          )}
        </section>
      )}
      {self?.table.length ? renderStacks(self) : null}
      {!final && (
        <section aria-label="Your hand">
          <h3>Your hand</h3>
          <div className="panch-hand">
            {mine?.hand.map(({ id, card }) => {
              if (!card) return null;
              const play = choice(id);
              return (
                <div key={id}>
                  {play ? playButton(card, id, play) : visibleCard(card)}
                </div>
              );
            })}
          </div>
        </section>
      )}
      {s.phase === 'vote' && result && (
        <section>
          <h3>
            {result.scores[0].difference === 0
              ? 'Round tied'
              : name(result.scores.find((p) => p.difference > 0)!.id) +
                ' wins the round'}
          </h3>
          <p role="status">
            {s.votes.includes(mine?.id ?? '')
              ? 'Waiting for the other player'
              : s.votes.length + ' of 2 ready to continue'}
          </p>
          <div className="actions">
            <button
              className="button primary"
              disabled={busy || !mine || s.votes.includes(mine.id)}
              onClick={() => submit({ type: 'continue_round' })}
            >
              Continue Playing
            </button>
            <button
              className="button outline"
              disabled={busy || !mine}
              onClick={() => submit({ type: 'end_game' })}
            >
              Finish Match
            </button>
          </div>
        </section>
      )}
      {final && (
        <h3>
          {s.phase === 'abandoned'
            ? 'Match abandoned'
            : s.winners.length === 2
              ? 'Match tied'
              : name(s.winners[0]) + ' wins the match'}
        </h3>
      )}
      {s.history.length > 0 && (
        <details>
          <summary>Round history</summary>
          {[...s.history].reverse().map(({ round, scores }) => (
            <div className="satti-score" key={round}>
              <strong>Round {round}</strong>
              {scores.map((p) => (
                <p key={p.id}>
                  {name(p.id)} · Target {p.target} · {p.won} tricks ·{' '}
                  {signed(p.difference)} round · {signed(p.total)} cumulative
                </p>
              ))}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
