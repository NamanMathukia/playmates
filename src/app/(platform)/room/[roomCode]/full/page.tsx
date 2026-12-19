import { redirect } from 'next/navigation';
import { requireUser } from '@/server/auth';
import { enterRoom } from '@/server/rooms';
import { parseRoomCode } from '@/core/multiplayer/contracts';
import { RoomIssue } from '@/components/feedback/state';
import { FullActions } from '@/components/rooms/forms';
import { TableArt } from '@/components/branding/table-art';
export default async function Full({
  params,
}: {
  params: Promise<{ roomCode: string }>;
}) {
  const code = parseRoomCode((await params).roomCode);
  if (!code) return <RoomIssue code="INVALID_INVITE" />;
  const user = await requireUser('/room/' + code);
  const result = await enterRoom(user.id, code, false);
  if (result.code === 'ALREADY_MEMBER')
    redirect(
      '/room/' + code + (result.status === 'playing' ? '/play' : '/lobby'),
    );
  if (result.code !== 'ROOM_FULL' && result.code !== 'SEAT_AVAILABLE')
    return <RoomIssue code={result.code} roomCode={code} />;
  return (
    <section className="wrap section full-grid">
      <TableArt packed />
      <div>
        <p className="eyebrow accent">ROOM {code}</p>
        <h1>
          {result.code === 'ROOM_FULL'
            ? 'Oops! This table is packed.'
            : 'A seat might be free.'}
        </h1>
        <p className="lede">
          {result.code === 'ROOM_FULL'
            ? 'Your mates have filled every seat. Try again or find another table.'
            : 'Try again to see if you can claim the open seat.'}
        </p>
        {result.game && (
          <p>
            {result.game} · {result.count}/{result.capacity} seats occupied
          </p>
        )}
        <FullActions code={code} slug={result.slug} />
      </div>
    </section>
  );
}
