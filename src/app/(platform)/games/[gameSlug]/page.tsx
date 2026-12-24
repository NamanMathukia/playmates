import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, ArrowLeft, Users, DoorOpen, Plus } from 'lucide-react';
import { BeginnerGuide } from '@/games/beginner-guide';
import { getGame } from '@/server/games';
import { availabilityName, categoryName } from '@/games/catalogue';
import { MangooseRules } from '@/games/mangoose/help';
import { PokerRules, PokerTutorial } from '@/games/poker/help';
import { TeenPattiRules } from '@/games/teen-patti/options';
import { RummyRules } from '@/games/rummy/help';
import { GameArt } from '@/components/games/art';
export default async function Details({
  params,
}: {
  params: Promise<{ gameSlug: string }>;
}) {
  const { gameSlug } = await params;
  const game = getGame(gameSlug);
  if (!game) notFound();
  return (
    <div className="wrap section">
      <Link className="text-link" href="/games">
        <ArrowLeft size={17} /> Game Shelf
      </Link>
      <div className="detail-grid">
        <div className="detail-art">
          <GameArt art={game.art} />
        </div>
        <div>
          <span className={'badge ' + game.availability}>
            {availabilityName(game)}
          </span>
          <h1>{game.name}</h1>
          <p className="lede">{game.description}</p>
          <div className="game-meta">
            <span>
              <Users size={17} />{' '}
              {game.min === game.max ? game.min : game.min + '–' + game.max}{' '}
              players
            </span>
            <span>{categoryName(game.category)}</span>
            {game.duration && <span>{game.duration}</span>}
            {game.rules && (
              <a className="text-link" href="#how-to-play">
                How to play
              </a>
            )}
          </div>
        </div>
      </div>
      {game.availability !== 'coming-soon' && (
        <div className="mode-grid">
          {game.slug === 'do-teen-panch' && (
            <Link className="mode" href="/practice/do-teen-panch">
              <h2>Play against bots</h2>
              <p>Play privately on this device with two configurable bots.</p>
            </Link>
          )}
          {game.slug === 'rummy' && (
            <Link className="mode" href="/practice/rummy">
              <h2>Learn to play Rummy</h2>
              <p>
                Practice drawing, grouping and declaring in a guided lesson.
              </p>
            </Link>
          )}
          <Link
            className="mode host-mode"
            href={'/games/' + game.slug + '/host'}
          >
            <Plus size={28} />
            <h2>
              {game.slug === 'do-teen-panch'
                ? 'Play with friends'
                : game.slug === 'satti-atthi'
                  ? 'Play with a friend or bot'
                  : 'Host Game'}
            </h2>
            <p>
              Create a private room. Invite friends or add bots in the lobby.
            </p>
            <ArrowRight size={20} />
          </Link>
          <Link className="mode" href={'/join?game=' + game.slug}>
            <DoorOpen size={28} />
            <h2>Join Game</h2>
            <p>Use the room code your host shared.</p>
            <ArrowRight size={20} />
          </Link>
        </div>
      )}
      {game.rules && (
        <section className="subsection" id="how-to-play">
          <h2>How to play</h2>
          <BeginnerGuide slug={game.slug} />
          {['mangoose', 'rummy', 'poker', 'teen-patti'].includes(game.slug) && (
            <details className="form-panel">
              <summary>Full rules and special cases</summary>
              {game.slug === 'mangoose' && <MangooseRules />}
              {game.slug === 'rummy' && <RummyRules />}
              {game.slug === 'poker' && <PokerRules />}
              {game.slug === 'teen-patti' && <TeenPattiRules />}
            </details>
          )}
          {game.slug === 'poker' && <PokerTutorial />}
          {game.availability === 'development' && <p>{game.rules}</p>}
        </section>
      )}
    </div>
  );
}
