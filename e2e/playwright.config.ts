import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright contre la stack Compose de cartati-socle (parcours complets au lot L23).
 *   GATEWAY_URL : point d'entrée de l'API (Nginx du socle), défaut http://localhost:8080
 *   E2E_BASE_URL : front servi (ng serve ou image Nginx), défaut http://localhost:4200
 */
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]],
  outputDir: '../test-results',
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:4200',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
