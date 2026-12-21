'use client';
import type { Difficulty } from '@/core/bots/config';
import { reactionEmoji } from '@/core/multiplayer/contracts';
import { PokerTable } from './poker/table';
import { TeenPattiTable } from './teen-patti/table';
import { RummyTable } from './rummy/table';
import { MangooseTable } from './mangoose/table';
import { BluffTable } from './bluff/table';
import { MendikotTable } from './mendikot/table';
import { SattiTable } from './satti-atthi/table';
import { PanchTable } from './do-teen-panch/table';
import type { ComponentType } from 'react';
import { Plus } from 'lucide-react';
import { z } from 'zod';

export type ViewProps = {
  publicState: unknown;
  privateState: unknown;
  busy: boolean;
  viewer: string;
  sessionId?: string;
  host?: boolean;
  roomCode?: string;
  onLobby?: () => void;
  onLeave?: () => void;
  reaction?: { player: string; emoji: string };
  react: (emoji: (typeof reactionEmoji)[number]) => void;
  players: {
    id: string;
    seat: number;
    name: string;
    avatar: string | null;
    avatarStyle?: string;
    online?: boolean;
    botDifficulty?: Difficulty | null;
    takeover?: boolean;
  }[];
  submit: (action: unknown) => void;
};
const publicCounter = z.object({
  count: z.number(),
  target: z.number(),
  complete: z.boolean(),
});
const privateCounter = z.object({ contribution: z.number() });

function CounterView({ publicState, privateState, busy, submit }: ViewProps) {
  const state = publicCounter.safeParse(publicState);
  const personal = privateCounter.safeParse(privateState);
  if (!state.success)
    return <p role="alert">The counter state is unavailable.</p>;
  const { count, target, complete } = state.data;
  return (
    <>
      <span className="badge development">Development only</span>
      <h2>Shared counter</h2>
      <p>Reach {target} together. Everyone at the table sees the same total.</p>
      <output
        className="counter-value"
        aria-label="Shared count"
        aria-live="polite"
      >
        {count}
      </output>
      <progress
        aria-label="Progress to counter target"
        max={target}
        value={count}
      />
      {personal.success && (
        <p>
          Your contributions<strong> {personal.data.contribution}</strong>
        </p>
      )}
      <button
        className="button primary"
        disabled={busy || complete}
        onClick={() => submit({ type: 'increment' })}
      >
        <Plus size={19} /> {complete ? 'Target reached' : 'Add One'}
      </button>
    </>
  );
}
export const sessionViews: Readonly<Record<string, ComponentType<ViewProps>>> =
  {
    'multiplayer-test': CounterView,
    'do-teen-panch': PanchTable,
    'satti-atthi': SattiTable,
    mendikot: MendikotTable,
    bluff: BluffTable,
    mangoose: MangooseTable,
    rummy: RummyTable,
    'teen-patti': TeenPattiTable,
    poker: PokerTable,
  };
