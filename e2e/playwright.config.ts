import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright contre la stack Compose de cartati-socle (parcours complets au lot L23).
 *   GATEWAY_URL : point d'entrée de l'API (Nginx du socle), défaut http://localhost:8080
 *   E2E_BASE_URL : front servi (image Nginx ou ng serve déjà lancé). Sans elle, Playwright lance
 *   `ng serve acquirer-web` sur 4200 (ou réutilise celui qui tourne).
 *   E2E_ADMIN_PASSWORD (et E2E_ADMIN_PHONE) : admin de la stack, pour préparer les données par l'API.
 */
const externalFront = process.env['E2E_BASE_URL'];

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  // Une assertion attend jusqu'au budget Front→A du contrat (15 s) : un paiement peut être lent sans être en panne
  expect: { timeout: 20_000 },
  fullyParallel: false,
  // Une seule stack partagée (machine de dev limitée) : des fichiers en parallèle la ralentissent jusqu'aux
  // délais du contrat (ISSUER_TIMEOUT, BANQUE_INDISPONIBLE) et rendent les scénarios instables
  workers: 1,
  forbidOnly: !!process.env['CI'],
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]],
  outputDir: '../test-results',
  use: {
    baseURL: externalFront ?? 'http://localhost:4200',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: externalFront
    ? undefined
    : {
        command: 'npx ng serve acquirer-web --port 4200',
        cwd: '..',
        url: 'http://localhost:4200',
        reuseExistingServer: true,
        timeout: 180_000,
      },
});
