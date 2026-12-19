import { expect, test, type BrowserContext } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import type {
  Action,
  PrivateState,
  PublicState,
} from '../../src/games/satti-atthi/definition';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test.skip(!testDatabase, 'Requires isolated local Supabase test credentials');
for (const opponent of ['human', 'bot'] as const) {
  test(
    'Satti Atthi finishes with a ' + opponent + ' opponent',
    async ({ browser, baseURL }) => {
      test.setTimeout(240_000);
      if (!baseURL) throw new Error('Test app origin is required');
      const clients = testClients();
      const users: Awaited<ReturnType<typeof testUser>>[] = [];
      const contexts: BrowserContext[] = [];
      let code: string | undefined;
      async function player(name: string) {
        const user = await testUser(clients, name);
        users.push(user);
        const context = await browser.newContext({ baseURL });
        contexts.push(context);
        await context.addCookies([
          {
            name: sessionCookie,
            value: user.token,
            url: baseURL!,
            httpOnly: true,
          },
        ]);
        return { page: await context.newPage(), context, id: user.id };
      }
      type Player = Awaited<ReturnType<typeof player>>;
      async function snapshot(mate: Player) {
        const response = await mate.context.request.get('/api/rooms/' + code);
        expect(response.ok()).toBe(true);
        const data = (await response.json()) as {
          session: {
            id: string;
            version: number;
            publicState: PublicState;
            privateState: PrivateState;
          };
        };
        return data.session;
      }
      async function act(
        mate: Player,
        action: Action,
        settings?: { version?: number; id?: string; status?: number },
      ) {
        const session = await snapshot(mate);
        const response = await mate.context.request.post('/api/rooms/' + code, {
          headers: { origin: baseURL! },
          data: {
            op: 'action',
            sessionId: session.id,
            actionId: settings?.id ?? crypto.randomUUID(),
            expectedVersion: settings?.version ?? session.version,
            action,
          },
        });
        expect(response.status()).toBe(settings?.status ?? 200);
      }
      try {
        const host = await player('Host');
        const guest = opponent === 'human' ? await player('Guest') : null;
        await host.page.goto('/games/satti-atthi/host');
        await host.page.getByLabel('Room name').fill('Satti Atthi E2E');
        await host.page.getByRole('button', { name: 'Create Room' }).click();
        await expect(host.page).toHaveURL(/\/lobby$/);
        code = new URL(host.page.url()).pathname.split('/')[2];
        if (guest) {
          await guest.page.goto('/room/' + code);
          await expect(guest.page).toHaveURL(/\/lobby$/);
          await guest.page.getByRole('button', { name: 'Ready Up' }).click();
        } else {
          await host.page.getByRole('button', { name: 'Add Bot' }).click();
        }
        const outsider = await player('Outsider');
        await outsider.page.goto('/room/' + code);
        await expect(outsider.page).toHaveURL(/\/full$/);
        await host.page.getByRole('button', { name: 'Start Game' }).click();
        await expect(host.page).toHaveURL(/\/play$/);
        if (guest) await expect(guest.page).toHaveURL(/\/play$/);

        for (let round = 1; round <= (guest ? 2 : 1); round++) {
          const initial = await snapshot(host);
          expect(initial.publicState.round).toBe(round);
          expect(initial.privateState.hand).toHaveLength(5);
          if (guest) {
            expect(initial.publicState.phase).toBe('trump');
            const other = await snapshot(guest);
            expect(other.privateState.hand).toHaveLength(5);
            expect(
              other.privateState.hand.every((x) =>
                initial.privateState.hand.every((y) => y.card !== x.card),
              ),
            ).toBe(true);
            const picker =
              initial.publicState.active === host.id ? host : guest;
            await picker.page
              .getByRole('button', { name: '♦ diamonds' })
              .click();
            await expect(
              picker.page.getByRole('button', { name: '♦ diamonds' }),
            ).toHaveAttribute('aria-pressed', 'true');
            await picker.page
              .getByRole('button', { name: 'Confirm Trump' })
              .click();
          } else if (
            initial.publicState.phase === 'trump' &&
            initial.publicState.active === host.id
          ) {
            await act(host, { type: 'select_trump', suit: 'diamonds' });
          }

          let actions = 0;
          while ((await snapshot(host)).publicState.phase !== 'vote') {
            expect(actions++).toBeLessThan(55);
            let publicView = (await snapshot(host)).publicState;
            if (!guest && publicView.active !== host.id) {
              await expect
                .poll(async () => {
                  publicView = (await snapshot(host)).publicState;
                  return (
                    publicView.active === host.id || publicView.phase === 'vote'
                  );
                })
                .toBe(true);
              if (publicView.phase === 'vote') break;
            }
            const actor = publicView.active === host.id ? host : guest!;
            const session = await snapshot(actor);
            if (publicView.phase === 'fetch') {
              const position = session.privateState.fetch.find(
                (id) => id >= 10,
              )!;
              await act(actor, { type: 'fetch_card', position });
              const inspection = (await snapshot(actor)).privateState.fetched;
              expect(inspection).toBeTruthy();
              await actor.page.reload();
              await expect(
                actor.page.getByRole('region', {
                  name: 'Privately inspected card',
                }),
              ).toBeVisible();
              expect((await snapshot(actor)).privateState.fetched).toBe(
                inspection,
              );
              expect(
                (await snapshot(actor.id === host.id ? guest! : host))
                  .privateState.fetched,
              ).toBeNull();
            } else if (publicView.phase === 'return') {
              await act(actor, {
                type: 'return_card',
                position: session.privateState.returns[0],
              });
            } else {
              expect(publicView.phase).toBe('play');
              const position =
                session.privateState.legal.find((id) => id >= 5 && id < 10) ??
                session.privateState.legal[0];
              const action = { type: 'play_card' as const, position };
              const receipt = crypto.randomUUID();
              await act(actor, action, { id: receipt });
              if (guest && actions === 1) {
                await act(actor, action, {
                  id: receipt,
                  version: session.version,
                });
                await act(actor, action, {
                  version: session.version,
                  status: 409,
                });
                if (position >= 5 && position < 10) {
                  await actor.page.reload();
                  expect(
                    (await snapshot(guest)).publicState.players
                      .find((p) => p.id === actor.id)
                      ?.table.find((x) => x.id === position + 5),
                  ).toMatchObject({ status: 'pending', card: null });
                }
              }
            }
          }
          const finished = await snapshot(host);
          expect(finished.publicState.count).toBe(15);
          if (guest && round === 1) {
            await act(host, { type: 'continue_round' });
            await expect(
              host.page.getByText('Waiting for the other player'),
            ).toBeVisible();
            await act(guest, { type: 'continue_round' });
          } else {
            await host.page
              .getByRole('button', { name: 'Finish Match' })
              .click();
            await expect
              .poll(async () => (await snapshot(host)).publicState.phase)
              .toBe('complete');
          }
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
    },
  );
}
