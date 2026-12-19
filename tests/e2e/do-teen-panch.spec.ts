import { createServerClient } from '@supabase/ssr';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
} from '@playwright/test';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test.skip(!testDatabase, 'Requires isolated local Supabase test credentials');
test('three players finish two Do Teen Panch rounds with isolated hands', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('A test app origin is required');
  const origin = baseURL;
  const clients = testClients(),
    users: Awaited<ReturnType<typeof testUser>>[] = [],
    contexts: BrowserContext[] = [];
  let code: string | undefined;
  async function player(browser: Browser, name: string) {
    const user = await testUser(clients, name);
    users.push(user);
    const context = await browser.newContext({ baseURL: origin });
    contexts.push(context);
    const jar = new Map<string, string>();
    const ssr = createServerClient(clients.url, clients.key, {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (values) => {
          for (const { name, value } of values) jar.set(name, value);
        },
      },
    });
    const { error } = await ssr.auth.setSession(user.session);
    if (error) throw error;
    await context.addCookies(
      [...jar].map(([name, value]) => ({ name, value, url: origin })),
    );
    return { page: await context.newPage(), context, user };
  }

  try {
    const seats = await Promise.all(
      ['Host', 'Second', 'Third', 'Fourth'].map((name) =>
        player(browser, name),
      ),
    );
    const [host, second, third, fourth] = seats;
    await host.page.goto('/games/do-teen-panch/host');
    await host.page.getByLabel('Room name').fill('Every trick counts');
    await host.page.getByRole('button', { name: 'Create Room' }).click();
    await expect(host.page).toHaveURL(/\/lobby$/);
    code = new URL(host.page.url()).pathname.split('/')[2];
    for (const guest of [second, third]) {
      await guest.page.goto('/room/' + code);
      await expect(guest.page).toHaveURL(/\/lobby$/);
      await guest.page.getByRole('button', { name: 'Ready Up' }).click();
    }
    await fourth.page.goto('/room/' + code);
    await expect(fourth.page).toHaveURL(/\/full$/);
    await host.page.getByRole('button', { name: 'Start Game' }).click();
    for (const mate of [host, second, third])
      await expect(mate.page).toHaveURL(/\/play$/);
    type Public = import('@/games/do-teen-panch/definition').PublicState;
    type Private = import('@/games/do-teen-panch/definition').PrivateState;
    type Mate = typeof host;
    const snapshot = async (mate: Mate) => {
      const response = await mate.context.request.get('/api/rooms/' + code);
      expect(response.ok()).toBe(true);
      const { session } = (await response.json()) as {
        session: {
          id: string;
          version: number;
          publicState: Public;
          privateState: Private;
        };
      };
      return session;
    };
    const mateFor = (id: string) => seats.find((mate) => mate.user.id === id)!;
    const act = async (mate: Mate, data: unknown, status = 200) => {
      const session = await snapshot(mate);
      const response = await mate.context.request.post('/api/rooms/' + code, {
        headers: { origin },
        data: {
          op: 'action',
          sessionId: session.id,
          actionId: crypto.randomUUID(),
          expectedVersion: session.version,
          action: data,
        },
      });
      expect(response.status()).toBe(status);
    };
    test.setTimeout(240000);
    for (let round = 1; round <= 2; round++) {
      const state = await snapshot(host);
      expect(state.publicState.round).toBe(round);
      const hands = await Promise.all(
        [host, second, third].map((mate) => snapshot(mate)),
      );
      expect(hands.every((row) => row.privateState.hand.length === 10)).toBe(
        true,
      );
      expect(new Set(hands.flatMap((row) => row.privateState.hand)).size).toBe(
        30,
      );
      expect(state.publicState.players.every((p) => !('hand' in p))).toBe(true);
      const picker = mateFor(state.publicState.active);
      await picker.page.getByRole('button', { name: '♦ diamonds' }).click();
      await picker.page.getByRole('button', { name: 'Confirm Trump' }).click();
      await expect
        .poll(async () => (await snapshot(host)).publicState.trump)
        .toBe('diamonds');
      let current = (await snapshot(host)).publicState;
      while (current.phase === 'fetch') {
        const fetcher = mateFor(current.active);
        const tap = (await snapshot(fetcher)).privateState.tokens[0];
        await act(fetcher, { type: 'fetch_card', token: tap });
        const selected = (await snapshot(fetcher)).privateState.fetched!;
        await fetcher.page.reload();
        expect((await snapshot(fetcher)).privateState.fetched).toBe(selected);
        await act(fetcher, { type: 'return_card', card: 'NOT_A_CARD' }, 400);
        await act(fetcher, { type: 'return_card', card: selected });
        current = (await snapshot(host)).publicState;
      }
      for (let i = 0; i < 30; i++) {
        const active = mateFor((await snapshot(host)).publicState.active);
        const card = (await snapshot(active)).privateState.legal[0];
        await act(active, { type: 'play_card', card });
      }
      await expect
        .poll(async () => (await snapshot(second)).publicState.count)
        .toBe(10);
      for (const mate of [host, second, third])
        await expect(
          mate.page.getByRole('button', { name: 'End Game' }),
        ).toBeVisible();
      if (round === 1) {
        for (const mate of [host, second, third])
          await act(mate, { type: 'continue_round' });
      } else await act(second, { type: 'end_game' });
    }
    for (const mate of [host, second, third]) {
      await expect(
        mate.page.getByText('Final results', { exact: true }),
      ).toBeVisible();
      expect((await snapshot(mate)).publicState.history).toHaveLength(2);
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    if (code)
      await clients.admin
        .from('rooms')
        .delete()
        .eq('room_code', code)
        .throwOnError();
    await Promise.all(users.map((user) => user.delete()));
  }
});
