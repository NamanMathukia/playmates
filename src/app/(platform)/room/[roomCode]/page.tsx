import { parseRoomCode } from '@/core/multiplayer/contracts';
import { requireUser } from '@/server/auth';
import { AutoJoin } from '@/components/rooms/forms';
import { RoomIssue } from '@/components/feedback/state';
export default async function Invite({
  params,
}: {
  params: Promise<{ roomCode: string }>;
}) {
  const code = parseRoomCode((await params).roomCode);
  if (!code) return <RoomIssue code="INVALID_INVITE" />;
  await requireUser('/room/' + code);
  return <AutoJoin roomCode={code} />;
}
