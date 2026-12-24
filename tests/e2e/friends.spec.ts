import { expect, test } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test('friends can accept a request and join from a room invite popup', async ({
  browser,
  baseURL,
}) => {
  test.skip(!testDatabase, 'Requires isolated local Supabase.');
  if (!baseURL) throw new Error('Local origin required');
  const clients = testClients();
  const users = await Promise.all([
    testUser(clients, 'Friend Host'),
    testUser(clients, 'Friend Guest'),
  ]);
  const contexts = await Promise.all(
    users.map(async (user) => {
      const context = await browser.newContext({ baseURL });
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
    const [host, guest] = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    await Promise.all([host.goto('/games'), guest.goto('/games')]);
    await host.getByRole('button', { name: 'Friends', exact: true }).click();
    await host.getByRole('dialog').getByRole('textbox').fill(users[1].username);
    await host.getByRole('button', { name: 'Send Friend Request' }).click();
    await expect(host.getByText('Request sent', { exact: true })).toBeVisible();
    await guest.getByRole('button', { name: 'Friends, 1 pending' }).click();
    await guest.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(
      guest.getByRole('dialog').getByText(users[0].username, { exact: true }),
    ).toBeVisible();
    await guest
      .getByRole('dialog')
      .getByRole('button', { name: 'Close' })
      .click();
    await host.goto('/games/satti-atthi/host');
    await host.getByLabel('Room name').fill('Friends table');
    await host.getByRole('button', { name: 'Create Room' }).click();
    await expect(host).toHaveURL(/\/lobby$/);
    code = new URL(host.url()).pathname.split('/')[2];
    await host
      .getByRole('button', { name: 'Invite Friends', exact: true })
      .click();
    await host
      .getByRole('dialog')
      .getByRole('button', { name: 'Invite', exact: true })
      .click();
    await expect(host.getByText('Invite sent.', { exact: true })).toBeVisible();
    await guest
      .getByRole('complementary', { name: 'Game invitation' })
      .getByRole('button', { name: 'Join Game' })
      .click();
    await expect(guest).toHaveURL(host.url());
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
