import { defineConfig } from '@playwright/test';
import base from './playwright.config';

const use = (name: string) => ({ ...base.projects!.find((p) => p.name === name)!.use, baseURL: 'http://localhost:4174', actionTimeout: 15_000 });
/** Sprawdza projekt złożony przez base44/build.ts. Katalog wskazuje zmienna BASE44_DIR, a projekt musi być już zbudowany. */
export default defineConfig({
  ...base, testMatch: /base44\.spec/, workers: 2,
  projects: [{ name: 'base44-komputer', use: use('desktop') }, { name: 'base44-telefon', use: use('iphone') }],
  webServer: [
    { command: 'npx vite preview --port 4175 --strictPort', cwd: process.env.BASE44_DIR ?? 'dist-base44', url: 'http://localhost:4175', reuseExistingServer: true, timeout: 60_000 },
    { command: 'npx tsx base44/platform.ts http://localhost:4175 4174', url: 'http://localhost:4174', reuseExistingServer: true },
  ],
});
