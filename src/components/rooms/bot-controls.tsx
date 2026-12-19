'use client';
import { useState } from 'react';
import { Bot, UserMinus } from 'lucide-react';
import { difficulties, type Difficulty } from '@/core/bots/config';
import type { Command, Snapshot } from '@/core/multiplayer/contracts';

export function DifficultySelect({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: Difficulty;
  onChange: (value: Difficulty) => void;
  disabled?: boolean;
}) {
  return (
    <label className="fineprint">
      {label}
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const difficulty = difficulties.find(
            (choice) => choice === event.target.value,
          );
          if (difficulty) onChange(difficulty);
        }}
      >
        {difficulties.map((choice) => (
          <option value={choice} key={choice}>
            {choice[0].toUpperCase() + choice.slice(1)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AddBot({
  busy,
  submit,
}: {
  busy: boolean;
  submit: (command: Command) => void;
}) {
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  return (
    <div className="actions">
      <DifficultySelect
        label="New bot difficulty"
        value={difficulty}
        onChange={setDifficulty}
        disabled={busy}
      />
      <button
        className="button outline"
        disabled={busy}
        onClick={() => submit({ op: 'add_bot', difficulty })}
      >
        <Bot size={18} /> Add Bot
      </button>
    </div>
  );
}

export function ManageBot({
  player,
  busy,
  submit,
}: {
  player: Snapshot['players'][number];
  busy: boolean;
  submit: (command: Command) => void;
}) {
  if (!player.botDifficulty) return null;
  return (
    <div className="actions">
      <DifficultySelect
        label={player.name + ' difficulty'}
        value={player.botDifficulty}
        disabled={busy}
        onChange={(difficulty) =>
          submit({ op: 'configure_bot', difficulty, target: player.id })
        }
      />
      <button
        className="icon-button"
        aria-label={'Remove ' + player.name}
        disabled={busy}
        onClick={() => submit({ op: 'remove_bot', target: player.id })}
      >
        <UserMinus size={17} />
      </button>
    </div>
  );
}
