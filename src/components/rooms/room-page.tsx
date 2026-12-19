import { redirect } from 'next/navigation';
import { parseRoomCode } from '@/core/multiplayer/contracts';
import { RoomIssue } from '@/components/feedback/state';
import { requireUser } from '@/server/auth';
import { getRoom, isSnapshot } from '@/server/rooms';
import { getGame } from '@/server/games';
import { appOrigin } from '@/lib/supabase/server';
import { LiveRoom } from './live-room';
export async function RoomPage({
  roomCode,
  view,
}: {
  roomCode: string;
  view: 'lobby' | 'play';
}) {
  const code = parseRoomCode(roomCode);
  if (!code) return <RoomIssue code="INVALID_INVITE" />;
  const user = await requireUser('/room/' + code);
  const room = await getRoom(user.id, code);
  if (!isSnapshot(room)) return <RoomIssue code={room.code} roomCode={code} />;
  if (view === 'lobby' && room.status === 'playing')
    redirect('/room/' + code + '/play');
  if (view === 'play' && room.status === 'lobby')
    redirect('/room/' + code + '/lobby');
  const game = getGame(room.gameSlug);
  if (!game) return <RoomIssue code="GAME_UNAVAILABLE" />;
  return (
    <LiveRoom
      key={room.id + ':' + view}
      initial={room}
      view={view}
      game={game}
      invite={appOrigin() + '/room/' + code}
    />
  );
}
