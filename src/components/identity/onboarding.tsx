'use client';
import { useEffect, useState } from 'react';
import {
  avatars,
  usernameSchema,
  type AvatarStyle,
} from '@/core/player/identity';
import { requestJson } from '@/core/multiplayer/http-client';
import { Avatar } from '@/components/ui/controls';

type Availability = {
  name: string;
  available: boolean;
  suggestions: string[];
  error?: boolean;
};
export function AvatarPicker({
  value,
  onChange,
}: {
  value: AvatarStyle;
  onChange: (value: AvatarStyle) => void;
}) {
  return (
    <fieldset className="identity-avatars">
      <legend>Avatar color</legend>
      <div className="actions">
        {avatars.map((avatar) => (
          <button
            type="button"
            key={avatar}
            aria-label={avatar + ' avatar'}
            aria-pressed={value === avatar}
            className="icon-button"
            onClick={() => onChange(avatar)}
          >
            <Avatar name="P" style={avatar} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
export function RecoveryCard({ secret }: { secret: string }) {
  const [status, setStatus] = useState('');
  return (
    <section className="form-stack" aria-label="Recovery key">
      <h2>Save your recovery key</h2>
      <p>
        Use your username and this key to recover your player on another device
        or after clearing browser data. Keep it private. If you lose both the
        key and access to a signed-in browser, your identity can’t be recovered.
      </p>
      <input
        aria-label="Recovery key"
        value={secret}
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <button
        type="button"
        className="button outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(secret);
            setStatus('Recovery key copied.');
          } catch {
            setStatus('Select the recovery key to copy it manually.');
          }
        }}
      >
        Copy Recovery Key
      </button>
      <p role="status">{status}</p>
    </section>
  );
}
export function Onboarding({ next }: { next: string }) {
  const [recover, setRecover] = useState(false);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<AvatarStyle>('violet');
  const [available, setAvailable] = useState<Availability>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState('');
  const parsed = usernameSchema.safeParse(name);
  const candidate = parsed.success ? parsed.data : null;
  const lookup = available?.name === candidate ? available : undefined;
  useEffect(() => {
    if (recover || !candidate || key) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          '/api/players?username=' + encodeURIComponent(candidate),
          { signal: controller.signal, cache: 'no-store' },
        );
        const data = await response.json();
        if (!controller.signal.aborted)
          setAvailable({
            name: candidate,
            available: data.available === true,
            suggestions: data.suggestions ?? [],
            error: !response.ok,
          });
      } catch {
        if (!controller.signal.aborted)
          setAvailable({
            name: candidate,
            available: false,
            suggestions: [],
            error: true,
          });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [candidate, recover, key]);
  if (key)
    return (
      <>
        <RecoveryCard secret={key} />
        <a className="button primary" href={next}>
          Continue to PlayMates
        </a>
      </>
    );
  return (
    <>
      <h1>{recover ? 'Recover your player' : 'Welcome to PlayMates'}</h1>
      <p className="lede">
        {recover
          ? 'Enter your username and recovery key.'
          : 'Choose a unique username and start playing.'}
      </p>
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const form = new FormData(event.currentTarget);
          setError('');
          setBusy(true);
          try {
            const result = await requestJson<{
              code: string;
              recoveryKey?: string;
            }>('/api/players', {
              operation: recover ? 'recover' : 'create',
              input: recover
                ? {
                    username: name,
                    recoveryKey: form.get('recovery'),
                    revokeOthers: form.get('revoke') === 'on',
                  }
                : { username: name, avatar },
            });
            if (result.code === 'CREATED' && result.recoveryKey)
              setKey(result.recoveryKey);
            else if (result.code === 'OK' || result.code === 'PLAYER_ACTIVE')
              window.location.assign(next);
            else {
              setError(
                (
                  {
                    USERNAME_TAKEN:
                      'That username is already taken. Choose another.',
                    RECOVERY_INVALID:
                      'Those recovery details could not be verified.',
                    RATE_LIMITED: 'Too many attempts. Try again later.',
                    INVALID_INPUT: 'Check the information you entered.',
                  } as Record<string, string>
                )[result.code] ??
                  'The player service is unavailable. Try again.',
              );
              if (result.code === 'USERNAME_TAKEN' && candidate)
                setAvailable({
                  name: candidate,
                  available: false,
                  suggestions: [],
                });
            }
          } catch {
            setError('The player service is unavailable. Try again.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="player-name">Username</label>
        <input
          id="player-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setAvailable(undefined);
            setError('');
          }}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-describedby={recover ? undefined : 'username-status'}
        />
        {!recover && (
          <>
            <p id="username-status" role="status">
              {!name
                ? 'Use 3–20 letters, numbers, or underscores.'
                : !candidate
                  ? 'Invalid or reserved username.'
                  : !lookup
                    ? 'Checking availability…'
                    : lookup.error
                      ? 'Availability could not be checked.'
                      : lookup.available
                        ? 'Username available'
                        : 'Username already taken'}
            </p>
            {lookup && !lookup.available && lookup.suggestions.length > 0 && (
              <div className="actions" aria-label="Available usernames">
                {lookup.suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    className="button outline compact"
                    type="button"
                    onClick={() => {
                      setName(suggestion);
                      setAvailable({
                        name: suggestion,
                        available: true,
                        suggestions: [],
                      });
                    }}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            <AvatarPicker value={avatar} onChange={setAvatar} />
          </>
        )}
        {recover && (
          <>
            <label htmlFor="player-recovery">Recovery key</label>
            <input
              id="player-recovery"
              name="recovery"
              type="password"
              autoComplete="off"
              spellCheck={false}
              required
            />
            <label className="identity-checkbox">
              <input type="checkbox" name="revoke" /> Sign out all other devices
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <button
          className="button primary"
          disabled={
            busy ||
            (!recover &&
              (!candidate || (lookup?.available === false && !lookup.error)))
          }
        >
          {busy
            ? 'Please wait…'
            : recover
              ? 'Recover Player'
              : 'Continue to PlayMates'}
        </button>
      </form>
      <button
        type="button"
        className="text-link"
        disabled={busy}
        onClick={() => {
          setRecover(!recover);
          setError('');
        }}
      >
        {recover ? 'Create a new player' : 'Recover Existing Identity'}
      </button>
    </>
  );
}
