'use client';
import { useState } from 'react';
import {
  setAudioPreference,
  useAudioPreference,
} from '@/components/rooms/audio-preferences';
import { avatars, type AvatarStyle } from '@/core/player/identity';
import { requestJson } from '@/core/multiplayer/http-client';
import { AvatarPicker } from './onboarding';
import { signOut } from '@/server/auth-actions';

export function PlayerSettings({ initialAvatar }: { initialAvatar: string }) {
  const music = useAudioPreference('music');
  const effects = useAudioPreference('effects');
  const [avatar, setAvatar] = useState<AvatarStyle>(
    avatars.find((value) => value === initialAvatar) ?? 'violet',
  );
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function update(input: unknown, message: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await requestJson<{ code: string }>(
        '/api/players/me',
        input,
      );
      if (result.code !== 'OK') {
        setMessage(
          result.code === 'RECOVERY_INVALID'
            ? 'The current password is incorrect.'
            : 'Settings could not be updated.',
        );
        return;
      }
      setConfirmed(false);
      setMessage(message);
    } catch {
      setMessage('Settings could not be updated.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="form-stack">
      <h3>Player settings</h3>
      <fieldset className="form-stack">
        <legend>Game audio</legend>
        <label className="identity-checkbox">
          <input
            type="checkbox"
            checked={music}
            onChange={(event) =>
              setAudioPreference('music', event.target.checked)
            }
          />{' '}
          Background music
        </label>
        <label className="identity-checkbox">
          <input
            type="checkbox"
            checked={effects}
            onChange={(event) =>
              setAudioPreference('effects', event.target.checked)
            }
          />{' '}
          Sound effects
        </label>
      </fieldset>
      <AvatarPicker value={avatar} onChange={setAvatar} />
      <button
        className="button outline"
        disabled={busy}
        onClick={() =>
          void update({ operation: 'avatar', avatar }, 'Avatar saved.')
        }
      >
        Save Avatar
      </button>
      <button
        className="button outline"
        disabled={busy}
        onClick={() => setConfirmed(!confirmed)}
      >
        Change Password
      </button>
      {confirmed && (
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const password = fields.get('password');
            if (password !== fields.get('confirm')) {
              setMessage('The new passwords do not match.');
              return;
            }
            void update(
              {
                operation: 'password',
                current: fields.get('current'),
                password,
              },
              'Password saved. Other devices were signed out.',
            );
          }}
        >
          <label>
            Current password{' '}
            <input
              name="current"
              type="password"
              autoComplete="current-password"
              maxLength={128}
            />
          </label>
          <p className="fineprint">
            Use your saved key if you still sign in with one. Leave this field
            blank only if your account never had a password or key.
          </p>
          <label>
            New password{' '}
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
          </label>
          <label>
            Confirm new password{' '}
            <input
              name="confirm"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
          </label>
          <button className="button primary" disabled={busy}>
            Save Password
          </button>
        </form>
      )}
      <button
        className="button outline"
        disabled={busy}
        onClick={() =>
          void update(
            { operation: 'revoke_others' },
            'Other devices are signed out.',
          )
        }
      >
        Sign Out Other Devices
      </button>
      {message && <p role="status">{message}</p>}
      <form
        action={signOut}
        onSubmit={(event) => {
          if (
            !window.confirm(
              'Sign out of this browser? You’ll need your password if you have no other signed-in device.',
            )
          )
            event.preventDefault();
        }}
      >
        <button className="button outline">Sign Out or Switch Player</button>
      </form>
    </section>
  );
}
