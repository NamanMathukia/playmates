'use client';
import { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';
import { botSettings, type Difficulty } from '@/core/bots/config';
import { DifficultySelect } from '@/components/rooms/bot-controls';
import { doTeenPanch, type State } from './definition';
import { decide, observe } from './bot';
import { TableFeedback } from '@/components/rooms/table-feedback';
import { PanchTable } from './table';

const ids = ['human', 'bot-a', 'bot-b'];
export function OfflinePanch() {
  const [state, setState] = useState<State>();
  const [first, setFirst] = useState<Difficulty>('easy');
  const [second, setSecond] = useState<Difficulty>('medium');
  const players = [
    { id: ids[0], name: 'You', avatar: null, online: true },
    {
      id: ids[1],
      name: 'Bot 1',
      avatar: null,
      online: true,
      botDifficulty: first,
    },
    {
      id: ids[2],
      name: 'Bot 2',
      avatar: null,
      online: true,
      botDifficulty: second,
    },
  ];
  const bot =
    state?.phase === 'vote'
      ? players.find((p) => p.botDifficulty && !state.votes.includes(p.id))
      : players.find(
          (p) =>
            p.botDifficulty &&
            state?.active === p.id &&
            ['trump', 'fetch', 'return', 'play'].includes(state.phase),
        );
  const botId = bot?.id,
    difficulty = bot?.botDifficulty;
  useEffect(() => {
    if (!state || !botId || !difficulty) return;
    const timeout = setTimeout(() => {
      const observation = observe(state, botId);
      const action = decide(observation, difficulty);
      if (!action) return;
      const context = { actor: botId, players: ids };
      const safe = decide(observation, 'easy');
      const next =
        doTeenPanch.apply(state, action, context) ??
        (safe && doTeenPanch.apply(state, safe, context));
      if (next) setState((current) => (current === state ? next : current));
    }, botSettings.delayMs);
    return () => clearTimeout(timeout);
  }, [state, botId, difficulty]);

  function start() {
    setState(doTeenPanch.initial({}, { players: ids }));
  }
  return (
    <section className="form-panel">
      {!state ? (
        <div className="form-stack">
          <p className="eyebrow">
            <Bot size={18} /> SINGLE PLAYER
          </p>
          <h1>Play against bots</h1>
          <p>Keep this tab open to play without a connection.</p>
          <DifficultySelect
            label="Bot 1 difficulty"
            value={first}
            onChange={setFirst}
          />
          <DifficultySelect
            label="Bot 2 difficulty"
            value={second}
            onChange={setSecond}
          />
          <button className="button primary" onClick={start}>
            Start Practice
          </button>
        </div>
      ) : (
        <>
          <TableFeedback
            state={doTeenPanch.publicState(state)}
            version={state}
            viewer={ids[0]}
            name={(id) => players.find((player) => player.id === id)?.name}
          />
          <PanchTable
            publicState={doTeenPanch.publicState(state)}
            privateState={doTeenPanch.privateState(state, ids[0])}
            busy={false}
            players={players}
            submit={(input) => {
              const parsed = doTeenPanch.action.safeParse(input);
              if (!parsed.success) return;
              setState((current) =>
                current === state
                  ? (doTeenPanch.apply(current, parsed.data, {
                      actor: ids[0],
                      players: ids,
                    }) ?? current)
                  : current,
              );
            }}
          />
          {state.phase === 'complete' && (
            <button className="button primary" onClick={start}>
              Play Again
            </button>
          )}
        </>
      )}
    </section>
  );
}
