'use client';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { categories, type Game } from '@/games/catalogue';
import { GameCard } from './card';
export function Discovery({ games }: { games: Game[] }) {
  const [category, setCategory] = useState<Game['category']>('all');
  const [query, setQuery] = useState('');
  const filtered = games.filter(
    (game) =>
      (category === 'all' || game.category === category) &&
      (game.name + ' ' + game.description)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="filters">
        <div className="chips" aria-label="Game category">
          {categories.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="chip"
              aria-pressed={category === id}
              onClick={() => setCategory(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="search">
          <Search size={18} />
          <input
            aria-label="Search games"
            type="search"
            placeholder="Search games"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {filtered.length ? (
        <div className="game-grid">
          {filtered.map((game) => (
            <GameCard key={game.slug} game={game} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <Search size={24} />
          <h3>No games found</h3>
          <p>Try a different search or category.</p>
          <button
            className="button outline compact"
            onClick={() => {
              setQuery('');
              setCategory('all');
            }}
          >
            Clear filters
          </button>
        </div>
      )}
    </>
  );
}
