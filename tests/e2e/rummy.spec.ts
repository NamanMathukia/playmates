import { expect, test } from '@playwright/test';
import { sessionCookie } from '../../src/core/player/identity';
import { testClients, testDatabase, testUser } from '../helpers/supabase';

test('Rummy tutorial practices a draw, discard and pure sequence', async ({
  page,
}) => {
  await page.goto('/practice/rummy');
  await expect(
    page.getByRole('heading', { name: 'Learn 13-card Rummy' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'The lowest score' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Draw Closed' }).click();
  await expect(page.getByRole('status')).toContainText('7 of hearts');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'King of clubs' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  for (const rank of ['5', '6', '7'])
    await page.locator('button.panch-card').filter({ hasText: rank }).click();
  await page.getByRole('button', { name: 'Group Selected' }).click();
  await expect(page.getByRole('status')).toContainText('pure sequence');
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect(
    page.getByRole('button', { name: 'The lowest score' }),
  ).toBeVisible();
});

test('hosts a Rummy room with bots, preserves a draw after reload and scores a drop', async ({
  browser,
  baseURL,
}) => {
  test.skip(!testDatabase, 'Requires isolated local Supabase.');
  if (!baseURL) throw new Error('Local origin required');
  const clients = testClients();
  const host = await testUser(clients, 'Rummy Host');
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  let code: string | undefined;
  try {
    await context.addCookies([
      { name: sessionCookie, value: host.token, url: baseURL, httpOnly: true },
    ]);
    const page = await context.newPage();
    await page.goto('/games/rummy/host');
    await page.getByLabel('Room name').fill('Rummy E2E');
    await page.getByLabel('Maximum players').selectOption('2');
    await page.getByLabel('Match length').selectOption('1');
    await page.getByLabel('Time per draw or discard').selectOption('60');
    await page.getByRole('button', { name: 'Create Room' }).click();
    await expect(page).toHaveURL(/\/lobby$/);
    code = new URL(page.url()).pathname.split('/')[2];
    await page.getByRole('button', { name: 'Add Bot' }).click();
    await page.getByRole('button', { name: 'Start Game' }).click();
    await expect(page).toHaveURL(/\/play$/);
    const draw = page.getByRole('button', { name: /Draw Closed/ });
    await expect(draw).toBeEnabled();
    const hand = page.getByRole('region', { name: 'Your hand' });
    await expect(hand.locator('button.panch-card')).toHaveCount(13);
    await draw.click();
    await expect(hand.locator('button.panch-card')).toHaveCount(14);
    await page.reload();
    await expect(hand.locator('button.panch-card')).toHaveCount(14);
    await expect(
      page.getByRole('button', { name: 'Auto Arrange' }),
    ).toBeEnabled();
    await page.setViewportSize({ width: 1600, height: 1000 });
    const loose = hand.locator('.rummy-lane').first();
    for (let group = 0; group < 2; group++) {
      const cards = loose.locator('button.panch-card');
      for (let index = 0; index < 3; index++) await cards.nth(index).click();
      await hand.getByRole('button', { name: 'Group Selected' }).click();
    }
    const firstGroup = hand.locator('.rummy-lane').nth(1);
    const secondGroup = hand.locator('.rummy-lane').nth(2);
    await expect(firstGroup.locator('button.panch-card')).toHaveCount(3);
    await expect(secondGroup.locator('button.panch-card')).toHaveCount(3);
    const first = await firstGroup.boundingBox();
    const second = await secondGroup.boundingBox();
    expect(second!.y).toBe(first!.y);
    expect(second!.x).toBeGreaterThan(first!.x + first!.width);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(hand.locator('button.panch-card')).toHaveCount(14);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Drop', exact: true }).click();
    await expect(
      page.getByRole('region', { name: 'Round result' }),
    ).toContainText('40 round');
    await expect(
      page.getByRole('button', { name: /Return to Lobby/ }),
    ).toBeVisible();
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
});
