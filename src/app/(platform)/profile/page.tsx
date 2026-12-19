import { requireUser, profile } from '@/server/auth';
import { signOut } from '@/server/auth-actions';
import { Avatar, Submit } from '@/components/ui/controls';
export const metadata = { title: 'Profile' };
export default async function Profile({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const info = await profile(user.id);
  const { error } = await searchParams;
  return (
    <div className="wrap section">
      <h1>Your profile</h1>
      <div className="form-panel profile-panel">
        <Avatar name={info.display_name} url={info.avatar_url} />
        <h2>{info.display_name}</h2>
        <dl>
          <dt>Google account</dt>
          <dd>{user.email}</dd>
          <dt>Joined</dt>
          <dd>
            {new Intl.DateTimeFormat('en', {
              dateStyle: 'long',
              timeZone: 'UTC',
            }).format(new Date(info.created_at))}
          </dd>
        </dl>
        {error && (
          <p role="alert" className="notice">
            Sign-out failed. Please try again.
          </p>
        )}
        <form action={signOut}>
          <Submit pending="Signing out…" className="button outline">
            Sign Out
          </Submit>
        </form>
      </div>
    </div>
  );
}
