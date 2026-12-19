import { redirect } from 'next/navigation';
import { identity } from '@/server/auth';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Gamepad2,
  Globe2,
  Link2,
  LockKeyhole,
  MonitorSmartphone,
  PartyPopper,
  Zap,
  Heart,
} from 'lucide-react';
import { TableArt } from '@/components/branding/table-art';
import { Entrance } from '@/components/branding/motion';
import { GameCard } from '@/components/games/card';
import { listGames } from '@/server/games';

const steps = [
  {
    icon: Gamepad2,
    title: 'Pick a game',
    body: 'Find something everyone’s in the mood for.',
  },
  {
    icon: Link2,
    title: 'Invite your friends',
    body: 'Make a private room and drop the link in the group chat.',
  },
  {
    icon: PartyPopper,
    title: 'Play together',
    body: 'Take your seats and let game night begin.',
  },
];
const features = [
  [MonitorSmartphone, 'Any device'],
  [LockKeyhole, 'Private rooms'],
  [Zap, 'Real-time multiplayer'],
  [Link2, 'Easy invitations'],
  [Globe2, 'No downloads'],
  [Heart, 'Free to play'],
] as const;
export default async function Home() {
  if (await identity()) redirect('/games');
  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <Entrance className="hero-copy">
            <div className="hero-kicker">
              <span /> BETTER TOGETHER.
            </div>
            <h1>
              Different places.
              <br />
              <em>Same game.</em>
            </h1>
            <p>
              Your favourite games. Your favourite people.
              <br className="desktop-break" /> One place.
            </p>
            <div className="actions">
              <Link className="button primary" href="/games">
                Start Playing <ArrowRight size={19} />
              </Link>
              <Link className="button outline" href="#games">
                Explore Games <ArrowUpRight size={17} />
              </Link>
            </div>
          </Entrance>
          <Entrance className="hero-visual">
            <TableArt />
          </Entrance>
        </div>
      </section>
      <section className="wrap section" id="games">
        <div className="section-top">
          <div>
            <div className="eyebrow accent">
              <Gamepad2 size={16} /> THE GAME SHELF
            </div>
            <h2>Find your next favourite.</h2>
          </div>
          <Link href="/games" className="text-link">
            View all games <ArrowRight size={17} />
          </Link>
        </div>
        <div className="game-grid">
          {listGames().map((game) => (
            <GameCard key={game.slug} game={game} preview />
          ))}
        </div>
      </section>
      <section className="how-section" id="how">
        <div className="wrap section">
          <h2>Game night in three steps.</h2>
          <div className="steps">
            {steps.map(({ icon: Icon, title, body }) => (
              <article key={title}>
                <div className="step-art">
                  <Icon size={36} strokeWidth={1.6} />
                  <span>✦</span>
                </div>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
          <div className="features">
            {features.map(([Icon, title]) => (
              <span key={title}>
                <Icon size={18} />
                {title}
              </span>
            ))}
          </div>
        </div>
      </section>
      <section className="wrap section">
        <div className="final-cta">
          <div>
            <h2>Save a seat for your mates.</h2>
            <p>Sign in to explore the game shelf and get the group together.</p>
          </div>
          <Link className="button primary" href="/games">
            Start Playing <ArrowRight size={18} />
          </Link>
        </div>
      </section>
    </>
  );
}
