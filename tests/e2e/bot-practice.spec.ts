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
  await expect(
    page.getByRole('heading', { name: 'Do Teen Panch', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Round 1', { exact: true })).toBeVisible();
  const hand = page.getByRole('region', { name: 'Your hand' });
  await expect(hand.locator('button.panch-card')).toHaveCount(10);
  const confirm = page.getByRole('button', { name: 'Confirm Trump' });
  if (await confirm.isVisible()) {
    await page.getByRole('button', { name: '♠ spades' }).click();
    await confirm.click();
  }
  const card = hand.locator('button.panch-card:enabled').first();
  await expect(card).toBeVisible({ timeout: 15000 });
  await expect(card).toHaveAttribute('data-card-action', 'play');
  await expect(card).toHaveCSS('box-shadow', /rgb\(217, 246, 151\)/);
  await expect(
    hand.locator('button.panch-card:disabled[data-card-action="play"]'),
  ).toHaveCount(0);
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toHaveCSS('outline-color', 'rgb(249, 219, 130)');
  await page.getByRole('button', { name: 'Play Card' }).click();
  await expect(hand.locator('button.panch-card')).toHaveCount(9);
});
