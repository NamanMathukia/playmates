import { requireUser } from '@/server/auth';
import { JoinForm } from '@/components/rooms/forms';
export const metadata = { title: 'Join a room' };
export default async function Join() {
  await requireUser('/join');
  return (
    <section className="wrap section narrow">
      <div className="eyebrow accent">TAKE A SEAT</div>
      <h1>Join a room.</h1>
      <p className="lede">
        Enter the code or paste the invitation your host shared.
      </p>
      <JoinForm />
    </section>
  );
}
