import Link from 'next/link';
import { ArrowUpRight, Clock, Users } from 'lucide-react';
import { availabilityName, categoryName, type Game } from '@/games/catalogue';
import { GameArt } from './art';
export function GameCard({
  game,
  preview = false,
}: {
  game: Game;
  preview?: boolean;
}) {
  return (
    <Link
      href={preview ? '/games?game=' + game.slug : '/games/' + game.slug}
      className="game-card"
    >
      <div className="game-image">
        <GameArt art={game.art} />
        <span className={'badge ' + game.availability}>
          {availabilityName(game)}
        </span>
      </div>
      <div className="game-copy">
        <div className="eyebrow">{categoryName(game.category)}</div>
        <h3>
          {game.name} <ArrowUpRight size={17} />
        </h3>
        <p>{game.description}</p>
        <div className="game-meta">
          <span>
            <Users size={15} />
            {game.min === game.max ? game.min : game.min + '–' + game.max}{' '}
            players
          </span>
          {game.duration && (
            <span>
              <Clock size={15} />
              {game.duration}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
