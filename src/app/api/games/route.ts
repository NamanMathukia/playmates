import { listGames } from '@/server/games';
export function GET() {
  return Response.json({ code: 'OK', games: listGames() });
}
