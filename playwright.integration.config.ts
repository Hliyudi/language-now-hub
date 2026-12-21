import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/integration',
  testMatch: '**/*.spec.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'playwright-integration-report', open: 'never' }]],
  outputDir: 'test-results/integration',
  use: { baseURL: 'http://127.0.0.1:8381', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium-real-api', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node tests/integration/backend.cjs', url: 'http://127.0.0.1:3101/api/v1/availability/my', reuseExistingServer: false, timeout: 120_000 },
    { command: 'VITE_API_URL=http://127.0.0.1:3101/api/v1 npm run dev -- --host 127.0.0.1 --port 8381 --strictPort', url: 'http://127.0.0.1:8381', reuseExistingServer: false, timeout: 120_000 },
  ],
});
