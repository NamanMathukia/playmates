'use client';
import { useState } from 'react';
import type { Command, Snapshot } from '@/core/multiplayer/contracts';
import { botSettings } from '@/core/bots/config';

export function SeatReplacement({
  room,
  busy,
  now,
  submit,
}: {
  room: Snapshot;
  busy: boolean;
  now: number;
  submit: (input: Command) => void;
}) {
  const [seat, setSeat] = useState('');
  const [username, setUsername] = useState('');
  const eligible = room.players.filter(
    (player) =>
      player.id !== room.hostId &&
      (room.gameSlug === 'poker' ||
        player.botDifficulty ||
        (room.gameSlug !== 'teen-patti' &&
          now - Date.parse(player.lastSeen) >= botSettings.takeoverMs)),
  );
  const selected = eligible.some((p) => p.id === seat);
  if (!eligible.length) return null;
  return (
    <details>
      <summary>Authorize a replacement</summary>
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (selected)
            submit({
              op: 'bluff_invite',
              target: seat,
              username: username.trim(),
            });
        }}
      >
        <label>
          Seat
          <select
            value={selected ? seat : ''}
            onChange={(event) => setSeat(event.target.value)}
            required
          >
            <option value="">Choose a seat</option>
            {eligible.map((p) => (
              <option key={p.id} value={p.id}>
                Seat {p.seat} — {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Replacement username
          <input
            required
            minLength={3}
            maxLength={20}
            pattern="[A-Za-z0-9_]+"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <p>
          {room.gameSlug === 'poker'
            ? 'Share the room link after authorizing. The replacement waits until the hand ends and inherits the current balance.'
            : room.gameSlug === 'teen-patti'
              ? 'Share the room link after authorizing. When the next round starts, the player inherits the bot seat’s match score and statistics.'
              : 'Authorize this username, then share the room link. Joining transfers the seat and its cards.'}
        </p>
        <button className="button outline" disabled={busy || !selected}>
          Authorize
        </button>
      </form>
    </details>
  );
}
