'use client';
import type { Difficulty } from '@/core/bots/config';
import dynamic from 'next/dynamic';
import { memo, type ComponentType } from 'react';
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
    'do-teen-panch': dynamic(() =>
      import('./do-teen-panch/table').then((module) => module.PanchTable),
    ),
    'satti-atthi': dynamic(() =>
      import('./satti-atthi/table').then((module) => module.SattiTable),
    ),
    mendikot: dynamic(() =>
      import('./mendikot/table').then((module) => module.MendikotTable),
    ),
    bluff: dynamic(() =>
      import('./bluff/table').then((module) => module.BluffTable),
    ),
    mangoose: dynamic(() =>
      import('./mangoose/table').then((module) => module.MangooseTable),
    ),
    rummy: dynamic(() =>
      import('./rummy/table').then((module) => module.RummyTable),
    ),
    'teen-patti': dynamic(() =>
      import('./teen-patti/table').then((module) => module.TeenPattiTable),
    ),
    poker: dynamic(() =>
      import('./poker/table').then((module) => module.PokerTable),
    ),
  };

export const SessionTable = memo(
  function SessionTable({ slug, ...props }: ViewProps & { slug: string }) {
    const View = sessionViews[slug];
    return View ? (
      <View {...props} />
    ) : (
      <p role="alert">The game view is unavailable.</p>
    );
  },
  (before, after) =>
    before.slug === after.slug &&
    before.viewer === after.viewer &&
    before.sessionId === after.sessionId &&
    before.host === after.host &&
    before.roomCode === after.roomCode &&
    before.publicState === after.publicState &&
    before.privateState === after.privateState &&
    before.onLobby === after.onLobby &&
    before.onLeave === after.onLeave &&
    before.submit === after.submit &&
    before.busy === after.busy &&
    JSON.stringify(before.players) === JSON.stringify(after.players),
);
