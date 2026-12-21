import { expect, test } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test('Poker deals privately, supports spectators and syncs a two-player hand', async ({
  browser,
  baseURL,
}) => {
  test.skip(!testDatabase, 'Requires isolated local Supabase.');
  if (!baseURL) throw new Error('Local origin required');
  const clients = testClients();
  const users = await Promise.all(
    ['Poker Host', 'Poker Guest', 'Poker Watcher'].map((name) =>
      testUser(clients, name),
    ),
  );
  const contexts = await Promise.all(
    users.map(async (user) => {
      const context = await browser.newContext({
        baseURL,
        viewport: { width: 390, height: 844 },
      });
      await context.addCookies([
        {
          name: sessionCookie,
          value: user.token,
          url: baseURL,
          httpOnly: true,
        },
      ]);
      return context;
    }),
  );
  let code: string | undefined;
  try {
    const [host, guest, watcher] = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    await host.goto('/games/poker/host');
    await expect(host.getByLabel('Maximum players')).toHaveValue('6');
    await host.getByLabel('Maximum players').selectOption('2');
    await host.getByLabel('Room name').fill('Poker browser test');
    await host.getByRole('button', { name: 'Create Room' }).click();
    await expect(host).toHaveURL(/\/lobby$/);
    code = new URL(host.url()).pathname.split('/')[2];
    await guest.goto('/room/' + code);
    await expect(guest).toHaveURL(/\/lobby$/);
    await guest.getByRole('button', { name: 'Ready Up', exact: true }).click();
    await watcher.goto('/room/' + code + '?watch=1');
    await expect(watcher).toHaveURL(/\/lobby$/);
    await host.getByRole('button', { name: 'Start Game' }).click();
    for (const page of [host, guest, watcher])
      await expect(page).toHaveURL(/\/play$/);
    for (const page of [host, guest]) {
      await expect(
        page
          .getByRole('region', { name: 'Your cards and actions' })
          .getByRole('img'),
      ).toHaveCount(2);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    const observer = await contexts[2].request.get('/api/rooms/' + code);
    const snapshot = await observer.json();
    expect(snapshot.spectator).toBe(true);
    expect(snapshot.session.privateState).toBeNull();
    expect(JSON.stringify(snapshot)).not.toMatch(/"hole"|"burns"|"deck"/);
    const active = snapshot.session.publicState.active;
    const actor = active === users[0].id ? host : guest;
    await actor.getByRole('button', { name: 'Fold', exact: true }).click();
    await expect(
      watcher.getByRole('region', { name: 'Hand result' }),
    ).toContainText('Uncontested hand');
    await expect(
      watcher.getByRole('button', { name: 'Fold', exact: true }),
    ).toHaveCount(0);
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
