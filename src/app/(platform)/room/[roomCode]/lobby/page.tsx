import { RoomPage } from '@/components/rooms/room-page';
export default async function Lobby({
  params,
}: {
  params: Promise<{ roomCode: string }>;
}) {
  return <RoomPage roomCode={(await params).roomCode} view="lobby" />;
}
