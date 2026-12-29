import { defineConfig, devices } from '@playwright/test';

const gl = { launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } };
/** Profile telefonów i tabletów emuluje Chromium. Prawdziwy Safari na iOS trzeba sprawdzić na urządzeniu. */
const emulate = (name: string) => { const { defaultBrowserType: _b, ...d } = devices[name]!; return { ...d, browserName: 'chromium' as const, ...gl }; };

export default defineConfig({
  testDir: 'e2e', fullyParallel: true, workers: process.env.CI ? 2 : 4, timeout: 60_000, expect: { timeout: 15_000 },
  use: { baseURL: 'http://localhost:4173', locale: 'pl-PL', timezoneId: 'Europe/Warsaw' },
  projects: [
    { name: 'desktop', testIgnore: /(api|base44)\.spec/, use: { viewport: { width: 1440, height: 900 }, ...gl } },
    { name: 'tablet', testIgnore: /(api|desktop|base44)\.spec/, use: emulate('iPad (gen 7)') },
    { name: 'iphone', testIgnore: /(api|desktop|base44)\.spec/, use: emulate('iPhone 15') },
    { name: 'android', testIgnore: /(api|desktop|base44)\.spec/, use: emulate('Pixel 7') },
    { name: 'api', testMatch: /api\.spec/, use: { viewport: { width: 1440, height: 900 }, baseURL: 'http://localhost:5174', ...gl } },
  ],
  webServer: [
    { command: 'npx vite build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI, timeout: 120_000 },
    { command: 'npm run dev:api', url: 'http://localhost:8787/api/session', ignoreHTTPSErrors: true, env: { DATA_DIR: ':memory:' }, reuseExistingServer: !process.env.CI, timeout: 60_000 },
    { command: 'npx vite --port 5174 --strictPort', url: 'http://localhost:5174', env: { VITE_DATA_MODE: 'http' }, reuseExistingServer: !process.env.CI },
  ],
});
