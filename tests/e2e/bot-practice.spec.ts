import { expect, test } from '@playwright/test';

test('plays a turn against two bots with the browser offline', async ({
  page,
  context,
}) => {
  await page.goto('/practice/do-teen-panch');
  await page.getByLabel('Bot 1 difficulty').selectOption('easy');
  await page.getByLabel('Bot 2 difficulty').selectOption('hard');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByRole('heading', { name: 'Round 1' })).toBeVisible();
  const hand = page.getByRole('region', { name: 'Your hand' });
  await expect(hand.locator('button.panch-card')).toHaveCount(10);
  const confirm = page.getByRole('button', { name: 'Confirm Trump' });
  if (await confirm.isVisible()) {
    await page.getByRole('button', { name: '♠ spades' }).click();
    await confirm.click();
  }
  const card = hand.locator('button.panch-card:enabled').first();
  await expect(card).toBeVisible({ timeout: 15000 });
  await card.click();
  await page.getByRole('button', { name: 'Play Card' }).click();
  await expect(hand.locator('button.panch-card')).toHaveCount(9);
});
