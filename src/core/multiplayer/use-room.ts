'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { cookieOptions, publishable, url } from '@/lib/supabase/settings';
import { newerSnapshot, reactionEmoji, type Snapshot } from './contracts';
import { botSettings } from '@/core/bots/config';
import { botTurn } from '@/games/do-teen-panch/bot-turn';
import type { PublicState } from '@/games/do-teen-panch/definition';
import { requestJson } from './http-client';

type Connection = 'connecting' | 'live' | 'reconnecting' | 'offline';
const terminalCodes = new Set([
  'ACCESS_DENIED',
  'ROOM_EXPIRED',
  'ROOM_CLOSED',
  'PLAYER_REMOVED',
  'AUTH_REQUIRED',
  'GAME_UNAVAILABLE',
]);
export function useRoom(initial: Snapshot) {
  const [room, setRoom] = useState(initial);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [reaction, setReaction] = useState<{
    player: string;
    emoji: string;
    until: number;
  }>();
  const [issue, setIssue] = useState<string>();
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const latest = useRef(initial);
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);
  useEffect(() => {
    if (!reaction) return;
    const timeout = setTimeout(
      () => setReaction(undefined),
      Math.max(0, reaction.until - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [reaction]);
  const roomId = initial.id,
    code = initial.roomCode;
  useEffect(() => {
    if (!url || !publishable) return;
    const client = createBrowserClient(url, publishable, { cookieOptions });
    let disposed = false,
      subscribed = false,
      pending = false,
      dirty = false,
      stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let heartbeatPending = false;
    const route = '/api/rooms/' + code;
    const channel = client.channel('room:' + roomId, {
      config: { private: true },
    });
    const acceptIssue = (result: string) => {
      if (terminalCodes.has(result)) {
        stopped = true;
        setIssue(result);
        void client.removeChannel(channel);
      }
    };
    async function fetchRoom() {
      if (disposed || stopped || pending) return;
      pending = true;
      try {
        do {
          dirty = false;
          const next = await requestJson<Snapshot | { code: string }>(route);
          if (disposed || stopped) return;
          if (!('players' in next)) {
            acceptIssue(next.code);
            if (!stopped) setConnection('reconnecting');
            return;
          }
          const previous = latest.current;
          if (newerSnapshot(previous, next)) {
            const added = next.players.find(
              (player) => !previous.players.some((old) => old.id === player.id),
            );
            const removed = previous.players.find(
              (player) =>
                !next.players.some((current) => current.id === player.id),
            );
            if (added) setNotice(added.name + ' joined the room.');
            else if (removed) setNotice(removed.name + ' left the room.');
            else if (next.hostId !== previous.hostId)
              setNotice(
                (next.players.find((player) => player.id === next.hostId)
                  ?.name ?? 'A player') + ' is now hosting.',
              );
            latest.current = next;
            setRoom(next);
            setNow(Date.now());
          }
          setConnection(subscribed ? 'live' : 'reconnecting');
        } while (dirty && !disposed && !stopped);
      } catch {
        if (!disposed)
          setConnection(navigator.onLine ? 'reconnecting' : 'offline');
      } finally {
        pending = false;
      }
    }
    function schedule() {
      if (disposed || stopped) return;
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(() => {
        void fetchRoom();
      }, 80);
    }
    async function heartbeat() {
      if (
        disposed ||
        stopped ||
        heartbeatPending ||
        !navigator.onLine ||
        document.visibilityState === 'hidden'
      )
        return;
      heartbeatPending = true;
      try {
        const response = await requestJson<{ code: string }>(route, {
          op: 'heartbeat',
        });
        if (!disposed) {
          acceptIssue(response.code);
          schedule();
        }
      } catch {
        if (!disposed)
          setConnection(navigator.onLine ? 'reconnecting' : 'offline');
      } finally {
        heartbeatPending = false;
      }
    }
    function online() {
      setConnection('reconnecting');
      schedule();
      void heartbeat();
    }
    function offline() {
      setConnection('offline');
    }
    function visible() {
      if (document.visibilityState === 'visible') {
        schedule();
        void heartbeat();
      }
    }
    refreshRef.current = () => {
      schedule();
      void heartbeat();
    };
    channel
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        if (
          typeof payload?.player === 'string' &&
          reactionEmoji.some((emoji) => emoji === payload.emoji)
        )
          setReaction({
            player: payload.player,
            emoji: payload.emoji,
            until: Date.now() + 2500,
          });
      })
      .on('broadcast', { event: '*' }, ({ event }) => {
        if (event !== 'reaction') schedule();
      })
      .on('presence', { event: 'sync' }, schedule)
      .subscribe((status) => {
        if (disposed || stopped) return;
        subscribed = status === 'SUBSCRIBED';
        if (subscribed) {
          void channel.track({ connected: true });
          schedule();
          void heartbeat();
        } else setConnection(navigator.onLine ? 'reconnecting' : 'offline');
      });
    void heartbeat();
    const clock = setInterval(() => setNow(Date.now()), 5000);
    const pulse = setInterval(() => {
      void heartbeat();
    }, botSettings.heartbeatMs);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    return () => {
      disposed = true;
      refreshRef.current = () => {};
      clearInterval(clock);
      clearInterval(pulse);
      clearTimeout(timer);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visible);
      void client.removeChannel(channel);
    };
  }, [roomId, code]);
  const session = room.gameSlug === 'do-teen-panch' ? room.session : null;
  const seat = session
    ? botTurn(session.publicState as PublicState, room.players, now)
    : undefined;
  const due =
    session?.updatedAt && seat && seat.id !== room.me
      ? Math.max(
          Date.parse(session.updatedAt) + botSettings.delayMs,
          seat.botDifficulty
            ? 0
            : Date.parse(seat.lastSeen) + botSettings.takeoverMs,
        )
      : null;
  const sessionId = session?.id;
  const sessionVersion = session?.version;
  const seatHeartbeat = room.players.find(
    (player) => player.id === room.me,
  )?.lastSeen;
  useEffect(() => {
    if (due === null || !sessionId || issue || connection === 'offline') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    function tick() {
      if (stopped || !navigator.onLine || document.visibilityState === 'hidden')
        return;
      void requestJson<{ code: string }>('/api/rooms/' + code, {
        op: 'bot_tick',
      })
        .then(() => {
          if (!stopped) refresh();
        })
        .catch(() => {})
        .finally(() => {
          if (!stopped && ++attempts < 4) timer = setTimeout(tick, 2500);
        });
    }
    function wake() {
      if (document.visibilityState === 'visible') {
        clearTimeout(timer);
        timer = setTimeout(tick, Math.max(50, (due ?? 0) - Date.now()));
      }
    }
    wake();
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [
    code,
    connection,
    due,
    issue,
    refresh,
    sessionId,
    sessionVersion,
    seatHeartbeat,
  ]);
  return { room, connection, issue, notice, now, refresh, reaction };
}
