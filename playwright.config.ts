import { defineConfig, devices } from '@playwright/test';

const base = (process.env.BASE_PATH?.trim() || '/').replace(/^\/?/, '/').replace(/\/?$/, '/');
// E2E_PORT: when 4173 is taken by another project's preview server (it would be reused)
const port = Number(process.env.E2E_PORT) || 4173;

export default defineConfig({
  testDir: 'apps/pwa/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}${base}`,
    trace: 'retain-on-failure',
    // Same zone in the container and on CI runners (UTC), so displayed times are stable
    timezoneId: 'Europe/Berlin',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `pnpm --filter @cuplog/pwa exec vite preview --host 0.0.0.0 --port ${port} --strictPort`,
    url: `http://localhost:${port}${base}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
