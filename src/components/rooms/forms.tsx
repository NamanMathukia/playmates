'use client';
import { PokerOptions } from '@/games/poker/help';
import { config as pokerConfig } from '@/games/poker/rules';
import { TeenPattiOptions } from '@/games/teen-patti/options';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Clipboard, LockKeyhole } from 'lucide-react';
import { parseRoomCode } from '@/core/multiplayer/contracts';
import { requestJson } from '@/core/multiplayer/http-client';
import { Loading, messageFor, RoomIssue } from '@/components/feedback/state';
import type { Game } from '@/games/catalogue';

export function JoinForm() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const code = parseRoomCode(value, window.location.origin);
    if (!code) {
      setError(
        'Enter a valid 8-character room code or a PlayMates invitation link.',
      );
      return;
    }
    setBusy(true);
    router.push('/room/' + code);
  }
  return (
    <form className="form-panel form-stack" onSubmit={submit}>
      <label htmlFor="room-code">Room code or invitation link</label>
      <div className="input-row">
        <input
          id="room-code"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. 7K3X9ABC"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError('');
          }}
          required
        />
        <button
          type="button"
          className="icon-button"
          aria-label="Paste invitation link"
          onClick={async () => {
            try {
              setValue(await navigator.clipboard.readText());
              setError('');
            } catch {
              setError(
                'Use your keyboard or touch menu to paste the invitation link.',
              );
            }
          }}
        >
          <Clipboard size={19} />
        </button>
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <button className="button primary" type="submit" disabled={busy}>
        {busy ? (
          'Calling your mates…'
        ) : (
          <>
            Join Room <ArrowRight size={18} />
          </>
        )}
      </button>
    </form>
  );
}
export function HostForm({ game }: { game: Game }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ body: string; id: string } | null>(null);
  const [capacity, setCapacity] = useState(
    Math.min(game.max, Math.max(game.min, game.slug === 'poker' ? 6 : 4)),
  );
  const pending = useRef(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const payload = {
      slug: game.slug,
      name: form.get('name'),
      capacity: game.min === game.max ? game.max : Number(form.get('capacity')),
      configuration:
        game.slug === 'poker'
          ? {
              points: Number(form.get('points')),
              small: Number(form.get('small')),
              big: Number(form.get('big')),
              bots: form.has('bots'),
              spectators: form.has('spectators'),
              refill: form.has('refill'),
            }
          : game.slug === 'mendikot'
            ? { mode: form.get('mode') }
            : game.slug === 'teen-patti'
              ? Object.fromEntries(
                  ['rounds', 'points', 'strategy', 'mode', 'pool'].map(
                    (key) => [key, Number(form.get(key))],
                  ),
                )
              : Object.fromEntries(
                  (game.options ?? []).map((option) => [
                    option.key,
                    Number(form.get(option.key)),
                  ]),
                ),
    };
    if (
      game.slug === 'poker' &&
      !pokerConfig.safeParse(payload.configuration).success
    ) {
      setError('Choose valid starting playpoints and blinds.');
      setBusy(false);
      pending.current = false;
      return;
    }
    const body = JSON.stringify(payload);
    if (attempt.current?.body !== body)
      attempt.current = { body, id: crypto.randomUUID() };
    let navigating = false;
    try {
      const result = await requestJson<{ code: string; roomCode?: string }>(
        '/api/rooms',
        { ...payload, requestId: attempt.current.id },
      );
      if (result.code === 'CREATED' && result.roomCode) {
        navigating = true;
        router.replace('/room/' + result.roomCode + '/lobby');
        return;
      }
      setError(messageFor(result.code));
    } catch {
      setError(messageFor('UNAVAILABLE'));
    } finally {
      if (!navigating) {
        pending.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <form className="form-panel form-stack" onSubmit={submit}>
      <label htmlFor="name">Room name</label>
      <input
        id="name"
        name="name"
        placeholder="Friday night crew"
        required
        minLength={2}
        maxLength={50}
      />
      {game.min === game.max ? (
        <p>
          Seats <strong>{game.max} players</strong>
        </p>
      ) : (
        <>
          <label htmlFor="capacity">Maximum players</label>
          <select
            id="capacity"
            name="capacity"
            value={capacity}
            onChange={(event) => setCapacity(Number(event.target.value))}
          >
            {Array.from(
              { length: game.max - game.min + 1 },
              (_, index) => index + game.min,
            ).map((count) => (
              <option key={count}>{count}</option>
            ))}
          </select>
        </>
      )}
      {game.slug === 'mendikot' && (
        <>
          <label htmlFor="mendikot-mode">Trump mode</label>
          <select id="mendikot-mode" name="mode">
            <option value="open">Open Trump</option>
            <option value="cut">Cut Trump</option>
          </select>
        </>
      )}
      {game.slug === 'poker' && <PokerOptions />}
      {game.slug === 'teen-patti' && <TeenPattiOptions capacity={capacity} />}
      {game.options?.map((option) => (
        <label key={option.key}>
          {option.label}
          {option.choices ? (
            <select name={option.key} defaultValue={option.value} required>
              {option.choices.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={option.key}
              type="number"
              min={option.min}
              max={option.max}
              defaultValue={option.value}
              required
            />
          )}
        </label>
      ))}
      <p className="privacy-note">
        <LockKeyhole size={18} /> Private room · Invite link or room code
        required
      </p>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <button className="button primary" type="submit" disabled={busy}>
        {busy ? (
          'Getting the table ready…'
        ) : (
          <>
            Create Room <ArrowRight size={18} />
          </>
        )}
      </button>
    </form>
  );
}
export function AutoJoin({
  roomCode,
  watch = false,
}: {
  roomCode: string;
  watch?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const request = useRef<{
    key: string;
    response: Promise<{ code: string; status?: string }>;
  } | null>(null);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const key = roomCode + ':' + attempt + ':' + watch;
    if (request.current?.key !== key)
      request.current = {
        key,
        response: requestJson(
          '/api/rooms/' + roomCode + '/join' + (watch ? '?watch=1' : ''),
          {},
        ),
      };
    void request.current.response
      .then((result) => {
        if (!active) return;
        const path = '/room/' + roomCode;
        if (result.code === 'JOINED' || result.code === 'ALREADY_MEMBER')
          router.replace(
            path + (result.status === 'playing' ? '/play' : '/lobby'),
          );
        else if (result.code === 'WAITING_FOR_ROUND') {
          setError(result.code);
          timer = setTimeout(() => setAttempt((value) => value + 1), 4500);
        } else if (result.code === 'ROOM_FULL') router.replace(path + '/full');
        else if (result.code === 'AUTH_REQUIRED')
          router.replace('/login?next=' + encodeURIComponent(path));
        else setError(result.code);
      })
      .catch(() => {
        if (active) setError('UNAVAILABLE');
      });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [roomCode, attempt, router, watch]);
  if (error === 'WAITING_FOR_ROUND')
    return (
      <Loading text="Waiting for the next round or hand. The table will open when your seat is available." />
    );
  if (!error) return <Loading text="Checking your seat…" />;
  return (
    <>
      <RoomIssue code={error} roomCode={roomCode} />
      {['RATE_LIMITED', 'UNAVAILABLE'].includes(error) && (
        <div className="retry">
          <button
            className="button outline"
            onClick={() => {
              setError('');
              setAttempt((value) => value + 1);
            }}
          >
            Try Again
          </button>
        </div>
      )}
    </>
  );
}
export function FullActions({ code, slug }: { code: string; slug?: string }) {
  return (
    <div className="actions">
      <Link prefetch={false} className="button primary" href={'/room/' + code}>
        Try Again <ArrowRight size={18} />
      </Link>
      <Link className="button outline" href="/join">
        Join Another Room
      </Link>
      <Link className="button outline" href="/games">
        Explore Games
      </Link>
      {slug && (
        <Link className="text-link" href={'/games/' + slug + '/host'}>
          Create Your Own Room
        </Link>
      )}
    </div>
  );
}
