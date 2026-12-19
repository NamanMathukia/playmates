import 'server-only';
import { catalogue } from '@/games/catalogue';
export const devEnabled = () =>
  process.env.ENABLE_MULTIPLAYER_TEST_GAME === 'true';
export const listGames = () =>
  catalogue.filter(
    (game) => game.availability !== 'development' || devEnabled(),
  );
export const getGame = (slug: string) =>
  listGames().find((game) => game.slug === slug);
