'use strict';

const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.cjs',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  forbidOnly: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    serviceWorkers: 'block',
    timezoneId: 'Asia/Taipei',
    locale: 'zh-TW',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', testIgnore: '**/mobile.spec.cjs',
      use: { ...devices['Desktop Chrome'], browserName: 'chromium' } },
    { name: 'chromium-mobile', testMatch: '**/mobile.spec.cjs',
      use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    { name: 'webkit-mobile', use: { ...devices['iPhone 14'], browserName: 'webkit' } },
  ],
});
