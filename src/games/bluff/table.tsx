'use client';
import { TableHeader } from '../table-header';
import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ranks, suits } from '@/engines/card-engine/cards';
import { Avatar } from '@/components/ui/controls';
import { suitSymbols } from '../trick-card';
import type { ViewProps } from '../session-views';
import {
  bluffRanks,
  type Card,
  type PrivateState,
  type PublicState,
  type Rank,
} from './definition';
import '../do-teen-panch/table.css';
import './table.css';

const labels: Partial<Record<Rank, string>> = {
  A: 'Ace',
  J: 'Jack',
  Q: 'Queen',
  K: 'King',
};
function claim(count: number, rank: Rank) {
  return count + ' ' + (labels[rank] ?? rank) + (count === 1 ? '' : 's');
}
const percent = (n: number, d: number) =>
  d ? Math.round((n / d) * 100) + '%' : '0%';
const label = (card: Card) => card.rank + ' of ' + card.suit;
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
function Hand({
  hand,
  playing,
  busy,
  latest,
  submit,
}: {
  hand: Card[];
  playing: boolean;
  busy: boolean;
  latest: Rank | null;
  submit: ViewProps['submit'];
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [rank, setRank] = useState<Rank>();
  const [sort, setSort] = useState<'rank' | 'suit'>('rank');
  const ids = hand.filter((c) => selected.includes(c.id)).map((c) => c.id);
  const declared = latest ?? rank;
  const byRank = (a: Card, b: Card) =>
    ranks.indexOf(b.rank) - ranks.indexOf(a.rank);
  const bySuit = (a: Card, b: Card) =>
    suits.indexOf(a.suit) - suits.indexOf(b.suit);
  const ordered = [...hand].sort((a, b) =>
    sort === 'rank'
      ? byRank(a, b) || bySuit(a, b)
      : bySuit(a, b) || byRank(a, b),
  );
  if (!hand.length) return null;
  return (
    <section aria-label="Your hand">
      <div className="section-top">
        <h3>Your hand · {hand.length}</h3>
        <label>
          Sort by{' '}
          <select
            value={sort}
            onChange={(e) =>
              setSort(e.target.value === 'suit' ? 'suit' : 'rank')
            }
          >
            <option value="rank">Rank</option>
            <option value="suit">Suit</option>
          </select>
        </label>
      </div>
      <div className="panch-hand bluff-hand">
        {ordered.map((card) => (
          <button
            type="button"
            className="panch-card"
            key={card.id}
            aria-label={label(card)}
            aria-pressed={ids.includes(card.id)}
            disabled={!playing || busy}
            data-card-action={playing ? 'play' : undefined}
            onClick={() =>
              setSelected((old) =>
                old.includes(card.id)
                  ? old.filter((id) => id !== card.id)
                  : [...old, card.id],
              )
            }
          >
            <Face card={card} />
          </button>
        ))}
      </div>
      {playing && (
        <div className="form-stack">
          <div className="actions">
            <button
              className="button outline compact"
              disabled={busy}
              onClick={() => setSelected(hand.map((c) => c.id))}
            >
              Select All
            </button>
            <button
              className="button outline compact"
              disabled={!ids.length || busy}
              onClick={() => setSelected([])}
            >
              Clear Selection
            </button>
            <span role="status">{ids.length} selected</span>
          </div>
          {latest ? (
            <p>Declare {labels[latest] ?? latest}</p>
          ) : (
            <label>
              Declared rank{' '}
              <select
                value={rank ?? ''}
                onChange={(e) =>
                  setRank(bluffRanks.find((r) => r === e.target.value))
                }
              >
                <option value="">Choose a rank</option>
                {bluffRanks.map((r) => (
                  <option key={r} value={r}>
                    {labels[r] ?? r}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            className="button primary"
            disabled={busy || !ids.length || !declared}
            onClick={() =>
              declared && submit({ type: 'play_cards', rank: declared, ids })
            }
          >
            {ids.length && declared
              ? 'Play ' + claim(ids.length, declared)
              : 'Play Cards'}
          </button>
        </div>
      )}
    </section>
  );
}
function ChallengeSelection({
  tokens,
  busy,
  choose,
}: {
  tokens: string[];
  busy: boolean;
  choose: (token: string) => void;
}) {
  const [selected, setSelected] = useState<string>();
  return (
    <>
      <p>Select one card to reveal.</p>
      <div
        className="panch-hand bluff-hand"
        aria-label="Face-down challenge cards"
      >
        {tokens.map((token, i) => (
          <button
            type="button"
            key={token}
            className="panch-card panch-back"
            aria-label={'Card ' + (i + 1)}
            aria-pressed={selected === token}
            disabled={busy}
            onClick={() => setSelected(token)}
          >
            ✦
          </button>
        ))}
      </div>
      <button
        type="button"
        className="button primary"
        disabled={busy || !selected}
        onClick={() => selected && choose(selected)}
      >
        Reveal Selected Card
      </button>
    </>
  );
}
export function BluffTable({
  publicState,
  privateState,
  players,
  viewer,
  busy,
  submit,
}: ViewProps) {
  const s = publicState as PublicState;
  const mine = privateState as PrivateState | null;
  const active = s.phase === 'play' && s.active === viewer;
  const reduced = useReducedMotion();
  const name = (seat: number) =>
    players.find((p) => p.seat === seat + 1)?.name ?? 'Seat ' + (seat + 1);
  const result = s.result;
  const selection = s.phase === 'challenge_select' ? s.challenge : null;
  const outcome = s.phase === 'reveal' ? s.reveal : null;
  return (
    <div className="panch bluff-table">
      <TableHeader
        title="Bluff"
        context={
          <>
            Game {s.games + (result ? 0 : 1)} · {s.decks}{' '}
            {s.decks === 1 ? 'deck' : 'decks'} · {s.seats.length} seats
          </>
        }
        rules={
          <>
            <p>
              Start a fresh pile by declaring any rank. Play one or more cards
              face down. Each later play declares the same rank until the pile
              clears.
            </p>
            <p>
              On your turn, play, pass, or challenge the latest declaration. The
              challenger selects one face-down card from that declaration. The
              selected rank decides who takes the entire pile. Then every card
              in that declaration is shown. The pile is discarded after two full
              rounds of passes. Playing cards resets the pass count.
            </p>
            <p>
              Your last declaration must be resolved before you earn a place.
              Continue until every seat is ranked.
            </p>
          </>
        }
      />
      <div className="panch-seats bluff-seats" aria-label="Players">
        {s.seats.map((seat, i) => {
          const p = players.find((p) => p.seat === i + 1);
          const place = s.ranking.indexOf(i);
          return (
            <div key={i} data-active={s.phase === 'play' && s.activeSeat === i}>
              <Avatar name={name(i)} style={p?.avatarStyle} />
              <strong>
                {name(i)}
                {p?.id === viewer ? ' (you)' : ''}
              </strong>
              <small>
                <span aria-hidden="true">▣ </span>
                {seat.count} cards
              </small>
              {p?.botDifficulty ? (
                <small>Bot · {p.botDifficulty}</small>
              ) : p?.takeover ? (
                <small>Bot cover</small>
              ) : p?.online === false ? (
                <small>Offline</small>
              ) : null}
              {place >= 0 ? (
                <small>Place {place + 1}</small>
              ) : s.pending === i ? (
                <small>Finish pending</small>
              ) : s.passes.includes(i) ? (
                <small>Passed</small>
              ) : null}
            </div>
          );
        })}
      </div>
      <section className="panch-felt" aria-label="Central pile">
        {s.pile > 0 && (
          <div className="panch-card panch-back bluff-pile" aria-hidden="true">
            ✦
          </div>
        )}
        <p>{s.pile} cards in the pile</p>
        {s.latest && (
          <p>
            <strong>{name(s.latest.seat)}</strong> declared{' '}
            {claim(s.latest.count, s.latest.rank)}
          </p>
        )}
        {s.phase === 'play' && (
          <p role="status">
            {name(s.activeSeat)} to play{s.latest ? '' : ' a fresh pile'}
          </p>
        )}
        {active && s.latest && (
          <div className="actions bluff-table-actions">
            <button
              className="button outline"
              disabled={busy}
              onClick={() => submit({ type: 'pass' })}
            >
              Pass
            </button>
            {s.latest.seat !== s.activeSeat && (
              <button
                className="button primary"
                disabled={busy}
                onClick={() => submit({ type: 'challenge' })}
              >
                Call Bluff
              </button>
            )}
          </div>
        )}
      </section>
      {selection && s.latest && (
        <section
          className="form-panel bluff-reveal"
          aria-label="Challenge selection"
        >
          <h3>{name(selection.challenger)} called Bluff</h3>
          <p>
            {name(s.latest.seat)} declared{' '}
            {claim(s.latest.count, s.latest.rank)}. {s.pile} cards in the pile.
          </p>
          {s.active === viewer && mine?.challengeTokens?.length ? (
            <ChallengeSelection
              key={selection.id}
              tokens={mine.challengeTokens}
              busy={busy}
              choose={(token) =>
                submit({
                  type: 'select_challenge_card',
                  challengeId: selection.id,
                  token,
                })
              }
            />
          ) : (
            <p role="status">
              {name(selection.challenger)} is selecting a card to reveal.
            </p>
          )}
        </section>
      )}
      {outcome && (
        <section
          className="form-panel bluff-reveal"
          aria-label="Challenge result"
        >
          <h3>
            {'matched' in outcome
              ? outcome.matched
                ? 'Selected card matched — challenge failed'
                : 'Selected card did not match — challenge successful'
              : outcome.truthful
                ? 'Truthful declaration'
                : 'Bluff caught'}
          </h3>
          <p>
            {name(outcome.challenger)} challenged{' '}
            {name(outcome.declaration.seat)}’s{' '}
            {claim(outcome.declaration.count, outcome.declaration.rank)}.
          </p>
          <div className="panch-hand bluff-hand">
            {Array.from({ length: outcome.declaration.count }, (_, i) => {
              const chosen =
                'selected' in outcome && outcome.position === i + 1;
              const shown =
                outcome.cards?.[i] ?? (chosen ? outcome.selected : undefined);
              return shown ? (
                <motion.div
                  key={i}
                  className="panch-card"
                  role="img"
                  aria-label={
                    chosen ? 'Selected card: ' + label(shown) : label(shown)
                  }
                  initial={reduced ? false : { rotateY: 90 }}
                  animate={{ rotateY: 0 }}
                  transition={{
                    delay:
                      !reduced && 'selected' in outcome && !chosen ? 0.2 : 0,
                  }}
                >
                  <Face card={shown} />
                </motion.div>
              ) : (
                <div
                  key={i}
                  className="panch-card panch-back"
                  aria-label={'Card ' + (i + 1) + ' remains face down'}
                  role="img"
                >
                  ✦
                </div>
              );
            })}
          </div>
          <div className="bluff-pile-transfer" aria-hidden="true">
            <motion.div
              className="panch-card panch-back"
              initial={reduced ? false : { x: 0, y: 0, opacity: 1 }}
              animate={
                reduced
                  ? { opacity: 1 }
                  : {
                      x: outcome.loser === mine?.seat ? 0 : 60,
                      y: outcome.loser === mine?.seat ? 22 : -12,
                      opacity: 0.35,
                    }
              }
              transition={{ delay: reduced ? 0 : 0.35, duration: 0.45 }}
            >
              {outcome.collected}
            </motion.div>
          </div>
          <motion.p
            initial={reduced ? false : { opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: reduced ? 0 : 0.25 }}
          >
            {name(outcome.winner)} wins the challenge. {name(outcome.loser)}{' '}
            collects {outcome.collected} cards.
          </motion.p>
          <p>
            {outcome.next === null
              ? 'Final rankings are ready.'
              : name(outcome.next) + ' starts the next pile.'}
          </p>
        </section>
      )}
      {mine && (
        <Hand
          key={s.games + ':' + String(active) + ':' + mine.hand.length}
          hand={mine.hand}
          playing={active}
          busy={busy}
          latest={s.latest?.rank ?? null}
          submit={submit}
        />
      )}
      {result && (
        <section aria-label="Final rankings" className="bluff-results">
          <h3>{name(result.seats[0].seat)} wins</h3>
          <p>
            {Math.floor(result.duration / 60000)}m{' '}
            {Math.floor(result.duration / 1000) % 60}s
          </p>
          <ol>
            {result.seats.map((row) => {
              const p = players.find((p) => p.seat === row.seat + 1);
              const total = s.seats[row.seat].total;
              return (
                <li key={row.seat}>
                  <details>
                    <summary>
                      {name(row.seat)}
                      {p?.botDifficulty ? ' · Bot' : ''} · {row.remaining} cards
                      left
                    </summary>
                    <p>
                      {row.stats.played} cards played · {row.stats.declarations}{' '}
                      declarations · {row.stats.truthful} truthful ·{' '}
                      {row.stats.bluffs} bluffs
                    </p>
                    <p>
                      {row.stats.successful} successful / {row.stats.failed}{' '}
                      caught ·{' '}
                      {percent(
                        row.stats.successful,
                        row.stats.successful + row.stats.failed,
                      )}{' '}
                      bluff success
                    </p>
                    <p>
                      {row.stats.challenges} challenges · {row.stats.correct}{' '}
                      correct · {row.stats.incorrect} incorrect ·{' '}
                      {percent(row.stats.correct, row.stats.challenges)}{' '}
                      accuracy
                    </p>
                    <p>
                      {row.stats.passes} passes · {row.stats.collected}{' '}
                      collected · largest pile {row.stats.largest}
                    </p>
                    <p>
                      Session: {total.games} played · {total.wins} won ·{' '}
                      {percent(total.wins, total.games)} win rate
                    </p>
                    <p>
                      {total.played} played · {total.declarations} declarations
                      ({total.truthful} truthful, {total.bluffs} bluffs) ·{' '}
                      {total.successful} successful, {total.failed} caught
                    </p>
                    <p>
                      {total.challenges} challenges ·{' '}
                      {percent(total.correct, total.challenges)} accuracy ·{' '}
                      {total.passes} passes · {total.collected} collected ·
                      largest {total.largest}
                    </p>
                  </details>
                </li>
              );
            })}
          </ol>
          {s.phase === 'vote' && (
            <>
              <p role="status">
                {s.votes.length}/{s.seats.length} ready to replay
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
                  End Session
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {!result && (
        <details>
          <summary>Table statistics</summary>
          <ul className="bluff-history">
            {s.seats.map(({ stats, total }, seat) => (
              <li key={seat}>
                <strong>{name(seat)}</strong> · {stats.played} cards played ·{' '}
                {stats.challenges} challenges · {stats.correct} correct ·{' '}
                {stats.passes} passes · {stats.collected} collected
                {total.games > 0 && (
                  <small>
                    {' '}
                    · {total.wins}/{total.games} games won this session
                  </small>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <details>
        <summary>Recent action history</summary>
        <ol className="bluff-history">
          {s.history.map((event, i) => (
            <li key={i}>
              {event.type === 'play'
                ? name(event.seat) +
                  ' declared ' +
                  claim(event.count, event.rank)
                : event.type === 'pass'
                  ? name(event.seat) + ' passed'
                  : event.type === 'discard'
                    ? event.count + ' cards discarded face down'
                    : event.type === 'challenge_called'
                      ? name(event.challenger) +
                        ' called Bluff on ' +
                        name(event.declaration.seat)
                      : 'selected' in event
                        ? name(event.challenger) +
                          ' selected Card ' +
                          event.position +
                          ' · ' +
                          label(event.selected) +
                          ' · ' +
                          (event.matched
                            ? 'matched, challenge failed'
                            : 'did not match, challenge successful') +
                          (event.cards
                            ? ' · ' +
                              event.cards
                                .map((c) => c.rank + suitSymbols[c.suit])
                                .join(' ')
                            : '') +
                          ' · ' +
                          name(event.loser) +
                          ' collected ' +
                          event.collected
                        : name(event.challenger) +
                          ' challenged ' +
                          name(event.declaration.seat) +
                          ' · ' +
                          (event.truthful ? 'truthful' : 'bluff caught') +
                          ' · ' +
                          event.cards
                            .map((c) => c.rank + suitSymbols[c.suit])
                            .join(' ') +
                          ' · ' +
                          name(event.loser) +
                          ' collected ' +
                          event.collected}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
