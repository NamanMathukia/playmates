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
export function Onboarding({ next }: { next: string }) {
  const [recover, setRecover] = useState(false);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<AvatarStyle>('violet');
  const [available, setAvailable] = useState<Availability>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const parsed = usernameSchema.safeParse(name);
  const candidate = parsed.success ? parsed.data : null;
  const lookup = available?.name === candidate ? available : undefined;
  useEffect(() => {
    if (recover || !candidate) return;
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
  }, [candidate, recover]);
  return (
    <>
      <h1>{recover ? 'Log in to PlayMates' : 'Welcome to PlayMates'}</h1>
      <p className="lede">
        {recover
          ? 'Enter your username and password.'
          : 'Choose a username and a password to start playing.'}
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
            const result = await requestJson<{ code: string }>('/api/players', {
              operation: recover ? 'login' : 'create',
              input: recover
                ? {
                    username: name,
                    password: form.get('password'),
                    revokeOthers: form.get('revoke') === 'on',
                  }
                : { username: name, avatar, password: form.get('password') },
            });
            if (['CREATED', 'OK', 'PLAYER_ACTIVE'].includes(result.code))
              window.location.assign(next);
            else {
              setError(
                (
                  {
                    USERNAME_TAKEN:
                      'That username is already taken. Choose another.',
                    RECOVERY_INVALID: 'That username or password is incorrect.',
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
        <label htmlFor="player-password">Password</label>
        <input
          key={recover ? 'login' : 'new'}
          id="player-password"
          name="password"
          type="password"
          autoComplete={recover ? 'current-password' : 'new-password'}
          minLength={recover ? undefined : 12}
          maxLength={128}
          required
        />
        {recover ? (
          <p className="fineprint">
            If you already have a saved PlayMates key, enter it here. You can
            set a new password in your profile.
          </p>
        ) : (
          <p className="fineprint">
            Use 12–128 characters. Save your password so you can log in on
            another device.
          </p>
        )}
        {recover && (
          <>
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
          {busy ? 'Please wait…' : recover ? 'Log In' : 'Create Account'}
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
        {recover ? 'Create an account' : 'Already have an account? Log in'}
      </button>
    </>
  );
}
