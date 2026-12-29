import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 15 * 60_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4273',
    channel: process.env.SB_CHANNEL ?? 'chrome',
    headless: process.env.SB_HEADED !== '1',
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
  },
  globalSetup: process.env.ALPHA_BRO_BROWSER_LAUNCHER ? './tests/scoped.ts' : undefined,
  webServer: process.env.ALPHA_BRO_BROWSER_LAUNCHER ? undefined : {
    command: 'npx vite build && npx vite preview --port 4273 --strictPort',
    url: 'http://localhost:4273',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
