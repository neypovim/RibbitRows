import { defineConfig, devices } from '@playwright/test'

// Runs against the production build: the service worker does not exist in dev.
export default defineConfig({
  testDir: 'e2e',
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:4173/RibbitRows/', locale: 'en-US' },
  projects: [
    { name: 'app', testIgnore: 'update.spec.ts' },
    // Changes the built service worker, so it must not run next to the other tests.
    { name: 'update', testMatch: 'update.spec.ts', dependencies: ['app'] },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173/RibbitRows/',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
