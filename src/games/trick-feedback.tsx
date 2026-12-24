'use client';

import { Trophy } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const displayMs = 2500;
type Trick = {
  key: string;
  winner: string;
  cards: { name: string; face: ReactNode; won: boolean }[];
};
type Standing = { id: string; name: string; rank: number; detail: string };
type Round = { key: string; winner: string; rows: Standing[] };

export function TrickFeedback({
  trick,
  round,
}: {
  trick: Trick | null;
  round: Round | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const previous = useRef(trick?.key);
  const [shown, setShown] = useState<string>();
  const trickKey = trick?.key;
  const roundKey = round?.key;
  useEffect(() => {
    if (!trickKey || previous.current === trickKey) return;
    const show = setTimeout(() => setShown(trickKey), 0);
    const hide = setTimeout(() => {
      previous.current = trickKey;
      setShown(undefined);
    }, displayMs);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [trickKey]);
  useEffect(() => {
    const panel = dialog.current;
    if (!roundKey || !panel) return;
    const timer = setTimeout(
      () => {
        if (!panel.open) panel.showModal();
      },
      previous.current === trickKey ? 0 : displayMs,
    );
    return () => {
      clearTimeout(timer);
      panel.close();
    };
  }, [roundKey, trickKey]);
  return (
    <>
      {trick && shown === trick.key && (
        <div className="trick-announcement" role="status">
          <strong>
            <Trophy size={17} aria-hidden="true" /> {trick.winner} won the trick
          </strong>
          <div className="trick-announcement-cards">
            {trick.cards.map((card, index) => (
              <div key={index}>
                <div className="panch-card" data-winning={card.won}>
                  {card.face}
                </div>
                <small>
                  {card.name}
                  {card.won ? ' · Winner' : ''}
                </small>
              </div>
            ))}
          </div>
        </div>
      )}
      {round && (
        <dialog
          ref={dialog}
          className="form-panel trick-results-dialog"
          aria-label="Round leaderboard"
        >
          <h2>Round leaderboard</h2>
          <p>
            <strong>{round.winner}</strong>
          </p>
          <ol>
            {round.rows.map((row) => (
              <li key={row.id}>
                <strong>
                  {row.rank}. {row.name}
                </strong>{' '}
                <span>{row.detail}</span>
              </li>
            ))}
          </ol>
          <form method="dialog">
            <button className="button primary">Back to Table</button>
          </form>
        </dialog>
      )}
    </>
  );
}

export function roundStandings(
  scores: {
    id: string;
    won: number;
    target: number;
    difference: number;
    total: number;
  }[],
  name: (id: string) => string,
) {
  const ordered = [...scores].sort((a, b) => b.difference - a.difference);
  return ordered.map((row) => ({
    id: row.id,
    name: name(row.id),
    rank: ordered.findIndex((other) => other.difference === row.difference) + 1,
    detail:
      row.won +
      '/' +
      row.target +
      ' tricks · ' +
      (row.difference > 0 ? '+' : '') +
      row.difference +
      ' round · ' +
      row.total +
      ' total',
  }));
}
