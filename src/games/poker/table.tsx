'use client';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/ui/controls';
import { requestJson } from '@/core/multiplayer/http-client';
import type { ViewProps } from '../session-views';
import { suitSymbols } from '../trick-card';
import type { Action, PrivateState, PublicState } from './definition';
import type { Card } from './rules';
import { PokerRules } from './help';
import '../do-teen-panch/table.css';
import './table.css';

const phases = {
  preflop: 'Pre-Flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  result: 'Hand result',
  waiting: 'Waiting for players',
};
type Hand = PublicState['history'][number];

function Face({ card, used = false }: { card?: Card; used?: boolean }) {
  return card ? (
    <span
      className={
        'panch-card poker-card' +
        (['hearts', 'diamonds'].includes(card.suit) ? ' panch-red' : '')
      }
      role="img"
      aria-label={
        card.rank + ' of ' + card.suit + (used ? ', used in best hand' : '')
      }
      data-used={used}
    >
      <span>
        {card.rank}
        <span>{suitSymbols[card.suit]}</span>
      </span>
    </span>
  ) : (
    <span
      className="panch-card panch-back poker-card"
      role="img"
      aria-label="Face-down card"
    >
      ◆
    </span>
  );
}
function Deadline({ until }: { until: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="poker-clock">
      {now === null ? '—' : Math.max(0, Math.ceil((until - now) / 1000)) + 's'}
    </span>
  );
}
function PokerSound({ state, viewer }: { state: PublicState; viewer: string }) {
  const audio = useRef<AudioContext | null>(null);
  const enabled = useRef(false);
  const [sound, setSound] = useState(false);
  const previous = useRef({
    number: state.number,
    phase: state.phase,
    active: state.active,
    pot: state.pot,
  });
  useEffect(() => {
    const last = previous.current;
    previous.current = {
      number: state.number,
      phase: state.phase,
      active: state.active,
      pot: state.pot,
    };
    const context = audio.current;
    if (!enabled.current || !context || context.state !== 'running') return;
    const notes =
      state.phase === 'result' && last.phase !== 'result'
        ? state.history.at(-1)?.showdown
          ? [392, 523, 659]
          : [440, 587]
        : state.number !== last.number || state.phase !== last.phase
          ? [320, 400]
          : state.active === viewer && last.active !== viewer
            ? [660]
            : state.pot > last.pot
              ? [240]
              : [];
    notes.forEach((note, i) => {
      const start = context.currentTime + i * 0.08;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = note;
      gain.gain.setValueAtTime(0.055, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.14);
    });
  }, [state, viewer]);
  useEffect(
    () => () => {
      if (audio.current) void audio.current.close().catch(() => {});
      audio.current = null;
    },
    [],
  );
  return (
    <button
      className="button outline compact"
      aria-pressed={sound}
      onClick={() => {
        if (typeof AudioContext === 'undefined') return;
        if (sound) {
          enabled.current = false;
          setSound(false);
          return;
        }
        audio.current ??= new AudioContext();
        void audio.current
          .resume()
          .then(() => {
            enabled.current = true;
            setSound(true);
          })
          .catch(() => {});
      }}
    >
      {sound ? 'Sound on' : 'Sound off'}
    </button>
  );
}

function HandDetails({
  hand,
  name,
}: {
  hand: Hand;
  name: (seat: number) => string;
}) {
  return (
    <>
      <div className="poker-cards">
        {hand.board.map((card) => (
          <Face key={card.id} card={card} />
        ))}
      </div>
      <p>
        Dealer {name(hand.dealer)} · Small blind {name(hand.small)} · Big blind{' '}
        {name(hand.big)}
      </p>
      {hand.pots.map((pot, i) => (
        <p key={i}>
          {i === 0 ? 'Main pot' : 'Side pot ' + i} ·{' '}
          {pot.amount.toLocaleString()} · {pot.winners.map(name).join(', ')}
        </p>
      ))}
      {!hand.showdown && <p>Uncontested hand</p>}
      {hand.reveals.map((row) => (
        <div key={row.seat}>
          <strong>
            {name(row.seat)} · {row.category}
          </strong>
          <div className="poker-cards">
            {row.hole.map((card) => (
              <Face key={card.id} card={card} />
            ))}
            {row.cards.map((card) => (
              <Face key={'best-' + card.id} card={card} used />
            ))}
          </div>
        </div>
      ))}
      <ul>
        {hand.players.map((row) => (
          <li key={row.seat}>
            {name(row.seat)} · {row.contributed} matched · {row.won} awarded ·{' '}
            {row.refunded} refunded · {row.net > 0 ? '+' : ''}
            {row.net} net
          </li>
        ))}
      </ul>
      <details>
        <summary>Hand actions</summary>
        <ol>
          {hand.events.map((event, i) => (
            <li key={i}>
              {name(event.seat)} · {event.action.replaceAll('_', ' ')}
              {event.amount ? ' · ' + event.amount : ''}
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}
function ActionBar({
  s,
  mine,
  busy,
  act,
}: {
  s: PublicState;
  mine: PrivateState;
  busy: boolean;
  act: (a: Action) => void;
}) {
  const legal = mine.legal!;
  const [choice, setChoice] = useState(String(legal.min));
  const amount = Number(choice);
  const stage = s.seats[mine.seat]?.stage ?? 0;
  const afterCall = legal.cost;
  const setTarget = (extra: number) =>
    setChoice(
      String(
        Math.min(legal.max, Math.max(legal.min, stage + afterCall + extra)),
      ),
    );
  return (
    <div className="poker-actions">
      {(legal.bet || legal.raise) && (
        <div className="poker-raise">
          <label htmlFor="poker-amount">
            {legal.bet ? 'Bet amount' : 'Raise to'}
          </label>
          <input
            id="poker-amount"
            type="number"
            value={choice}
            min={legal.min}
            max={legal.max}
            step={1}
            onChange={(e) => setChoice(e.target.value)}
          />
          <div className="actions">
            <button
              className="button outline compact"
              onClick={() => setChoice(String(legal.min))}
            >
              Minimum
            </button>
            <button
              className="button outline compact"
              onClick={() => setTarget(Math.floor((s.pot + afterCall) / 2))}
            >
              Half pot
            </button>
            <button
              className="button outline compact"
              onClick={() => setTarget(s.pot + afterCall)}
            >
              Pot
            </button>
          </div>
          <small>
            {legal.min}–{legal.max} total ·{' '}
            {Number.isSafeInteger(amount) &&
            amount >= legal.min &&
            amount <= legal.max
              ? amount - stage
              : '—'}{' '}
            added
          </small>
        </div>
      )}
      <div className="actions">
        <button
          className="button outline"
          disabled={busy}
          onClick={() => act({ type: 'fold' })}
        >
          Fold
        </button>
        {legal.check && (
          <button
            className="button primary"
            disabled={busy}
            onClick={() => act({ type: 'check' })}
          >
            Check
          </button>
        )}
        {legal.call && (
          <button
            className="button primary"
            disabled={busy}
            onClick={() => act({ type: 'call' })}
          >
            Call {legal.cost.toLocaleString()}
          </button>
        )}
        {(legal.bet || legal.raise) && (
          <button
            className="button primary"
            disabled={
              busy ||
              !Number.isSafeInteger(amount) ||
              amount < legal.min ||
              amount > legal.max
            }
            onClick={() =>
              act({ type: legal.bet ? 'bet' : 'raise', to: amount })
            }
          >
            {legal.bet ? 'Bet' : 'Raise'}
          </button>
        )}
        {legal.allIn && (
          <button
            className="button outline"
            disabled={busy}
            onClick={() => act({ type: 'all_in' })}
          >
            All-in
          </button>
        )}
      </div>
    </div>
  );
}

export function PokerTable({
  publicState,
  privateState,
  players,
  viewer,
  submit,
  busy,
  host,
  onLobby,
  roomCode,
}: ViewProps) {
  const s = publicState as PublicState;
  const mine = privateState as PrivateState | null;
  const [older, setOlder] = useState<Hand[]>([]);
  const [loading, setLoading] = useState(false);
  const [historyMessage, setHistoryMessage] = useState('');
  const me = players.find((p) => p.id === viewer);
  const isSpectator = !me;
  const name = (i: number) =>
    players.find((p) => p.id === s.seats[i]?.id)?.name ?? 'Seat ' + (i + 1);
  const handName = (hand: Hand, i: number) =>
    hand.players.find((row) => row.seat === i)?.name ?? name(i);
  const turnName = s.activeSeat === null ? null : name(s.activeSeat);
  const hand = s.history.at(-1);
  const history = [...s.history]
    .reverse()
    .concat(
      older.filter(
        (item) => !s.history.some((row) => row.number === item.number),
      ),
    );
  const order = Array.from(
    { length: s.seats.length },
    (_, i) => (i + (me?.seat ?? 0)) % s.seats.length,
  );
  const act = (action: Action) => submit(action);
  async function loadHistory() {
    if (!roomCode || loading) return;
    setLoading(true);
    setHistoryMessage('');
    try {
      const before = history.at(-1)?.number;
      const data = await requestJson<{ code: string; hands: Hand[] }>(
        '/api/rooms/' +
          roomCode +
          '/history' +
          (before ? '?before=' + before : ''),
      );
      if (!data.hands?.length) setHistoryMessage('No older hands.');
      else setOlder((current) => current.concat(data.hands));
    } catch {
      setHistoryMessage('History is unavailable. Try again shortly.');
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="panch poker-table">
      <header>
        <div>
          <h2>No-Limit Texas Hold’em</h2>
          <p>
            Hand {s.number} · {phases[s.phase]}
            {isSpectator ? ' · Spectating' : ''}
          </p>
        </div>
        <div className="actions">
          <PokerSound state={s} viewer={viewer} />
          {s.deadline !== null && (
            <Deadline key={s.deadline} until={s.deadline} />
          )}
        </div>
      </header>
      <details>
        <summary>Rules and hand rankings</summary>
        <PokerRules />
      </details>
      <div className="poker-seats" aria-label="Table seats">
        {order.map((i) => {
          const row = s.seats[i],
            member = players.find((p) => p.seat === i + 1);
          if (!member && !row?.dealt) return null;
          const current = Boolean(row && row.id === member?.id);
          const label =
            current || !row?.dealt
              ? (member?.name ?? 'Seat ' + (i + 1))
              : row.name;
          return (
            <div key={i} data-active={s.activeSeat === i}>
              <Avatar name={label} style={member?.avatarStyle} />
              <strong>
                {label}
                {member?.id === viewer ? ' (you)' : ''}
              </strong>
              <small>
                {member?.botDifficulty
                  ? 'Bot'
                  : member?.online
                    ? 'Online'
                    : 'Offline'}
                {s.dealer === i ? ' · Dealer' : ''}
                {s.small === i ? ' · SB' : ''}
                {s.big === i ? ' · BB' : ''}
              </small>
              <small>
                {row
                  ? row.balance.toLocaleString() +
                    ' available · ' +
                    row.stage.toLocaleString() +
                    ' this stage'
                  : 'Joining next hand'}
              </small>
              {row && (
                <small>
                  {row.folded
                    ? 'Folded'
                    : row.allIn
                      ? 'All-in'
                      : row.sitting
                        ? 'Sitting out'
                        : !row.dealt
                          ? 'Waiting for the next hand'
                          : 'In hand'}
                </small>
              )}
            </div>
          );
        })}
      </div>
      <section className="poker-felt" aria-label="Community cards and pot">
        <div className="poker-cards">
          {[0, 1, 2, 3, 4].map((i) => (
            <Face key={i} card={s.board[i]} />
          ))}
        </div>
        <strong key={s.pot} className="poker-pot">
          {s.pot.toLocaleString()} playpoints in the pot
        </strong>
        {s.potLayers.length > 1 && (
          <p>
            {s.potLayers
              .map(
                (layer, i) =>
                  (i === 0 ? 'Main' : 'Side ' + i) +
                  ' ' +
                  layer.amount.toLocaleString(),
              )
              .join(' · ')}
          </p>
        )}
        <p>
          {s.cfg.small}/{s.cfg.big} blinds · {s.required.toLocaleString()}{' '}
          current contribution
        </p>
        <p role="status">
          {turnName
            ? turnName + ' to act'
            : s.phase === 'waiting'
              ? 'Waiting for two eligible players.'
              : 'Hand complete.'}
        </p>
      </section>
      {!isSpectator && (
        <section aria-label="Your cards and actions">
          <h3>Your hand</h3>
          <div className="poker-cards">
            {mine?.hole.map((card) => (
              <Face card={card} key={card.id} />
            ))}
          </div>
          {mine?.strength && <p>{mine.strength}</p>}
          {mine?.legal && (
            <ActionBar
              key={[s.number, s.phase, s.required, s.activeSeat].join('/')}
              s={s}
              mine={mine}
              busy={busy}
              act={act}
            />
          )}
          <div className="actions">
            {mine?.reveal && (
              <button
                className="button outline"
                disabled={busy}
                onClick={() => act({ type: 'reveal' })}
              >
                Show My Cards
              </button>
            )}
            {mine?.refill && (
              <button
                className="button primary"
                disabled={busy}
                onClick={() => act({ type: 'refill' })}
              >
                Refill to {s.cfg.points.toLocaleString()}
              </button>
            )}
            {mine?.sit && (
              <button
                className="button outline"
                disabled={busy}
                onClick={() => act({ type: 'sit', out: !mine.sitting })}
              >
                {mine.sitting ? 'Return Next Hand' : 'Sit Out Next Hand'}
              </button>
            )}
            {(s.phase === 'result' || s.phase === 'waiting') && host && (
              <button
                className="button outline"
                disabled={busy}
                onClick={onLobby}
              >
                Return to Lobby
              </button>
            )}
          </div>
        </section>
      )}
      {s.phase === 'result' && hand && (
        <section aria-label="Hand result">
          <h3>Hand {hand.number} result</h3>
          <HandDetails hand={hand} name={(i) => handName(hand, i)} />
        </section>
      )}
      <details>
        <summary>Recent actions</summary>
        <ul>
          {s.events.map((event, i) => (
            <li key={i}>
              {name(event.seat)} · {event.action.replaceAll('_', ' ')}
              {event.amount ? ' · ' + event.amount : ''}
            </li>
          ))}
        </ul>
      </details>
      <details>
        <summary>Hand history</summary>
        {history.map((item) => (
          <details key={item.number}>
            <summary>
              Hand {item.number} · {item.showdown ? 'Showdown' : 'Uncontested'}
            </summary>
            <HandDetails hand={item} name={(i) => handName(item, i)} />
          </details>
        ))}
        {roomCode && (
          <button
            className="button outline"
            disabled={loading}
            onClick={() => void loadHistory()}
          >
            Load Older Hands
          </button>
        )}
        {historyMessage && <p role="status">{historyMessage}</p>}
      </details>
    </div>
  );
}
