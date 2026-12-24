'use client';

import { useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { useAudioPreference } from './audio-preferences';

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
  const enabled = useAudioPreference('effects');
  const musicOn = useAudioPreference('music');
  const music = useRef<HTMLAudioElement>(null);
  const move = useRef<HTMLAudioElement>(null);
  const alert = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const track = music.current;
    if (!musicOn || !track) return;
    function start() {
      if (track?.paused && document.visibilityState === 'visible') {
        void track.play().catch(() => {});
      }
    }
    function onVisibility() {
      if (document.visibilityState === 'hidden') track?.pause();
      else start();
    }
    start();
    document.addEventListener('click', start, true);
    document.addEventListener('keydown', start, true);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('click', start, true);
      document.removeEventListener('keydown', start, true);
      document.removeEventListener('visibilitychange', onVisibility);
      track.pause();
    };
  }, [musicOn]);
  useEffect(() => {
    const clips = [move.current, alert.current];
    return () => clips.forEach((clip) => clip?.pause());
  }, [enabled]);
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
      <audio ref={music} src="/sounds/table-loop.wav" preload="none" loop />
      <audio ref={move} src="/sounds/move.wav" preload="none" />
      <audio ref={alert} src="/sounds/turn.wav" preload="none" />
    </div>
  );
}
