import { parseRoomCode } from '@/core/multiplayer/contracts';
import { requireUser } from '@/server/auth';
import { AutoJoin } from '@/components/rooms/forms';
import { RoomIssue } from '@/components/feedback/state';
export default async function Invite({
  params,
  searchParams,
}: {
  params: Promise<{ roomCode: string }>;
  searchParams: Promise<{ watch?: string }>;
}) {
  const code = parseRoomCode((await params).roomCode);
  if (!code) return <RoomIssue code="INVALID_INVITE" />;
  const watch = (await searchParams).watch === '1';
  await requireUser('/room/' + code + (watch ? '?watch=1' : ''));
  return <AutoJoin roomCode={code} watch={watch} />;
}
