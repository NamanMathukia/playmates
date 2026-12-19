'use client';
import { useState } from 'react';
import { avatars, type AvatarStyle } from '@/core/player/identity';
import { requestJson } from '@/core/multiplayer/http-client';
import { AvatarPicker, RecoveryCard } from './onboarding';
import { signOut } from '@/server/auth-actions';

export function PlayerSettings({ initialAvatar }: { initialAvatar: string }) {
  const [avatar, setAvatar] = useState<AvatarStyle>(
    avatars.find((value) => value === initialAvatar) ?? 'violet',
  );
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState('');
  async function update(input: unknown, message: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await requestJson<{ code: string; recoveryKey?: string }>(
        '/api/players/me',
        input,
      );
      if (result.code !== 'OK') {
        setMessage('Settings could not be updated.');
        return;
      }
      if (result.recoveryKey) setSecret(result.recoveryKey);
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
        Regenerate Recovery Key
      </button>
      {confirmed && (
        <div>
          <p>Generating a new key invalidates your previous recovery key.</p>
          <button
            className="button primary"
            disabled={busy}
            onClick={() =>
              void update(
                { operation: 'regenerate', confirmed: true },
                'New recovery key generated.',
              )
            }
          >
            Confirm New Key
          </button>
        </div>
      )}
      {secret && <RecoveryCard secret={secret} />}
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
              'Sign out of this browser? You’ll need your recovery key if you have no other signed-in device.',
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
