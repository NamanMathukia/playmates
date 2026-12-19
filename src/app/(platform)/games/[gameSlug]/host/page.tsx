import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireUser } from '@/server/auth';
import { getGame } from '@/server/games';
import { HostForm } from '@/components/rooms/forms';
import { GameArt } from '@/components/games/art';
import { RoomIssue } from '@/components/feedback/state';
export default async function Host({
  params,
}: {
  params: Promise<{ gameSlug: string }>;
}) {
  const { gameSlug } = await params;
  await requireUser('/games/' + gameSlug + '/host');
  const game = getGame(gameSlug);
  if (!game) notFound();
  if (game.availability === 'coming-soon')
    return <RoomIssue code="GAME_UNAVAILABLE" />;
  return (
    <section className="wrap section">
      <Link href={'/games/' + game.slug} className="text-link">
        <ArrowLeft size={17} /> {game.name}
      </Link>
      <h1>Host a game.</h1>
      <div className="host-grid">
        <HostForm game={game} />
        <div className="host-game">
          <GameArt art={game.art} />
          <h2>{game.name}</h2>
          <p>{game.description}</p>
        </div>
      </div>
    </section>
  );
}
