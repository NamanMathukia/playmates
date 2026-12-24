'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { newerSnapshot, type Snapshot } from './contracts';
import { botSettings } from '@/core/bots/config';
import { hasCardBots } from '@/games/catalogue';
import { roomBotTurn } from '@/core/bots/room-turn';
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
    let disposed = false,
      pending = false,
      dirty = false,
      stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let heartbeatPending = false;
    const route = '/api/rooms/' + code;
    const acceptIssue = (result: string) => {
      if (terminalCodes.has(result)) {
        stopped = true;
        setIssue(result);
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
            if (
              next.reaction &&
              next.reaction.until > Date.now() &&
              next.reaction.until !== previous.reaction?.until
            )
              setReaction(next.reaction);
            const session =
              next.session?.id === previous.session?.id &&
              next.session?.version === previous.session?.version &&
              next.session?.updatedAt === previous.session?.updatedAt
                ? previous.session
                : next.session;
            const players =
              JSON.stringify(next.players) === JSON.stringify(previous.players)
                ? previous.players
                : next.players;
            if (
              next.revision !== previous.revision ||
              session !== previous.session ||
              players !== previous.players ||
              next.reaction?.until !== previous.reaction?.until
            ) {
              const snapshot = { ...next, session, players };
              latest.current = snapshot;
              setRoom(snapshot);
              setNow(Date.now());
            }
          }
          setConnection('live');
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
    schedule();
    void heartbeat();
    const updates = setInterval(() => {
      if (navigator.onLine && document.visibilityState === 'visible')
        schedule();
    }, 1500);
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
      clearInterval(updates);
      clearInterval(pulse);
      clearTimeout(timer);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [roomId, code]);
  const session =
    hasCardBots(room.gameSlug) && !room.spectator ? room.session : null;
  const seat = session ? roomBotTurn(room, now) : undefined;
  const revealUntil =
    room.gameSlug === 'bluff' && session
      ? (session.publicState as { phase?: string; reveal?: { until: number } })
          .phase === 'reveal'
        ? (session.publicState as { reveal?: { until: number } }).reveal?.until
        : undefined
      : undefined;
  const mangooseView =
    room.gameSlug === 'mangoose' && session
      ? (session.publicState as {
          phase?: string;
          introUntil?: number;
          window?: { seat: number };
        })
      : null;
  const mangooseIntro =
    mangooseView?.phase === 'intro' ? mangooseView.introUntil : undefined;
  const mangooseObserve =
    mangooseView?.phase === 'play' &&
    mangooseView.window &&
    room.players.some(
      (p) => p.botDifficulty && p.seat !== mangooseView.window!.seat + 1,
    ) &&
    session?.updatedAt
      ? Date.parse(session.updatedAt) + botSettings.delayMs
      : undefined;
  const timedView =
    (room.gameSlug === 'rummy' ||
      room.gameSlug === 'teen-patti' ||
      room.gameSlug === 'poker') &&
    session
      ? (session.publicState as {
          deadline?: number | null;
          departurePending?: boolean;
        })
      : null;
  const roundDeadline = timedView?.departurePending
    ? 0
    : (timedView?.deadline ?? null);
  const pokerWaiting =
    room.gameSlug === 'poker' &&
    session?.publicState &&
    (() => {
      const view = session.publicState as {
        phase: string;
        seats: ({ id: string; balance: number; sitting: boolean } | null)[];
      };
      return (
        view.phase === 'waiting' &&
        room.players.filter((p) => {
          const seat = view.seats[p.seat - 1];
          return (
            !seat ||
            (seat.id !== p.id && !p.inheritsStack) ||
            ((!seat.sitting || seat.id !== p.id) && seat.balance > 0)
          );
        }).length >= 2
      );
    })();
  const scheduledDue =
    (pokerWaiting ? 0 : undefined) ??
    mangooseIntro ??
    revealUntil ??
    mangooseObserve ??
    (session?.updatedAt && seat && seat.id !== room.me
      ? Math.max(
          Date.parse(session.updatedAt) + botSettings.delayMs,
          seat.botDifficulty
            ? 0
            : Date.parse(seat.lastSeen) + botSettings.takeoverMs,
        )
      : roundDeadline);
  const due =
    roundDeadline === null
      ? scheduledDue
      : Math.min(roundDeadline, scheduledDue ?? roundDeadline);
  const scheduledSeat = seat?.id;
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
        .then((response) => {
          if (stopped) return;
          if (terminalCodes.has(response.code)) {
            stopped = true;
            setIssue(response.code);
          } else refresh();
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
    scheduledSeat,
    seatHeartbeat,
  ]);
  return { room, connection, issue, notice, now, refresh, reaction };
}
