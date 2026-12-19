import { getGame } from '@/server/games';
export async function GET(
  _: Request,
  { params }: { params: Promise<{ gameSlug: string }> },
) {
  const game = getGame((await params).gameSlug);
  return Response.json(
    game ? { code: 'OK', game } : { code: 'GAME_UNAVAILABLE' },
    { status: game ? 200 : 404 },
  );
}
