import { expect, test } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test('hosts Teen Patti, deals privately and syncs a turn across two browsers', async ({
  browser,
  baseURL,
}) => {
  test.skip(!testDatabase, 'Requires isolated local Supabase.');
  if (!baseURL) throw new Error('Local origin required');
  const clients = testClients();
  const users = await Promise.all([
    testUser(clients, 'Teen Patti Host'),
    testUser(clients, 'Teen Patti Guest'),
  ]);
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
  let room: string | undefined;
  try {
    const [host, guest] = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    await host.goto('/games/teen-patti/host');
    await host.getByLabel('Room name').fill('Teen Patti E2E');
    await host.getByLabel('Maximum players').selectOption('3');
    await host.getByLabel('Rounds', { exact: true }).fill('5');
    await host.getByRole('button', { name: 'Create Room' }).click();
    await expect(host).toHaveURL(/\/lobby$/);
    room = new URL(host.url()).pathname.split('/')[2];
    await guest.goto('/room/' + room);
    await expect(guest).toHaveURL(/\/lobby$/);
    await guest
      .getByRole('button', { name: 'Mark Ready', exact: true })
      .click();
    await host.getByRole('button', { name: 'Add Bot' }).click();
    await host.getByRole('button', { name: 'Start Game' }).click();
    for (const page of [host, guest]) {
      await expect(page).toHaveURL(/\/play$/);
      const personal = page.getByRole('region', {
        name: 'Your cards and actions',
      });
      await expect(
        personal.getByRole('img', { name: 'Face-down card' }),
      ).toHaveCount(3);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    const hand = host.getByRole('region', { name: 'Your cards and actions' });
    await hand.getByRole('button', { name: 'View Cards' }).click();
    await expect(hand.getByRole('img', { name: 'Face-down card' })).toHaveCount(
      0,
    );
    await expect(
      guest
        .getByRole('region', { name: 'Your cards and actions' })
        .getByRole('img', { name: 'Face-down card' }),
    ).toHaveCount(3);
    const turnPages = [host, guest];
    await expect
      .poll(async () =>
        (
          await Promise.all(
            turnPages.map((page) =>
              page
                .getByRole('button', { name: 'Play', exact: true })
                .isVisible(),
            ),
          )
        ).some(Boolean),
      )
      .toBe(true);
    const turn = (await host
      .getByRole('button', { name: 'Play', exact: true })
      .isVisible())
      ? host
      : guest;
    const observer = turn === host ? guest : host;
    const pot = observer
      .getByRole('region', { name: 'Round pot' })
      .locator('strong')
      .first();
    const before = await pot.textContent();
    await turn.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(pot).not.toHaveText(before!);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    if (room)
      await clients.admin
        .from('rooms')
        .delete()
        .eq('room_code', room)
        .throwOnError();
    await Promise.all(users.map((user) => user.delete()));
  }
});
