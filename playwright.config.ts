import { defineConfig, devices } from '@playwright/test';
const port = 3100;
const origin = 'http://localhost:' + port;
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 120000,
  expect: { timeout: 35000 },
  use: { baseURL: origin, trace: 'retain-on-failure' },
  projects: [
    { name: 'Desktop Chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'Mobile Chromium',
      use: { ...devices['Pixel 7'] },
      testMatch: '**/public.spec.ts',
    },
  ],
  webServer: {
    command:
      'npm run ' +
      (process.env.PLAYMATES_E2E_BUILT === 'true' ? 'start' : 'dev') +
      ' -- --port ' +
      port,
    url: origin,
    timeout: 120000,
    reuseExistingServer: !process.env.CI,
    env: {
      NEXT_PUBLIC_APP_URL: origin,
      ...(process.env.PLAYMATES_TEST_SUPABASE_URL && {
        NEXT_PUBLIC_SUPABASE_URL: process.env.PLAYMATES_TEST_SUPABASE_URL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
          process.env.PLAYMATES_TEST_PUBLISHABLE_KEY ?? '',
        SUPABASE_SERVICE_ROLE_KEY:
          process.env.PLAYMATES_TEST_SERVICE_ROLE_KEY ?? '',
        ENABLE_MULTIPLAYER_TEST_GAME: 'true',
      }),
    },
  },
});
