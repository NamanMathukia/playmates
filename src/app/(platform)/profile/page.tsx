import { requireUser, profile } from '@/server/auth';
import { database } from '@/lib/supabase/server';
import { Avatar } from '@/components/ui/controls';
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
  const [info, summary, { error }] = await Promise.all([
    profile(user.id),
    database().rpc('player_match_summary', { p_actor: user.id }),
    searchParams,
  ]);
  if (summary.error) throw new Error('Player statistics unavailable');
  const stats = summary.data as {
    played: number;
    won: number;
    recent: { date: string; won: boolean; rounds: number }[];
  };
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
        {error && (
          <p role="alert" className="notice">
            Sign-out failed. Please try again.
          </p>
        )}
        <PlayerSettings initialAvatar={info.avatar_style} />
      </div>
    </div>
  );
}
