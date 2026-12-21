import { requireUser, profile } from '@/server/auth';
import { database } from '@/lib/supabase/server';
import { Avatar } from '@/components/ui/controls';
import { PokerStatistics } from '@/games/poker/statistics';
import { PlayerSettings } from '@/components/identity/player-settings';
export const metadata = { title: 'Profile' };
const date = (value: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(value));
export default async function Profile({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser('/profile');
  const [info, summary, { error }, rummy, poker] = await Promise.all([
    profile(user.id),
    database().rpc('player_match_summary', { p_actor: user.id }),
    searchParams,
    database().rpc('rummy_profile_summary', { p_actor: user.id }),
    database().rpc('poker_profile_summary', { p_actor: user.id }),
  ]);
  if (summary.error) throw new Error('Player statistics unavailable');
  const stats = summary.data as {
    played: number;
    won: number;
    recent: { date: string; won: boolean; rounds: number }[];
  };
  const rummyStats = rummy.data as {
    matches: number;
    wins: number;
    rounds: number;
    roundWins: number;
    penalty: number;
    best: number | null;
    valid: number;
    invalid: number;
    first: number;
    middle: number;
  } | null;
  return (
    <div className="wrap section">
      <h1>Your profile</h1>
      <div className="form-panel profile-panel">
        <Avatar name={info.username} style={info.avatar_style} />
        <h2>{info.username}</h2>
        <dl>
          <dt>Joined</dt>
          <dd>{date(info.created_at)}</dd>
          <dt>Completed games</dt>
          <dd>{stats.played}</dd>
          <dt>Wins</dt>
          <dd>{stats.won}</dd>
          <dt>Win rate</dt>
          <dd>
            {stats.played
              ? Math.round((stats.won * 100) / stats.played) + '%'
              : 'No completed games yet'}
          </dd>
        </dl>
        {stats.recent.length > 0 && (
          <section>
            <h3>Recent matches</h3>
            <ul>
              {stats.recent.map((match, index) => (
                <li key={match.date + index}>
                  {date(match.date)} · {match.rounds}{' '}
                  {match.rounds === 1 ? 'round' : 'rounds'}
                  {match.won ? ' · Win' : ''}
                </li>
              ))}
            </ul>
          </section>
        )}
        {rummyStats && rummyStats.matches > 0 && (
          <section>
            <h3>Rummy</h3>
            <p>
              {rummyStats.wins}/{rummyStats.matches} matches won ·{' '}
              {Math.round((rummyStats.wins / rummyStats.matches) * 100)}% win
              rate · best score {rummyStats.best}
            </p>
            <p>
              {rummyStats.roundWins}/{rummyStats.rounds} rounds won ·{' '}
              {rummyStats.penalty} penalty points ·{' '}
              {(rummyStats.penalty / Math.max(1, rummyStats.rounds)).toFixed(1)}{' '}
              per round
            </p>
            <p>
              {rummyStats.valid} valid / {rummyStats.invalid} invalid
              declarations · {rummyStats.first} first / {rummyStats.middle}{' '}
              middle drops
            </p>
          </section>
        )}
        {error && (
          <p role="alert" className="notice">
            Sign-out failed. Please try again.
          </p>
        )}
        {poker.data?.played > 0 && <PokerStatistics stats={poker.data} />}
        <PlayerSettings initialAvatar={info.avatar_style} />
      </div>
    </div>
  );
}
