import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import { testClients, testDatabase } from '../helpers/supabase';

test.skip(!testDatabase, 'Requires an isolated local Supabase stack.');

test('a username survives reload and can be recovered in another browser', async ({
  browser,
  page,
  context,
}) => {
  const username = 'mate_' + randomUUID().slice(0, 12).replace('-', '');
  const other = await browser.newContext();
  try {
    await page.goto('/login?next=%2Fprofile');
    await page.getByRole('textbox', { name: 'Username' }).fill(username);
    await expect(
      page.getByText('Username available', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Continue to PlayMates' }).click();
    await expect(
      page.getByRole('heading', { name: 'Save your recovery key' }),
    ).toBeVisible();
    const key = await page
      .getByRole('textbox', { name: 'Recovery key' })
      .inputValue();
    await page.getByRole('link', { name: 'Continue to PlayMates' }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await page.reload();
    await expect(page).toHaveURL(/\/profile$/);

    const session = (await context.cookies()).find(
      ({ name }) => name === sessionCookie,
    );
    expect(session).toMatchObject({
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
    });
    expect(session?.expires).toBeGreaterThan(Date.now() / 1000 + 300 * 86400);

    const recovery = await other.newPage();
    await recovery.goto('/login?next=%2Fprofile');
    await recovery
      .getByRole('button', { name: 'Recover Existing Identity' })
      .click();
    await recovery.getByLabel('Username').fill(username.toUpperCase());
    await recovery.getByLabel('Recovery key').fill(key);
    await recovery.getByLabel('Sign out all other devices').check();
    await recovery.getByRole('button', { name: 'Recover Player' }).click();
    await expect(recovery).toHaveURL(/\/profile$/);
    await expect(
      recovery.getByRole('heading', { name: username }),
    ).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/login/);
  } finally {
    await other.close();
    await testClients()
      .admin.from('profiles')
      .delete()
      .eq('username', username)
      .throwOnError();
  }
});
