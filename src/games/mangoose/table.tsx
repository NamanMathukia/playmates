'use client';
import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Avatar } from '@/components/ui/controls';
import { suits } from '@/engines/card-engine/cards';
import type { ViewProps } from '../session-views';
import { suitSymbols } from '../trick-card';
import type { PrivateState, PublicState } from './definition';
import { MangooseRules } from './help';
import type { Card } from './rules';
import '../do-teen-panch/table.css';
import './table.css';

type Source = 'played' | 'revealed';
const faceName = (card: Card) => card.rank + ' of ' + card.suit;
function Face({ card }: { card: Card }) {
  return (
    <span
      className={
        card.suit === 'hearts' || card.suit === 'diamonds' ? 'panch-red' : ''
      }
    >
      {card.rank}
      <span>{suitSymbols[card.suit]}</span>
    </span>
  );
}
const statsLabels = {
  central: 'Center placements',
  sent: 'Transfers sent',
  received: 'Transfers received',
  calls: 'Mangoose calls',
  correct: 'Correct calls',
  incorrect: 'Incorrect calls',
  penalized: 'Times penalized',
  penaltyReceived: 'Penalty cards received',
  penaltyGiven: 'Penalty cards given',
  recycled: 'Stack flips',
  longest: 'Longest turn (placements)',
};
function Table({
  s,
  mine,
  players,
  viewer,
  busy,
  submit,
  onLeave,
}: {
  s: PublicState;
  mine: PrivateState | null;
  onLeave?: () => void;
} & Pick<ViewProps, 'players' | 'viewer' | 'busy' | 'submit'>) {
  const [playedSelection, setPlayedSelection] = useState<{
    cardId: string;
    revealedId?: string;
  }>();
  const reduced = useReducedMotion();
  const active = s.phase === 'play' && s.active === viewer;
  const ownSeat = (players.find((p) => p.id === viewer)?.seat ?? 1) - 1;
  const name = (i: number) =>
    players.find((p) => p.seat === i + 1)?.name ?? 'Seat ' + (i + 1);
  const own = s.played[ownSeat];
  const source: Source | undefined = !active
    ? undefined
    : playedSelection &&
        playedSelection.cardId === own?.id &&
        playedSelection.revealedId === s.revealed?.id
      ? 'played'
      : s.revealed
        ? 'revealed'
        : undefined;
  const latest = s.results.at(-1);
  const positions =
    s.played.length === 2
      ? ['south', 'north']
      : s.played.length === 3
        ? ['south', 'west', 'east']
        : ['south', 'west', 'north', 'east'];
  const renderCard = (card: Card | null, choice?: Source) =>
    card ? (
      choice && active ? (
        <button
          type="button"
          className="panch-card"
          aria-label={'Select ' + faceName(card)}
          aria-pressed={source === choice}
          disabled={busy}
          onClick={() =>
            setPlayedSelection(
              choice === 'played' && source !== 'played'
                ? { cardId: card.id, revealedId: s.revealed?.id }
                : undefined,
            )
          }
        >
          <Face card={card} />
        </button>
      ) : (
        <div className="panch-card" role="img" aria-label={faceName(card)}>
          <Face card={card} />
        </div>
      )
    ) : (
      <div className="mangoose-slot" aria-label="Empty played pile" />
    );
  const canCall = s.phase === 'play' && s.window && s.window.seat !== ownSeat;
  return (
    <div className="panch mangoose">
      <header>
        <div>
          <h2>Mangoose · Round {s.round}</h2>
        </div>
        <details>
          <summary>How to play</summary>
          <MangooseRules />
        </details>
      </header>
      <p role="status">
        {s.phase === 'intro'
          ? name(s.starter) + ' starts the round'
          : s.phase === 'play'
            ? name(s.activeSeat) + ' to play'
            : ''}
      </p>
      <div className={'mangoose-board mangoose-board-' + s.played.length}>
        {s.played.map((top, index) => {
          const member = players.find((p) => p.seat === index + 1);
          const local = index === ownSeat;
          const position =
            positions[(index - ownSeat + s.played.length) % s.played.length];
          const opening = s.opening[index];
          return (
            <section
              key={index}
              className={'mangoose-seat mangoose-' + position}
              data-active={s.phase === 'play' && s.activeSeat === index}
              aria-label={name(index)}
            >
              <div className="mangoose-player">
                <Avatar name={name(index)} style={member?.avatarStyle} />
                <div>
                  <strong>
                    {name(index)}
                    {local ? ' (you)' : ''}
                  </strong>
                  {member?.botDifficulty ? (
                    <small>Bot · {member.botDifficulty}</small>
                  ) : member?.takeover ? (
                    <small>Bot cover</small>
                  ) : member?.online === false ? (
                    <small>Offline</small>
                  ) : null}
                </div>
              </div>
              <div className="mangoose-piles">
                <div>
                  <div
                    className="panch-card panch-back"
                    aria-label="Hidden stack"
                    role="img"
                  >
                    ✦
                  </div>
                  <small>
                    Hidden{local && mine ? ' · ' + mine.hiddenCount : ''}
                  </small>
                </div>
                <div>
                  {renderCard(top, local ? 'played' : undefined)}
                  <small>
                    Played{local && mine ? ' · ' + mine.playedCount : ''}
                  </small>
                </div>
              </div>
              {opening && (
                <motion.div
                  className="mangoose-opening"
                  initial={reduced ? false : { rotateY: 90 }}
                  animate={{ rotateY: 0 }}
                >
                  <small>Opening card</small>
                  {renderCard(opening)}
                </motion.div>
              )}
              {!local && s.phase === 'play' && (
                <button
                  type="button"
                  className="button outline compact"
                  disabled={!source || !top || busy}
                  onClick={() =>
                    submit({ type: 'transfer_card', source, to: index })
                  }
                >
                  Place on {name(index)}’s pile
                </button>
              )}
            </section>
          );
        })}
        <section
          className="panch-felt mangoose-center"
          aria-label="Central suit piles"
        >
          <div className="mangoose-suits">
            {suits.map((suit) => {
              const top = s.center[suit];
              const complete = top?.rank === 'K';
              return (
                <button
                  key={suit}
                  type="button"
                  className="mangoose-center-button"
                  disabled={!source || complete || busy}
                  onClick={() =>
                    submit({ type: 'place_central', source, suit })
                  }
                  aria-label={
                    suit +
                    ' center' +
                    (top ? ', ' + faceName(top) : ', empty') +
                    (complete ? ', complete' : '')
                  }
                >
                  <span className="panch-card">
                    {top ? <Face card={top} /> : suitSymbols[suit]}
                  </span>
                  <small>{complete ? 'Complete' : suit}</small>
                </button>
              );
            })}
          </div>
          {s.revealed && (
            <motion.div
              key={s.revealed.id}
              className="mangoose-revealed"
              aria-label="Revealed card"
              initial={reduced ? false : { rotateY: 90 }}
              animate={{ rotateY: 0 }}
            >
              <small>Revealed</small>
              {renderCard(s.revealed, 'revealed')}
            </motion.div>
          )}
          {s.notice?.type === 'recycle' && (
            <motion.p
              key={s.notice.move}
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
            >
              {name(s.notice.seat)} flipped their played pile.
            </motion.p>
          )}
          {s.notice?.type === 'transfer' && s.notice.to !== undefined && (
            <p>
              {name(s.notice.seat)} transferred to {name(s.notice.to)}.
            </p>
          )}
          {s.notice?.type === 'central' && (
            <p>{name(s.notice.seat)} placed a center card.</p>
          )}
        </section>
      </div>
      {s.phase === 'play' && (
        <div className="actions">
          {active && (
            <>
              <button
                className="button primary"
                disabled={busy || Boolean(s.revealed)}
                onClick={() => {
                  setPlayedSelection(undefined);
                  submit({ type: 'reveal_card' });
                }}
              >
                Reveal Card
              </button>
              <button
                className="button outline"
                disabled={busy || !s.revealed}
                onClick={() => submit({ type: 'place_own' })}
              >
                Place on My Pile
              </button>
            </>
          )}
          <button
            className="button outline"
            disabled={busy || !canCall}
            onClick={() =>
              s.window && submit({ type: 'call_mangoose', window: s.window.id })
            }
          >
            Call Mangoose
          </button>
        </div>
      )}
      {s.lastCall && (
        <motion.section
          key={s.lastCall.window}
          className="mangoose-feedback"
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          role="status"
        >
          <strong>
            {s.lastCall.correct
              ? 'Correct Mangoose call'
              : 'Incorrect Mangoose call'}
          </strong>
          <p>
            {name(s.lastCall.caller)} called on {name(s.lastCall.target)}.{' '}
            {name(s.lastCall.penalized)} received {s.lastCall.count} penalty{' '}
            {s.lastCall.count === 1 ? 'card' : 'cards'}.
          </p>
          {mine?.payment?.window === s.lastCall.window &&
            mine.payment.cards.length > 0 && (
              <div className="panch-hand" aria-label="Your penalty cards">
                {mine.payment.cards.map((card) => (
                  <div key={card.id}>{renderCard(card)}</div>
                ))}
              </div>
            )}
        </motion.section>
      )}
      {(s.phase === 'vote' || s.phase === 'complete') && latest && (
        <motion.section
          className="mangoose-results"
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          aria-label="Round results"
        >
          <h3>
            {latest.winners.map(name).join(' and ')}{' '}
            {latest.winners.length === 1 ? 'wins' : 'win'} round {latest.round}
          </h3>
          <div className="mangoose-score-grid">
            {latest.seats.map((stats, seat) => {
              const wins = s.results.filter((round) =>
                round.winners.includes(seat),
              ).length;
              const total = s.results.length;
              return (
                <details key={seat} open={seat === ownSeat}>
                  <summary>
                    {name(seat)} · {wins}/{total} won ·{' '}
                    {Math.round((wins / total) * 100)}%
                  </summary>
                  <p>
                    {total} played · {total - wins} lost
                  </p>
                  <dl>
                    {Object.entries(statsLabels).map(([key, label]) => {
                      const field = key as keyof typeof stats;
                      const cumulative = s.results.reduce(
                        (sum, round) =>
                          field === 'longest'
                            ? Math.max(sum, round.seats[seat][field])
                            : sum + round.seats[seat][field],
                        0,
                      );
                      return (
                        <div key={field}>
                          <dt>{label}</dt>
                          <dd>
                            {stats[field]} round · {cumulative} match
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </details>
              );
            })}
          </div>
          <div className="actions">
            {s.phase === 'vote' && (
              <>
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
                  Finish Match
                </button>
              </>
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
          {s.phase === 'vote' && (
            <p role="status">
              {s.votes.length}/{s.played.length} ready to continue
            </p>
          )}
        </motion.section>
      )}
    </div>
  );
}
export function MangooseTable(props: ViewProps) {
  const state = props.publicState as PublicState;
  return (
    <Table
      key={state.round + ':' + state.activeSeat}
      {...props}
      s={state}
      mine={props.privateState as PrivateState | null}
    />
  );
}
