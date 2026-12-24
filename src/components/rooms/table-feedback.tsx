'use client';

import { useEffect, useRef, useState } from 'react';
import { Sparkles, Volume2, VolumeX } from 'lucide-react';

const turnPhases = new Set([
  'play',
  'trump',
  'fetch',
  'return',
  'draw',
  'discard',
  'challenge_select',
  'sideshow',
  'preflop',
  'flop',
  'turn',
  'river',
]);
const resultPhases = new Set([
  'result',
  'round_result',
  'vote',
  'complete',
  'reveal',
]);

export function TableFeedback({
  state,
  version,
  viewer,
  name,
}: {
  state: unknown;
  version: number | object;
  viewer: string;
  name: (id: string) => string | undefined;
}) {
  const view = state as {
    phase?: string;
    active?: string | null;
    complete?: boolean;
  } | null;
  const active = view?.phase && turnPhases.has(view.phase) ? view.active : null;
  const yours = active === viewer;
  const result = Boolean(view?.complete || resultPhases.has(view?.phase ?? ''));
  const [enabled, setEnabled] = useState(false);
  const move = useRef<HTMLAudioElement>(null);
  const alert = useRef<HTMLAudioElement>(null);
  const previous = useRef({ version, yours, result });
  useEffect(() => {
    const last = previous.current;
    previous.current = { version, yours, result };
    if (
      !enabled ||
      last.version === version ||
      document.visibilityState !== 'visible'
    )
      return;
    const clip =
      (yours && !last.yours) || (result && !last.result)
        ? alert.current
        : move.current;
    if (!clip) return;
    alert.current?.pause();
    move.current?.pause();
    clip.currentTime = 0;
    void clip.play().catch(() => {});
  }, [enabled, result, version, yours]);

  return (
    <div className="table-feedback" data-highlight={yours || result}>
      <div className="table-feedback-status" role="status">
        <Sparkles size={18} aria-hidden="true" />
        <span>
          {yours
            ? 'Your turn'
            : active
              ? (name(active) ?? 'Another player') + ' to act'
              : result
                ? 'Results are in'
                : 'Table live'}
        </span>
      </div>
      <button
        type="button"
        className="button outline compact"
        aria-pressed={enabled}
        onClick={() => {
          const next = !enabled;
          setEnabled(next);
          alert.current?.pause();
          const clip = move.current;
          if (!clip) return;
          clip.pause();
          if (next) {
            clip.currentTime = 0;
            void clip.play().catch(() => {});
          }
        }}
      >
        {enabled ? (
          <Volume2 size={17} aria-hidden="true" />
        ) : (
          <VolumeX size={17} aria-hidden="true" />
        )}
        {enabled ? 'Sound on' : 'Sound off'}
      </button>
      <audio ref={move} src="/sounds/move.wav" preload="none" />
      <audio ref={alert} src="/sounds/turn.wav" preload="none" />
    </div>
  );
}
