import Link from 'next/link';
import { ArrowRight, Hash } from 'lucide-react';
import { requireUser, profile } from '@/server/auth';
import { activeRoom, recentGames } from '@/server/rooms';
import { listGames } from '@/server/games';
import { Discovery } from '@/components/games/discovery';
import { GameCard } from '@/components/games/card';
export const metadata = { title: 'Explore games' };
export default async function Games() {
  const user = await requireUser();
  const [person, room, recent] = await Promise.all([
    profile(user.id),
    activeRoom(user.id),
    recentGames(user.id),
  ]);
  const games = listGames();
  const featured = games.slice(0, 3);
  const playable = games.filter((game) => game.availability !== 'coming-soon');
  return (
    <div className="wrap section">
      <div className="section-top">
        <div>
          <p className="eyebrow accent">PLAYMATES GAME SHELF</p>
          <h1>Hey, {person.display_name.split(/\s+/)[0]}.</h1>
          <p className="lede">What are we playing?</p>
        </div>
        <div className="actions">
          <Link className="button outline" href="/join">
            <Hash size={18} /> Join with a Code
          </Link>
          {room && (
            <Link className="button primary" href={'/room/' + room.room_code}>
              Return to {room.room_name} <ArrowRight size={17} />
            </Link>
          )}
        </div>
      </div>
      {playable.length > 0 && (
        <section className="subsection">
          <h2>Ready to try</h2>
          <div className="game-grid">
            {playable.map((game) => (
              <GameCard key={game.slug} game={game} />
            ))}
          </div>
        </section>
      )}
      <section className="subsection">
        <h2>Featured games</h2>
        <div className="game-grid">
          {featured.map((game) => (
            <GameCard key={game.slug} game={game} />
          ))}
        </div>
      </section>
      <section className="subsection">
        <h2>Browse all games</h2>
        <Discovery games={games} />
      </section>
      {recent.length > 0 && (
        <section className="subsection">
          <h2>Recently played</h2>
          <div className="game-grid">
            {recent.map((game) => (
              <GameCard key={game.slug} game={game} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
