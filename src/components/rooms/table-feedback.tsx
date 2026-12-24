'use client';

import { useEffect, useRef, useState } from 'react';
import { Music2, Sparkles, Volume2, VolumeX } from 'lucide-react';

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
  const [musicOn, setMusicOn] = useState(false);
  const music = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const track = music.current;
    return () => track?.pause();
  }, []);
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
      <details className="table-audio-options">
        <summary>Audio</summary>
        <div className="actions table-feedback-controls">
          <button
            type="button"
            className="button outline compact"
            aria-pressed={musicOn}
            onClick={() => {
              const track = music.current;
              if (!track) return;
              if (musicOn) {
                track.pause();
                return;
              }
              void track.play().catch(() => setMusicOn(false));
            }}
          >
            <Music2 size={17} aria-hidden="true" />
            {musicOn ? 'Music on' : 'Music off'}
          </button>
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
            {enabled ? 'Effects on' : 'Effects off'}
          </button>
        </div>
      </details>
      <audio
        ref={music}
        src="/sounds/table-loop.wav"
        preload="none"
        loop
        onPlay={() => setMusicOn(true)}
        onPause={() => setMusicOn(false)}
      />
      <audio ref={move} src="/sounds/move.wav" preload="none" />
      <audio ref={alert} src="/sounds/turn.wav" preload="none" />
    </div>
  );
}
