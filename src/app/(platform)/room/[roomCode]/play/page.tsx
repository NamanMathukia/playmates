import { RoomPage } from '@/components/rooms/room-page';
export default async function Play({
  params,
}: {
  params: Promise<{ roomCode: string }>;
}) {
  return <RoomPage roomCode={(await params).roomCode} view="play" />;
}
