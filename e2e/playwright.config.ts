import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright contre la stack Compose de cartati-socle (parcours complets au lot L23).
 *   GATEWAY_URL : point d'entrée de l'API (Nginx du socle), défaut http://localhost:8080
 *   E2E_BASE_URL : front A servi (image Nginx ou ng serve déjà lancé). Sans elle, Playwright lance
 *   `ng serve acquirer-web` sur 4200 (ou réutilise celui qui tourne).
 *   E2E_CARDHOLDER_URL : app porteur servie (image ou ng serve). Sans elle : `ng serve cardholder-app` sur 8100.
 *   E2E_CONSOLE_URL : console du switch servie (image ou ng serve). Sans elle : `ng serve switch-console` sur 4300.
 *   E2E_ADMIN_PASSWORD (et E2E_ADMIN_PHONE) : admin de la stack, pour préparer les données par l'API.
 * Un seul projet : `npx playwright test --config e2e/playwright.config.ts --project cardholder`.
 */
const externalFront = process.env['E2E_BASE_URL'];
const externalCardholder = process.env['E2E_CARDHOLDER_URL'];
const externalConsole = process.env['E2E_CONSOLE_URL'];

const devServer = (app: string, port: number) => ({
  command: `npx ng serve ${app} --port ${port}`,
  cwd: '..',
  url: `http://localhost:${port}`,
  reuseExistingServer: true,
  timeout: 180_000,
});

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
    trace: 'retain-on-failure',
    // localhost résolu en IPv4 : sur Docker Desktop (Windows), le relais IPv6 des ports publiés (::1) coupe des
    // connexions sous charge (ERR_CONNECTION_RESET sur des chunks). L'origine reste http://localhost:<port>,
    // celle qu'autorise le CORS de la gateway.
    launchOptions: { args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] },
  },
  projects: [
    {
      name: 'acquirer',
      testMatch: /(acquirer-.*|stack)\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], baseURL: externalFront ?? 'http://localhost:4200' },
    },
    {
      // App porteur dans un navigateur mobile (même code que l'APK Android)
      name: 'cardholder',
      testMatch: /cardholder-.*\.spec\.ts$/,
      use: { ...devices['Pixel 7'], baseURL: externalCardholder ?? 'http://localhost:8100' },
    },
    {
      // Console du switch (équipe B) : journal, mode panne, circuits, compensation, réconciliation
      name: 'console',
      testMatch: /switch-console.*\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], baseURL: externalConsole ?? 'http://localhost:4300' },
    },
    {
      // Parcours complet A → C → A → B, sans puis avec panne (ouvre les trois fronts dans des contextes séparés)
      name: 'journey',
      testMatch: /journey\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], baseURL: externalFront ?? 'http://localhost:4200' },
    },
  ],
  webServer: [
    ...(externalFront ? [] : [devServer('acquirer-web', 4200)]),
    ...(externalCardholder ? [] : [devServer('cardholder-app', 8100)]),
    ...(externalConsole ? [] : [devServer('switch-console', 4300)]),
  ],
});
