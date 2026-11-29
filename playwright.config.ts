import { defineConfig } from '@playwright/test';

const port = 8093;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/ui-screenshots.spec.ts',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  reporter: 'list',
  outputDir: 'test-results/playwright',
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        baseURL,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: `npm run web -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { BROWSER: 'none', CI: '1' },
  },
});
