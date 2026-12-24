'use client';
import { RoomChat } from './room-chat';
import { FriendsButton } from '@/components/friends/friends';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Gamepad2,
  Link2,
  LogOut,
  Plus,
  Share2,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  type Snapshot,
  type Command,
  canStart,
  reactionEmoji,
} from '@/core/multiplayer/contracts';
import { requestJson } from '@/core/multiplayer/http-client';
import { useRoom } from '@/core/multiplayer/use-room';
import { messageFor, RoomIssue } from '@/components/feedback/state';
import { Avatar } from '@/components/ui/controls';
import { GameArt } from '@/components/games/art';
import { hasSeatReplacement, hasCardBots, type Game } from '@/games/catalogue';
import { botSettings } from '@/core/bots/config';
import { AddBot, ManageBot } from './bot-controls';
import { TableFeedback } from './table-feedback';
import { SeatReplacement } from './seat-replacement';
import { SessionTable } from '@/games/session-views';

function RoomOptions({
  playing,
  children,
}: {
  playing: boolean;
  children: ReactNode;
}) {
  return playing ? (
    <details>
      <summary>Room options</summary>
      {children}
    </details>
  ) : (
    <section aria-labelledby="room-invite-heading">
      <h2 id="room-invite-heading" className="room-invite-heading">
        <Users size={19} aria-hidden="true" /> Invite your mates
      </h2>
      {children}
    </section>
  );
}

export function LiveRoom({
  initial,
  view,
  game,
  invite,
}: {
  initial: Snapshot;
  view: 'lobby' | 'play';
  game: Game;
  invite: string;
}) {
  const router = useRouter();
  const { room, connection, issue, notice, now, refresh, reaction } =
    useRoom(initial);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [showLink, setShowLink] = useState(false);
  const pending = useRef(false);
  const action = useRef<{
    actionId: string;
    sessionId: string;
    key: string;
  } | null>(null);
  const base = '/room/' + room.roomCode;
  const me = room.players.find((player) => player.id === room.me);
  const host = room.hostId === room.me;
  useEffect(() => {
    if ((view === 'lobby') === (room.status === 'playing'))
      router.replace(base + (room.status === 'playing' ? '/play' : '/lobby'));
  }, [base, room.status, router, view]);
  const command = useCallback(
    async (input: Command) => {
      if (pending.current) return;
      pending.current = true;
      setBusy(input.op);
      setError('');
      try {
        const response = await requestJson<{ code: string }>(
          '/api/rooms/' + room.roomCode,
          input,
        );
        if (input.op === 'action' && response.code !== 'UNAVAILABLE')
          action.current = null;
        if (
          response.code === 'OK' &&
          (input.op === 'leave' ||
            (input.op === 'action' &&
              (input.action as { type?: string } | null)?.type === 'end_game'))
        ) {
          router.replace('/games');
          return;
        }
        if (response.code === 'OK' && input.op === 'start') {
          router.replace(base + '/play');
          return;
        }
        if (response.code === 'OK' && input.op === 'end') {
          router.replace(base + '/lobby');
          return;
        }
        if (response.code !== 'OK') setError(messageFor(response.code));
        if (response.code === 'OK' && input.op === 'bluff_invite')
          setStatus('Replacement authorized. Share the room link.');
        if (input.op !== 'react') refresh();
      } catch {
        setError(messageFor('UNAVAILABLE'));
      } finally {
        pending.current = false;
        setBusy('');
      }
    },
    [base, refresh, room.roomCode, router],
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite);
      setStatus('Invitation link copied.');
    } catch {
      setShowLink(true);
      setStatus('Select the invitation link to copy it.');
    }
  }
  async function share() {
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      await navigator.share({
        title: room.name,
        text: 'Join my PlayMates room',
        url: invite,
      });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        await copy();
    }
  }
  const playing = view === 'play' ? room.session : null;
  const sessionId = playing?.id;
  const version = playing?.version;
  const onLobby = useCallback(() => {
    if (sessionId) void command({ op: 'end', sessionId });
  }, [command, sessionId]);
  const onLeave = useCallback(() => void command({ op: 'leave' }), [command]);
  const submit = useCallback(
    (payload: unknown) => {
      if (!sessionId) return;
      const key = JSON.stringify([version, payload]);
      if (action.current?.sessionId !== sessionId || action.current.key !== key)
        action.current = { sessionId, actionId: crypto.randomUUID(), key };
      void command({
        op: 'action',
        sessionId,
        actionId: action.current.actionId,
        expectedVersion: hasCardBots(game.slug) ? version : undefined,
        action: payload,
      });
    },
    [command, game.slug, sessionId, version],
  );
  if (issue) return <RoomIssue code={issue} roomCode={room.roomCode} />;

  return (
    <div
      className={
        playing
          ? 'wrap section room-play-screen' + (me ? ' room-with-reactions' : '')
          : 'wrap section'
      }
    >
      <div
        className={playing ? 'section-top room-play-heading' : 'section-top'}
      >
        <div>
          {!playing && (
            <div className="eyebrow accent">
              <Gamepad2 size={17} /> PRIVATE LOBBY
            </div>
          )}
          <h1>{room.name}</h1>
          {!playing && <p className="lede">{game.name}</p>}
        </div>
        <div className="connection" data-connected={connection === 'live'}>
          {connection === 'live' ? <Wifi size={16} /> : <WifiOff size={16} />}
          <span>
            {
              {
                live: 'Connected',
                connecting: 'Connecting…',
                reconnecting: 'Reconnecting…',
                offline: 'Offline',
              }[connection]
            }
          </span>
          {connection !== 'live' && (
            <button className="text-link" onClick={refresh}>
              Retry
            </button>
          )}
          {playing && me && <RoomChat key={playing.id} code={room.roomCode} />}
        </div>
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <div
        className={playing ? 'room-play-layout' : 'room-grid'}
        role={playing ? 'region' : undefined}
        aria-label={playing ? 'Game workspace' : undefined}
        tabIndex={playing ? 0 : undefined}
      >
        <div>
          {playing ? (
            <section
              className="form-panel counter-panel game-surface"
              data-game={game.slug}
            >
              <TableFeedback
                key={playing.id}
                state={playing.publicState}
                version={playing.version}
                viewer={room.me}
                name={(id) =>
                  room.players.find((player) => player.id === id)?.name
                }
              />
              <SessionTable
                slug={game.slug}
                viewer={room.me}
                sessionId={playing.id}
                host={host}
                roomCode={room.roomCode}
                onLobby={onLobby}
                onLeave={onLeave}
                publicState={playing.publicState}
                privateState={playing.privateState}
                players={room.players.map(
                  ({
                    id,
                    seat,
                    name,
                    avatar,
                    avatarStyle,
                    botDifficulty,
                    lastSeen,
                  }) => ({
                    id,
                    seat,
                    name,
                    avatar,
                    avatarStyle,
                    botDifficulty,
                    takeover:
                      hasCardBots(game.slug) &&
                      !botDifficulty &&
                      now - Date.parse(lastSeen) >= botSettings.takeoverMs,
                    online: now - Date.parse(lastSeen) < 70000,
                  }),
                )}
                busy={Boolean(busy)}
                submit={submit}
              />
              {game.slug === 'mendikot' &&
                (playing.publicState as { phase?: string })?.phase ===
                  'vote' && (
                  <section className="form-stack" aria-label="Round seats">
                    <h3>Seats for the next round</h3>
                    <ul>
                      {Array.from({ length: room.capacity }, (_, index) => (
                        <li key={index}>
                          Seat {index + 1} · Team {index % 2 ? 'B' : 'A'} ·{' '}
                          {room.players.find((p) => p.seat === index + 1)
                            ?.name ?? 'Vacant'}
                        </li>
                      ))}
                    </ul>
                    {room.players.length < room.capacity && (
                      <p>
                        Share the room invitation with a replacement player.
                      </p>
                    )}
                    {host && room.players.length < room.capacity && (
                      <AddBot
                        busy={Boolean(busy)}
                        submit={(input) => void command(input)}
                      />
                    )}
                  </section>
                )}
              {host &&
                (!hasCardBots(game.slug) ||
                  ['complete', 'abandoned'].includes(
                    (playing.publicState as { phase?: string })?.phase ?? '',
                  )) && (
                  <button
                    className="button outline"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      void command({ op: 'end', sessionId: playing.id })
                    }
                  >
                    {hasCardBots(game.slug)
                      ? 'Return to Lobby to Play Again'
                      : 'Return to Lobby'}
                  </button>
                )}
            </section>
          ) : (
            <section className="form-panel lobby-panel">
              <div className="section-top">
                <h2>Your table</h2>
                <span className="game-meta">
                  <Users size={18} /> {room.players.length}/{room.capacity}{' '}
                  players
                </span>
              </div>
              <ul className="players">
                {Array.from({ length: room.capacity }, (_, index) => {
                  const player = room.players.find(
                    (item) => item.seat === index + 1,
                  );
                  if (!player)
                    return (
                      <li className="empty-seat" key={index}>
                        <span className="avatar">
                          <Plus size={20} />
                        </span>
                        <span>
                          {game.slug === 'mendikot'
                            ? 'Seat ' +
                              (index + 1) +
                              ' · Team ' +
                              (index % 2 ? 'B' : 'A')
                            : 'Waiting for a mate…'}
                        </span>
                        {game.slug === 'mendikot' && (
                          <button
                            className="button outline compact"
                            disabled={Boolean(busy)}
                            onClick={() =>
                              void command({
                                op: 'select_seat',
                                seat: index + 1,
                              })
                            }
                          >
                            Take Seat {index + 1}
                          </button>
                        )}
                      </li>
                    );
                  const online =
                    now - new Date(player.lastSeen).getTime() < 70000;
                  return (
                    <li className="player-row" key={index}>
                      {player.botDifficulty ? (
                        <span className="avatar">
                          <Bot size={20} />
                        </span>
                      ) : (
                        <Avatar name={player.name} style={player.avatarStyle} />
                      )}
                      <div className="player-identity">
                        <strong>
                          {player.name}
                          {game.slug === 'mendikot' &&
                            ' · Team ' + (index % 2 ? 'B' : 'A')}
                          {player.id === room.me ? ' (you)' : ''}
                        </strong>
                        <span className="player-status">
                          <i data-online={online} />
                          {player.botDifficulty
                            ? 'Bot · ' + player.botDifficulty
                            : online
                              ? 'Online'
                              : 'Offline'}
                        </span>
                      </div>
                      {player.id === room.hostId && (
                        <span className="host-tag">
                          <Crown size={15} /> Host
                        </span>
                      )}
                      <span
                        className={player.ready ? 'ready-tag' : 'not-ready'}
                      >
                        {player.ready ? (
                          <>
                            <Check size={14} /> Ready
                          </>
                        ) : (
                          'Not ready'
                        )}
                      </span>
                      {host && player.botDifficulty && (
                        <ManageBot
                          player={player}
                          busy={Boolean(busy)}
                          submit={(input) => void command(input)}
                        />
                      )}
                      {host &&
                        !player.botDifficulty &&
                        player.id !== room.me && (
                          <button
                            className="icon-button"
                            title={'Remove ' + player.name}
                            aria-label={'Remove ' + player.name}
                            disabled={Boolean(busy)}
                            onClick={() => {
                              if (
                                window.confirm(
                                  'Remove ' + player.name + ' from this room?',
                                )
                              )
                                void command({
                                  op: 'remove',
                                  target: player.id,
                                });
                            }}
                          >
                            <UserMinus size={17} />
                          </button>
                        )}
                    </li>
                  );
                })}
              </ul>
              {game.slug === 'poker' && (
                <p>
                  Starting playpoints {String(room.configuration.points)} · 100
                  to call before the flop
                </p>
              )}
              {host &&
                hasCardBots(game.slug) &&
                room.configuration.bots !== false &&
                room.players.length < room.capacity && (
                  <AddBot
                    busy={Boolean(busy)}
                    submit={(input) => void command(input)}
                  />
                )}
              <p role="status" className="room-notice">
                {notice}
              </p>
              <div className="actions">
                {me && (
                  <button
                    className="button outline"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      void command({ op: 'ready', ready: !me.ready })
                    }
                  >
                    {me.ready ? 'Mark Not Ready' : 'Ready Up'}
                  </button>
                )}
                {host && (
                  <button
                    className="button primary"
                    disabled={Boolean(busy) || !canStart(room)}
                    onClick={() => void command({ op: 'start' })}
                  >
                    {busy === 'start' ? 'Starting…' : 'Start Game'}
                  </button>
                )}
              </div>
              {host && !canStart(room) && (
                <p className="fineprint">
                  Start with{' '}
                  {hasSeatReplacement(game.slug)
                    ? room.capacity
                    : 'at least ' + room.minimum}{' '}
                  players when everyone is ready.
                </p>
              )}
            </section>
          )}
        </div>
        <aside className="form-panel room-side">
          {!playing && <GameArt art={game.art} />}
          <RoomOptions playing={Boolean(playing)}>
            {!playing && me && <FriendsButton roomCode={room.roomCode} />}
            {host &&
              playing &&
              (hasSeatReplacement(game.slug) || game.slug === 'poker') && (
                <SeatReplacement
                  room={room}
                  now={now}
                  busy={Boolean(busy)}
                  submit={(input) => void command(input)}
                />
              )}
            {game.slug === 'poker' &&
              room.configuration.spectators !== false && (
                <Link className="text-link" href={base + '?watch=1'}>
                  Open spectator link
                </Link>
              )}
            {host &&
              playing &&
              game.slug === 'poker' &&
              room.configuration.bots !== false &&
              room.players.length < room.capacity && (
                <AddBot
                  busy={Boolean(busy)}
                  submit={(input) => void command(input)}
                />
              )}
            <div className="room-code">
              <span>ROOM CODE</span>
              <strong>{room.roomCode}</strong>
            </div>
            <div className="actions">
              <button
                className="button outline compact"
                onClick={() => void copy()}
              >
                <Copy size={16} /> Copy Link
              </button>
              <button
                className="button outline compact"
                onClick={() => void share()}
              >
                <Share2 size={16} /> Share
              </button>
            </div>
            {showLink && (
              <label className="share-fallback">
                <Link2 size={17} />
                <input
                  aria-label="Invitation link"
                  value={invite}
                  readOnly
                  onFocus={(event) => event.target.select()}
                />
              </label>
            )}
            <p className="fineprint" role="status">
              {status}
            </p>
            <button
              className="text-link leave"
              disabled={Boolean(busy)}
              onClick={() => void command({ op: 'leave' })}
            >
              <LogOut size={17} /> Leave Room
            </button>
          </RoomOptions>
        </aside>
      </div>
      {playing && (
        <div className={me ? 'room-reactions' : undefined}>
          <span role="status" className="room-reaction-message">
            {reaction && (
              <>
                {room.players.find((player) => player.id === reaction.player)
                  ?.name ?? 'Player'}{' '}
                {reaction.emoji}
              </>
            )}
          </span>
          {me && (
            <div
              className="room-emoji-tray"
              role="group"
              aria-label="Reactions"
            >
              {reactionEmoji.map((emoji, index) => (
                <button
                  type="button"
                  key={emoji}
                  disabled={Boolean(busy)}
                  aria-label={
                    [
                      'Laugh',
                      'Cool',
                      'Surprised',
                      'Applause',
                      'Fire',
                      'Crying',
                      'Thinking',
                      'Celebrate',
                    ][index]
                  }
                  onClick={() => void command({ op: 'react', emoji })}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
