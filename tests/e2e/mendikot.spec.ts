import { expect, test } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import type {
  Action,
  PrivateState,
  PublicState,
} from '../../src/games/mendikot/definition';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test.skip(!testDatabase, 'Requires an isolated local Supabase stack.');
for (const mode of ['open', 'cut'] as const) {
  test(
    'Mendikot ' + mode + ' trump plays a full round with bots',
    async ({ browser, baseURL }) => {
      test.setTimeout(240_000);
      if (!baseURL) throw new Error('Local test origin required');
      const clients = testClients();
      const host = await testUser(clients, 'Mendikot Host');
      const context = await browser.newContext({
        baseURL,
        viewport: { width: 390, height: 844 },
      });
      let code: string | undefined;
      try {
        await context.addCookies([
          {
            name: sessionCookie,
            value: host.token,
            url: baseURL,
            httpOnly: true,
          },
        ]);
        const page = await context.newPage();
        await page.goto('/games/mendikot/host');
        await page.getByLabel('Room name').fill('Mendikot E2E');
        await page.getByLabel('Trump mode').selectOption(mode);
        await page.getByRole('button', { name: 'Create Room' }).click();
        await expect(page).toHaveURL(/\/lobby$/);
        code = new URL(page.url()).pathname.split('/')[2];
        await page.getByRole('button', { name: 'Take Seat 4' }).click();
        await expect(page.getByText(/\(you\).*Team B/)).toBeVisible();
        for (let i = 0; i < 3; i++) {
          await page.getByRole('button', { name: 'Add Bot' }).click();
          await expect(
            page.getByText(new RegExp(i + 2 + '/4 players')),
          ).toBeVisible();
        }
        await page.getByRole('button', { name: 'Start Game' }).click();
        await expect(page).toHaveURL(/\/play$/);
        const snapshot = async () => {
          const r = await context.request.get('/api/rooms/' + code);
          expect(r.ok()).toBe(true);
          const body = (await r.json()) as {
            session: {
              id: string;
              version: number;
              publicState: PublicState;
              privateState: PrivateState;
            };
          };
          return body.session;
        };
        const first = await snapshot();
        expect(first.publicState.mode).toBe(mode);
        expect(first.privateState.hand).toHaveLength(13);
        await expect(
          page.getByRole('region', { name: 'Team scoreboard' }),
        ).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true);
        await page.reload();
        expect((await snapshot()).privateState.hand.map((c) => c.id)).toEqual(
          first.privateState.hand.map((c) => c.id),
        );
        for (let i = 0; i < 15; i++) {
          await expect
            .poll(
              async () => {
                const s = (await snapshot()).publicState;
                return s.phase === 'vote' || s.active === host.id;
              },
              { timeout: 40_000 },
            )
            .toBe(true);
          const session = await snapshot();
          const s = session.publicState;
          if (s.phase === 'vote') break;
          const hand = session.privateState;
          const action: Action =
            s.phase === 'trump'
              ? { type: 'select_trump', suit: 'hearts' }
              : { type: 'play_card', card: hand.legal[0] };
          if (action.type === 'play_card') {
            const playable = page
              .getByRole('region', { name: 'Your hand' })
              .locator('button[data-card-action="play"]');
            await expect(playable).toHaveCount(hand.legal.length);
          }
          const res = await context.request.post('/api/rooms/' + code, {
            headers: { origin: baseURL },
            data: {
              op: 'action',
              sessionId: session.id,
              expectedVersion: session.version,
              actionId: crypto.randomUUID(),
              action,
            },
          });
          expect(res.status()).toBe(200);
        }
        const result = (await snapshot()).publicState;
        expect(result.phase).toBe('vote');
        expect(result.history).toHaveLength(1);
        expect(result.completed.length).toBeLessThanOrEqual(13);
        await expect(
          page.getByRole('button', { name: 'Play Again' }),
        ).toBeVisible();
        await page.getByRole('button', { name: 'Finish Session' }).click();
        await expect
          .poll(async () => (await snapshot()).publicState.phase)
          .toBe('complete');
      } finally {
        await context.close();
        if (code)
          await clients.admin
            .from('rooms')
            .delete()
            .eq('room_code', code)
            .throwOnError();
        await host.delete();
      }
    },
  );
}
