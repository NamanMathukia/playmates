import { createServerClient } from '@supabase/ssr';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
} from '@playwright/test';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test.skip(!testDatabase, 'Requires isolated local Supabase test credentials');
test('private tables synchronize across independent browser sessions', async ({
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
    const a = await player(browser, 'Host Mate'),
      b = await player(browser, 'Guest Mate'),
      c = await player(browser, 'Extra Mate');
    await a.page.goto('/games/multiplayer-test/host');
    await a.page.getByLabel('Room name').fill('Game Night');
    await a.page.getByLabel('Maximum players').selectOption('2');
    await a.page.getByRole('button', { name: 'Create Room' }).click();
    await expect(a.page).toHaveURL(/\/room\/[A-Z0-9]{8}\/lobby$/);
    code = new URL(a.page.url()).pathname.split('/')[2];
    const invite = '/room/' + code;
    await b.page.goto(invite);
    await expect(b.page).toHaveURL(/\/lobby$/);
    await expect(a.page.getByText('Guest Mate', { exact: true })).toBeVisible();
    await c.page.goto(invite);
    await expect(
      c.page.getByRole('heading', { name: 'Oops! This table is packed.' }),
    ).toBeVisible();
    await b.page.goto(invite);
    await expect(b.page).toHaveURL(/\/lobby$/);
    const denied = await b.context.request.post('/api/rooms/' + code, {
      headers: { origin },
      data: { op: 'start' },
    });
    expect(denied.status()).toBe(403);
    await expect(
      a.page.getByRole('button', { name: 'Start Game' }),
    ).toBeDisabled();
    await b.page.getByRole('button', { name: 'Ready Up' }).click();
    await expect(
      a.page.getByRole('button', { name: 'Start Game' }),
    ).toBeEnabled();
    await a.page.getByRole('button', { name: 'Start Game' }).click();
    await expect(b.page).toHaveURL(/\/play$/);
    await a.page.getByRole('button', { name: 'Add One' }).click();
    await expect(b.page.getByLabel('Shared count')).toHaveText('1');
    await expect(b.page.getByText('Your contributions')).toContainText('0');
    await b.page.reload();
    await expect(b.page.getByLabel('Shared count')).toHaveText('1');
    await b.context.setOffline(true);
    await expect(b.page.getByText('Offline', { exact: true })).toBeVisible();
    await a.page.getByRole('button', { name: 'Add One' }).click();
    await b.context.setOffline(false);
    await expect(b.page.getByLabel('Shared count')).toHaveText('2');
    await a.page.getByRole('button', { name: 'Leave Room' }).click();
    await expect(
      b.page.getByRole('button', { name: 'Return to Lobby' }),
    ).toBeVisible();
    await b.page.getByRole('button', { name: 'Return to Lobby' }).click();
    await expect(b.page).toHaveURL(/\/lobby$/);
    const privateRows = await c.user.client
      .from('game_private_states')
      .select('*');
    expect(privateRows.data).toEqual([]);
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
