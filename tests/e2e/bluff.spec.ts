import { expect, test, type BrowserContext } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import type {
  PublicState,
  PrivateState,
} from '../../src/games/bluff/definition';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test.skip(!testDatabase, 'Requires an isolated local Supabase stack.');
test('two Bluff players can challenge, reconnect and unanimously replay', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  if (!baseURL) throw new Error('Local origin required');
  const clients = testClients();
  const users: Awaited<ReturnType<typeof testUser>>[] = [];
  const contexts: BrowserContext[] = [];
  let code: string | undefined;
  async function player(name: string) {
    const user = await testUser(clients, name);
    users.push(user);
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
    });
    contexts.push(context);
    await context.addCookies([
      { name: sessionCookie, value: user.token, url: baseURL!, httpOnly: true },
    ]);
    return { user, context, page: await context.newPage() };
  }
  type Seat = Awaited<ReturnType<typeof player>>;
  async function snap(seat: Seat) {
    const response = await seat.context.request.get('/api/rooms/' + code);
    expect(response.ok()).toBe(true);
    return (
      (await response.json()) as {
        session: {
          publicState: PublicState;
          privateState: PrivateState;
          id: string;
          version: number;
        };
      }
    ).session;
  }
  try {
    const host = await player('Host');
    const guest = await player('Guest');
    await host.page.goto('/games/bluff/host');
    await host.page.getByLabel('Room name').fill('Bluff E2E');
    await host.page.getByLabel('Maximum players').selectOption('2');
    await host.page.getByLabel('Number of decks').fill('4');
    await host.page.getByRole('button', { name: 'Create Room' }).click();
    await expect(host.page).toHaveURL(/\/lobby$/);
    code = new URL(host.page.url()).pathname.split('/')[2];
    await guest.page.goto('/room/' + code);
    await expect(guest.page).toHaveURL(/\/lobby$/);
    await guest.page.getByRole('button', { name: 'Ready Up' }).click();
    await host.page.getByRole('button', { name: 'Start Game' }).click();
    await expect(host.page).toHaveURL(/\/play$/);
    await expect(guest.page).toHaveURL(/\/play$/);
    const initial = await snap(host);
    const opener = initial.publicState.active === host.user.id ? host : guest;
    const opponent = opener === host ? guest : host;
    const opening = await snap(opener);
    expect(opening.privateState.hand).toHaveLength(104);
    expect(
      await opener.page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const wrong = opening.privateState.hand
      .filter((c) => c.rank !== 'A')
      .slice(0, 2);
    for (const card of wrong) {
      const button = opener.page.getByRole('button', {
        name: card.rank + ' of ' + card.suit,
        exact: true,
      });
      await button
        .and(opener.page.locator('[aria-pressed=false]'))
        .first()
        .click();
    }
    await opener.page.getByLabel('Declared rank').selectOption('A');
    await opener.page.getByRole('button', { name: 'Play 2 Aces' }).click();
    await expect(
      opponent.page.getByRole('button', { name: 'Call Bluff' }),
    ).toBeVisible();
    const before = await snap(opponent);
    for (const card of opening.privateState.hand)
      expect(JSON.stringify(before)).not.toContain(card.id);
    await opponent.page.getByRole('button', { name: 'Call Bluff' }).click();
    const region = opponent.page.getByRole('region', {
      name: 'Challenge selection',
    });
    await expect(region.getByRole('button', { name: /^Card / })).toHaveCount(2);
    const waiting = await snap(opponent);
    expect((await snap(opener)).privateState.challengeTokens).toEqual([]);
    await opponent.page.reload();
    expect((await snap(opponent)).privateState.challengeTokens).toEqual(
      waiting.privateState.challengeTokens,
    );
    await region.getByRole('button', { name: 'Card 1', exact: true }).click();
    await region.getByRole('button', { name: 'Reveal Selected Card' }).click();
    await expect(
      opener.page.getByRole('heading', {
        name: 'Selected card did not match — challenge successful',
      }),
    ).toBeVisible();
    await expect(
      opener.page
        .getByRole('region', { name: 'Challenge result' })
        .getByRole('img'),
    ).toHaveCount(2);
    await opener.page.reload();
    expect((await snap(opener)).privateState.hand).toHaveLength(104);
    await expect(
      opponent.page.getByRole('button', { name: 'Select All' }),
    ).toBeVisible();
    await opponent.page.getByRole('button', { name: 'Select All' }).click();
    await opponent.page.getByLabel('Declared rank').selectOption('K');
    await opponent.page.getByRole('button', { name: 'Play 104 Kings' }).click();
    await opener.page
      .getByRole('button', { name: 'Pass', exact: true })
      .click();
    await expect
      .poll(async () => (await snap(opener)).publicState.passes)
      .toHaveLength(1);
    await opener.page
      .getByRole('button', { name: 'Pass', exact: true })
      .click();
    await expect(
      opponent.page.getByRole('region', { name: 'Final rankings' }),
    ).toBeVisible();
    await opponent.page.getByRole('button', { name: 'Play Again' }).click();
    await expect(opponent.page.getByText('1/2 ready to replay')).toBeVisible();
    await opener.page.getByRole('button', { name: 'Play Again' }).click();
    await expect
      .poll(async () => (await snap(opponent)).publicState.phase)
      .toBe('play');
    const replay = await snap(opponent);
    expect(replay.privateState.hand).toHaveLength(104);
    expect(replay.publicState.games).toBe(1);
    expect(
      replay.publicState.seats.reduce((sum, seat) => sum + seat.total.wins, 0),
    ).toBe(1);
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
