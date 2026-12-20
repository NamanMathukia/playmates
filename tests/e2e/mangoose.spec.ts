import { expect, test, type BrowserContext } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import type {
  PublicState,
  PrivateState,
} from '../../src/games/mangoose/definition';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test.skip(!testDatabase, 'Requires an isolated local Supabase stack.');
test('Mangoose preserves a revealed card and scopes penalty cards to the caller', async ({
  browser,
  baseURL,
}) => {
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
    return { user, page: await context.newPage(), context };
  }
  type Player = Awaited<ReturnType<typeof player>>;
  async function snapshot(player: Player) {
    const response = await player.context.request.get('/api/rooms/' + code);
    expect(response.ok()).toBe(true);
    return (
      (await response.json()) as {
        session: {
          id: string;
          version: number;
          publicState: PublicState;
          privateState: PrivateState;
        };
      }
    ).session;
  }
  try {
    const host = await player('Host');
    const guest = await player('Guest');
    await host.page.goto('/games/mangoose/host');
    await host.page.getByLabel('Room name').fill('Mangoose E2E');
    await host.page.getByLabel('Maximum players').selectOption('2');
    await host.page.getByRole('button', { name: 'Create Room' }).click();
    await expect(host.page).toHaveURL(/\/lobby$/);
    code = new URL(host.page.url()).pathname.split('/')[2];
    await guest.page.goto('/room/' + code);
    await expect(guest.page).toHaveURL(/\/lobby$/);
    await guest.page.getByRole('button', { name: 'Ready Up' }).click();
    await host.page.getByRole('button', { name: 'Start Game' }).click();
    await expect(host.page).toHaveURL(/\/play$/);
    await expect(guest.page).toHaveURL(/\/play$/);
    await expect
      .poll(async () => (await snapshot(host)).publicState.phase)
      .toBe('play');
    const opening = await snapshot(host);
    const actor = opening.publicState.active === host.user.id ? host : guest;
    const caller = actor === host ? guest : host;
    expect(opening.privateState.hiddenCount).toBe(26);
    expect(opening.publicState).not.toHaveProperty('hidden');
    expect(JSON.stringify(opening.publicState)).not.toMatch(
      /hiddenCount|playedCount|observations/,
    );
    await actor.page.getByRole('button', { name: 'Reveal Card' }).click();
    await expect(
      caller.page.getByRole('button', { name: 'Call Mangoose' }),
    ).toBeEnabled();
    const before = await snapshot(caller);
    await caller.page.getByRole('button', { name: 'Call Mangoose' }).click();
    await expect(
      caller.page.getByText('Incorrect Mangoose call'),
    ).toBeVisible();
    await expect(actor.page.getByText('Incorrect Mangoose call')).toBeVisible();
    const after = await snapshot(caller);
    expect(after.privateState.payment?.cards).toHaveLength(1);
    const seen = await snapshot(actor);
    expect(seen.privateState.payment).toBeNull();
    expect(JSON.stringify(seen.publicState)).not.toContain(
      after.privateState.payment!.cards[0].id,
    );
    expect(seen.publicState.revealed).toEqual(before.publicState.revealed);
    const stale = await caller.context.request.post('/api/rooms/' + code, {
      headers: { origin: baseURL },
      data: {
        op: 'action',
        sessionId: after.id,
        expectedVersion: before.version,
        actionId: crypto.randomUUID(),
        action: {
          type: 'call_mangoose',
          window: before.publicState.window!.id,
        },
      },
    });
    expect(await stale.json()).toMatchObject({ code: 'MANGOOSE_EXPIRED' });
    await actor.page.reload();
    await expect(
      actor.page.getByLabel('Revealed card', { exact: true }),
    ).toBeVisible();
    const restored = await snapshot(actor);
    expect(restored.publicState.revealed).toEqual(before.publicState.revealed);
    expect(
      await actor.page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await actor.page
      .getByLabel('Revealed card', { exact: true })
      .getByRole('button', { name: /Select/ })
      .click();
    await actor.page.getByRole('button', { name: 'Place on My Pile' }).click();
    await expect
      .poll(async () => (await snapshot(caller)).publicState.active)
      .toBe(caller.user.id);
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
