import { expect, test } from '@playwright/test';
test('landing, navigation, and authentication entry at supported widths', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: /Different places. Same game./i }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', {
      name: 'Four friends connected to a shared game table',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Find your next favourite.' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Bluff/ })).toContainText(
    'Coming soon',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  if (testInfo.project.name.startsWith('Mobile')) {
    await page.getByLabel('Open menu').click();
    await expect(
      page.getByRole('navigation', { name: 'Mobile navigation' }),
    ).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('link', { name: 'How It Works' })
      .click();
    await expect(page).toHaveURL(/#how$/);
  }
  await page.getByRole('link', { name: 'Start Playing' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole('button', { name: 'Continue with Google' }),
  ).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
});
test('invalid invitation and missing page offer recovery', async ({ page }) => {
  await page.goto('/room/not-a-code');
  await expect(
    page.getByRole('heading', { name: 'That invite looks off.' }),
  ).toBeVisible();
  await page.goto('/not-a-page');
  await expect(
    page.getByRole('heading', { name: 'Lost a piece?' }),
  ).toBeVisible();
});
test('a root OAuth code is forwarded to the session callback', async ({
  request,
}) => {
  const response = await request.get(
    '/?code=test-oauth-code&next=https%3A%2F%2Fother.test',
    {
      maxRedirects: 0,
    },
  );
  expect(response.status()).toBe(303);
  const destination = new URL(response.headers()['location'], response.url());
  expect(destination.origin).toBe(new URL(response.url()).origin);
  expect(destination.pathname).toBe('/auth/callback');
  expect(destination.search).toBe('?code=test-oauth-code');
  expect(response.headers()['cache-control']).toContain('no-store');
});
