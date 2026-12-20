'use client';
import { Bot, Check } from 'lucide-react';
import type { Difficulty } from '@/core/bots/config';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { reactionEmoji } from '@/core/multiplayer/contracts';
import { Avatar } from '@/components/ui/controls';
import { cards, suits, ranks, effectiveSuit } from './rules';
import type { PublicState, PrivateState } from './definition';
import './table.css';

import { cardFace as face, suitSymbols as symbols } from '../trick-card';
const signed = (n: number) => (n > 0 ? '+' + n : String(n));
const rules = [
  'Three players receive ten cards each from a 30-card deck. Hearts and spades include 7 through ace. Clubs and diamonds include 8 through ace.',
  'Targets are 5, 3 and 2. Play cycles 5 → 3 → 2. The player with target 5 chooses trump and leads each round. The winner leads the next trick.',
  '7♥ outranks 7♠. Both belong to the selected trump suit. Ordinary ranks descend from ace to 8.',
  'Follow the leading effective suit when possible, including trump if it was led. If you have none of the led suit, play any card. There is no obligation to beat a card.',
  'Highest trump wins. Without trump, highest card in the leading suit wins. Cards from other suits cannot win.',
  'Score tricks won minus target. Everyone must continue to start another round. One End Game vote finalizes scores. Equal highest totals share the win.',
  'Next round targets rotate 5 → 3 → 2 → 5. After trump selection, surplus players fetch from deficit players in the new 5 → 3 → 2 order. Each fetcher finishes before the next.',
  'A fetched non-trump can be returned or swapped for any card. A fetched trump requires a trump return. If you have no other trump, return the fetched card and use one exchange.',
];
export function PanchTable({
  publicState,
  privateState,
  busy,
  submit,
  players,
  reaction,
  react,
}: {
  publicState: unknown;
  privateState: unknown;
  busy: boolean;
  submit: (a: unknown) => void;
  players: {
    id: string;
    name: string;
    avatar: string | null;
    avatarStyle?: string;
    online?: boolean;
    botDifficulty?: Difficulty | null;
    takeover?: boolean;
  }[];
  reaction?: { player: string; emoji: string };
  react?: (emoji: (typeof reactionEmoji)[number]) => void;
}) {
  const s = publicState as PublicState,
    mine = (privateState ?? {
      id: '',
      hand: [],
      legal: [],
      tokens: [],
      fetched: null,
      returns: [],
    }) as PrivateState;
  const [selection, setSelection] = useState('');
  const [clock, setClock] = useState(Date.now);
  const [muted, setMuted] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const playTone = useCallback((frequency: number) => {
    const context = audio.current;
    if (!context || context.state !== 'running') return;
    const oscillator = context.createOscillator(),
      volume = context.createGain();
    const at = context.currentTime;
    volume.gain.setValueAtTime(0.045, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
    oscillator.frequency.value = frequency;
    oscillator.connect(volume);
    volume.connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.18);
    oscillator.onended = () => {
      oscillator.disconnect();
      volume.disconnect();
    };
  }, []);
  const unlockSound = () => {
    if (typeof AudioContext === 'undefined') return;
    audio.current ??= new AudioContext();
    void audio.current
      .resume()
      .then(() => playTone(500))
      .catch(() => {});
  };
  const reduced = useReducedMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const picked = selection.startsWith(
    s.round + ':' + s.phase + ':' + s.count + ':',
  )
    ? selection.split(':').at(-1)
    : undefined;
  const select = (value: string) => {
    if (!muted) {
      if (!audio.current) unlockSound();
      else playTone(335);
    }
    setSelection(s.round + ':' + s.phase + ':' + s.count + ':' + value);
  };
  const name = (id: string) =>
    players.find((p) => p.id === id)?.name ?? 'Departed player';
  const send = (action: unknown) => {
    setSelection('');
    submit(action);
  };
  useEffect(() => {
    const timer = setTimeout(() => {
      setMuted(window.localStorage.getItem('panch-sound') !== 'on');
      setFullscreen(document.fullscreenEnabled);
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const soundKey = [
    s.round,
    s.phase,
    s.count,
    s.trick.length,
    s.remaining,
    reaction?.player,
    reaction?.emoji,
  ].join(':');
  const heard = useRef(soundKey);
  useEffect(() => {
    if (heard.current === soundKey) return;
    heard.current = soundKey;
    if (!muted)
      playTone(
        s.phase === 'complete'
          ? 760
          : s.phase === 'vote'
            ? 620
            : s.phase === 'return'
              ? 530
              : s.phase === 'trump'
                ? 460
                : s.trick.length
                  ? 370
                  : 540,
      );
  }, [soundKey, s.phase, s.trick.length, muted, playTone]);
  useEffect(
    () => () => {
      if (audio.current) void audio.current.close();
      audio.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!s.resolved) return;
    const until = s.resolved.resolvedAt + 950;
    const deadline = setTimeout(
      () => setClock(Date.now()),
      Math.max(0, until - Date.now()),
    );
    return () => clearTimeout(deadline);
  }, [s.resolved]);
  const resolved =
    !reduced &&
    s.resolved &&
    s.trick.length === 0 &&
    clock < s.resolved.resolvedAt + 950
      ? s.resolved
      : null;
  const absent = s.players.some(
    (p) => !players.some((member) => member.id === p.id),
  );
  const rank = (id: string) =>
    id === 'HEARTS_7'
      ? 9
      : id === 'SPADES_7'
        ? 8
        : ranks.findIndex((r) => r === cards.get(id)?.rank);
  const hand = [...mine.hand].sort((a, b) => {
    if (!s.trump) return a.localeCompare(b);
    return (
      String(effectiveSuit(a, s.trump)).localeCompare(
        String(effectiveSuit(b, s.trump)),
      ) || rank(b) - rank(a)
    );
  });
  const playable =
    s.phase === 'return'
      ? mine.returns
      : s.phase === 'play' && s.active === mine.id
        ? mine.legal
        : [];
  const activePlayer = players.find((player) => player.id === s.active);
  const thinking = Boolean(
    activePlayer?.botDifficulty || activePlayer?.takeover,
  );
  const final = s.phase === 'complete' || s.phase === 'abandoned';
  return (
    <div className="panch" ref={surface}>
      <header>
        <div>
          <p className="eyebrow">DO TEEN PANCH · 2–3–5</p>
          <h2>Round {s.round}</h2>
        </div>
        <div className="actions">
          <button
            className="button outline compact"
            onClick={() => dialog.current?.showModal()}
          >
            Rules
          </button>
          <button
            className="button outline compact"
            aria-pressed={!muted}
            onClick={() => {
              window.localStorage.setItem('panch-sound', muted ? 'on' : 'off');
              if (muted) unlockSound();
              setMuted(!muted);
            }}
          >
            Sound {muted ? 'off' : 'on'}
          </button>
          {fullscreen && (
            <button
              className="button outline compact"
              onClick={() => {
                void (
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : surface.current?.requestFullscreen()
                )?.catch(() => {});
              }}
            >
              Fullscreen
            </button>
          )}
        </div>
      </header>
      <dialog ref={dialog} className="form-panel">
        <h2>How to play</h2>
        <ol>
          {rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
        <form method="dialog">
          <button className="button primary">Close Rules</button>
        </form>
      </dialog>
      <div className="panch-seats">
        {s.players.map((p) => (
          <div
            key={p.id}
            data-active={!final && (resolved?.winner ?? s.active) === p.id}
          >
            {players.find((member) => member.id === p.id)?.botDifficulty ? (
              <span className="avatar">
                <Bot size={20} />
              </span>
            ) : (
              <Avatar
                name={name(p.id)}
                style={players.find((x) => x.id === p.id)?.avatarStyle}
              />
            )}
            <strong>
              {reaction?.player === p.id && (
                <span aria-live="polite">{reaction.emoji} </span>
              )}
              {name(p.id)}
              {p.id === mine.id ? ' (you)' : ''}
            </strong>
            <span>
              Target {p.target} · {p.remaining} cards{' '}
              {players.find((m) => m.id === p.id)?.takeover
                ? ' · Bot takeover'
                : players.find((m) => m.id === p.id)?.botDifficulty
                  ? ' · Bot ' +
                    players.find((m) => m.id === p.id)?.botDifficulty
                  : players.find((m) => m.id === p.id)?.online === false
                    ? ' · Offline'
                    : ''}
            </span>
          </div>
        ))}
      </div>
      <div className="panch-felt">
        <div>
          Tricks {s.count}/10{' '}
          {s.trump && (
            <>
              {' '}
              · Trump {symbols[s.trump]} {s.trump}
            </>
          )}
        </div>
        <div className="panch-trick">
          {(resolved?.plays ?? s.trick).map((p) => (
            <motion.div
              key={p.card}
              initial={reduced ? false : { y: 14, opacity: 0 }}
              animate={
                resolved
                  ? {
                      y: [0, 0, -24],
                      x: [
                        0,
                        0,
                        (s.players.findIndex(
                          (player) => player.id === resolved.winner,
                        ) -
                          1) *
                          64,
                      ],
                      opacity: [1, 1, 0],
                    }
                  : { y: 0, opacity: 1 }
              }
              transition={{ duration: resolved ? 0.85 : 0.22 }}
            >
              <div
                className="panch-card"
                data-winning={resolved?.winner === p.player}
              >
                {face(p.card)}
              </div>
              <small>{name(p.player)}</small>
            </motion.div>
          ))}
        </div>
        <p aria-live="polite">
          {s.phase === 'trump'
            ? name(s.active) + ' is choosing trump'
            : s.phase === 'fetch' || s.phase === 'return'
              ? name(s.active) +
                ' is exchanging with ' +
                name(s.exchange!.from) +
                ' · ' +
                s.remaining +
                ' remaining'
              : s.phase === 'play'
                ? name(s.active) + (thinking ? ' is thinking…' : ' to play')
                : s.phase === 'vote'
                  ? 'Round complete'
                  : s.phase === 'abandoned'
                    ? 'Game abandoned'
                    : 'Final results'}
        </p>
        {!thinking && activePlayer?.online === false && !final && (
          <p>Waiting for your mate to reconnect…</p>
        )}
        {s.phase === 'play' && s.resolved && (
          <small>
            {name(s.resolved.winner)} won trick {s.count}
          </small>
        )}
      </div>
      {absent && !final && (
        <button
          className="button outline"
          disabled={busy}
          onClick={() => send({ type: 'end_game' })}
        >
          Close abandoned game
        </button>
      )}
      {!absent && s.phase === 'trump' && s.active === mine.id && (
        <div className="actions" aria-label="Trump selection">
          {suits.map((suit) => (
            <button
              key={suit}
              className="button outline compact panch-trump-choice"
              aria-pressed={picked === suit}
              disabled={busy}
              onClick={() => select(suit)}
            >
              {symbols[suit]} {suit}
              <Check size={16} aria-hidden="true" />
            </button>
          ))}
          <button
            className="button primary"
            disabled={!picked || busy}
            onClick={() => send({ type: 'select_trump', suit: picked })}
          >
            Confirm Trump
          </button>
        </div>
      )}
      {!absent && mine.tokens.length > 0 && (
        <div className="panch-hand" aria-label="Face-down exchange cards">
          {mine.tokens.map((token, i) => (
            <button
              key={token}
              className="panch-card panch-back"
              aria-label={'Fetch card ' + (i + 1)}
              disabled={busy}
              onClick={() => send({ type: 'fetch_card', token })}
            >
              ✦
            </button>
          ))}
        </div>
      )}
      {mine.fetched && (
        <div className="actions">
          <strong>Fetched</strong>
          <button
            className="panch-card"
            data-card-action={
              playable.includes(mine.fetched) ? 'return' : undefined
            }
            disabled={busy || absent || !playable.includes(mine.fetched)}
            aria-pressed={picked === mine.fetched}
            onClick={() => select(mine.fetched!)}
          >
            {face(mine.fetched)}
          </button>
          {mine.returns.length === 1 && (
            <p>
              No other trump to return. This card goes back, and one exchange
              opportunity is used.
            </p>
          )}
        </div>
      )}
      {!final && (
        <section aria-label="Your hand">
          {s.phase === 'play' &&
            s.active === mine.id &&
            s.trump &&
            s.trick[0] &&
            (() => {
              const led = effectiveSuit(s.trick[0].card, s.trump);
              if (!led) return null;
              const canFollow = mine.hand.some(
                (card) => effectiveSuit(card, s.trump!) === led,
              );
              return (
                <p className="fineprint" role="status">
                  {canFollow
                    ? led === s.trump
                      ? 'Trump was led. Play a trump card. Both sevens count as trump.'
                      : `Follow ${symbols[led]} ${led}.`
                    : `You have no ${led} to follow. You can play any card.`}
                </p>
              );
            })()}
          <div className="panch-hand">
            {hand.map((card, i) => (
              <motion.button
                className="panch-card"
                type="button"
                key={card}
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: reduced ? 0 : i * 0.025 }}
                aria-label={card.replace('_', ' ')}
                data-card-action={
                  !absent && playable.includes(card)
                    ? s.phase === 'return'
                      ? 'return'
                      : 'play'
                    : undefined
                }
                aria-pressed={picked === card}
                disabled={busy || !playable.includes(card) || absent}
                onClick={() => select(card)}
              >
                {face(card)}
              </motion.button>
            ))}
          </div>
          {playable.length > 0 && (
            <button
              className="button primary"
              disabled={busy || absent || !picked || !playable.includes(picked)}
              onClick={() =>
                send({
                  type: s.phase === 'return' ? 'return_card' : 'play_card',
                  card: picked,
                })
              }
            >
              {s.phase === 'return' ? 'Return Card' : 'Play Card'}
            </button>
          )}
        </section>
      )}
      {react && (
        <div className="actions" aria-label="Reactions">
          {reactionEmoji.map((emoji) => (
            <button
              className="button outline compact"
              key={emoji}
              disabled={busy}
              onClick={() => react(emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      <details open={s.phase === 'vote' || final || undefined}>
        <summary>Scoreboard</summary>
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Target</th>
              <th>Won</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {s.players.map((p) => (
              <tr key={p.id} data-target={p.won >= p.target}>
                <th>{name(p.id)}</th>
                <td>{p.target}</td>
                <td>{p.won}</td>
                <td>{signed(p.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      {s.phase === 'vote' && !absent && (
        <section>
          <h3>{s.votes.length} of 3 ready for another round</h3>
          <ul>
            {s.history.at(-1)?.scores.map((p) => (
              <li key={p.id}>
                {name(p.id)} · {signed(p.difference)}
                {p.difference > 0
                  ? ' · fetch ' + p.difference
                  : p.difference < 0
                    ? ' · owe ' + -p.difference
                    : ''}
              </li>
            ))}
          </ul>
          <div className="actions">
            <button
              className="button primary"
              disabled={busy || s.votes.includes(mine.id)}
              onClick={() => send({ type: 'continue_round' })}
            >
              Continue Playing
            </button>
            <button
              className="button outline"
              disabled={busy}
              onClick={() => send({ type: 'end_game' })}
            >
              End Game
            </button>
          </div>
        </section>
      )}
      {final && (
        <section>
          <h3>
            {s.phase === 'abandoned'
              ? 'Session abandoned'
              : s.winners.length === 3
                ? 'Three-way tie'
                : s.winners.map(name).join(' & ') +
                  (s.winners.length === 1 ? ' wins' : ' share the win')}
          </h3>
          <p>{s.history.length} completed rounds</p>
          {s.history.map((h) => (
            <p key={h.round}>
              Round {h.round} ·{' '}
              {h.scores
                .map((p) => name(p.id) + ' ' + signed(p.difference))
                .join(' · ')}
            </p>
          ))}
          <Link href="/games" className="text-link">
            Back to Games
          </Link>
        </section>
      )}
    </div>
  );
}
