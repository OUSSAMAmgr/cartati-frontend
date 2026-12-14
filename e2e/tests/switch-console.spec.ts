import { Page, expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { ADMIN_PASSWORD, ADMIN_PHONE, ShopWorld, clearFaults, createStaffUser, prepareShopWorld } from '../support/stack-api';

/**
 * Console du switch (L23, équipe B) contre la stack Compose réelle : l'enseignant injecte une panne et la voit
 * dans le journal et les circuits ; l'administrateur produit un fichier de compensation, le télécharge et ouvre
 * la réconciliation de l'émetteur. Prérequis : stack commune ; console servie sur E2E_CONSOLE_URL (ou ng serve).
 */
test.describe.configure({ mode: 'serial' });
test.skip(!ADMIN_PASSWORD, 'E2E_ADMIN_PASSWORD non défini (mot de passe de l’admin de la stack)');

let world: ShopWorld;
let teacher: { phone: string; password: string };
let consoleErrors: string[] = [];

test.beforeEach(({ page }) => {
  consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
});

test.afterEach(() => {
  expect(consoleErrors.filter((text) => /Content.Security.Policy|Refused to/i.test(text))).toEqual([]);
});

test.beforeAll(async () => {
  test.setTimeout(120_000);
  world = await prepareShopWorld(['main']);
  teacher = await createStaffUser('TEACHER');
});

test.afterAll(async () => {
  // Jamais de panne laissée active pour les scénarios suivants, même si un test a échoué
  if (teacher) {
    await clearFaults(teacher);
  }
  await world?.dispose();
});

/** Connexion par l'écran de login ; ensuite navigation par les liens (access token en mémoire). */
async function login(page: Page, phone: string, password: string) {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await page.getByTestId('login-phone').fill(phone);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
}

test('un commerçant est refusé', async ({ page }) => {
  await login(page, world.merchantPhone, world.merchantPassword);
  await expect(page.getByTestId('forbidden')).toBeVisible();
  await expect(page.getByTestId('nav-journal')).toHaveCount(0);
});

test('enseignant : banque en panne injectée, refus visible dans le journal et les circuits, puis levée', async ({ page }) => {
  await login(page, teacher.phone, teacher.password);
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByTestId('current-role')).toHaveText('Enseignant');
  await expect(page.getByTestId('nav-reconciliations')).toHaveCount(0);

  // Injection de la panne
  await page.getByTestId('nav-faults').click();
  await expect(page.getByTestId('faults-readonly')).toHaveCount(0);
  await page.getByTestId('fault-issuer').click();
  await page.getByRole('option', { name: 'BANK_C' }).click();
  await page.getByTestId('fault-type').click();
  await page.getByRole('option', { name: 'Banque lente (délai ajouté)' }).click();
  await page.getByTestId('fault-delay').fill('');
  await page.getByTestId('fault-apply').click();
  await expect(page.getByTestId('fault-form-error')).toContainText('Délai obligatoire');

  await page.getByTestId('fault-type').click();
  await page.getByRole('option', { name: 'Banque en panne' }).click();
  await expect(page.getByTestId('fault-effect')).toContainText('BANQUE_INDISPONIBLE');
  await page.getByTestId('fault-apply').click();
  await expect(page.getByTestId('faults-notice')).toHaveText(/Panne appliquée à BANK_C/);
  await expect(page.getByTestId('fault-row-BANK_C')).toContainText('Banque en panne');

  // Un paiement pendant la panne : refusé, rien n'est débité
  const before = await world.available();
  const payment = await world.posPayment('main', 1500);
  expect([payment.status, payment.refusalCode]).toEqual(['REFUSEE', 'BANQUE_INDISPONIBLE']);
  expect(await world.available()).toBe(before);

  // Circuits : la panne est affichée sur l'émetteur
  await page.getByTestId('nav-circuits').click();
  await expect(page.getByTestId('circuit-BANK_C').getByTestId('circuit-fault')).toHaveText('Banque en panne');
  await expect(page.getByTestId('circuit-BANK_C').getByTestId('circuit-state')).not.toBeEmpty();

  // Journal : recherche par transactionId, PAN masqué, code de refus, lien Jaeger
  await page.getByTestId('nav-journal').click();
  await page.getByTestId('filter-tx').fill(payment.transactionId);
  await page.getByTestId('filter-apply').click();
  await expect(page).toHaveURL(new RegExp(`tx=${payment.transactionId}`));
  const row = page.getByTestId(`journal-row-${payment.transactionId}`);
  await expect(row.getByTestId('row-status')).toHaveText('Refusée');
  await expect(row.getByTestId('row-outcome')).toContainText('BANQUE_INDISPONIBLE');
  await expect(row.getByTestId('row-amount')).toHaveText(/15,00\s*MAD/);
  await expect(row.getByTestId('row-pan')).toContainText(world.cards['main'].pan.slice(-4));
  await expect(row).not.toContainText(world.cards['main'].pan);
  const trace = new URL((await row.getByTestId('row-trace').getAttribute('href')) ?? '');
  expect(trace.pathname).toBe('/search');
  expect(JSON.parse(trace.searchParams.get('tags') ?? '{}')).toEqual({ transactionId: payment.transactionId });
  await expect(page.getByTestId('journal-table').locator('tr[mat-row]')).toHaveCount(1);

  // Levée de toutes les pannes (confirmation en deux clics)
  await page.getByTestId('nav-faults').click();
  await page.getByTestId('faults-clear').click();
  await page.getByTestId('faults-clear-confirm').click();
  await expect(page.getByTestId('faults-notice')).toHaveText('Toutes les pannes sont levées.');
  await expect(page.getByTestId('faults-none')).toBeVisible();
  const after = await world.posPayment('main', 100);
  expect(after.status).toBe('AUTORISEE');
});

test('administrateur : pannes en lecture seule, fichier de compensation produit, téléchargé et réconcilié', async ({ page }) => {
  await login(page, ADMIN_PHONE, ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByTestId('current-role')).toHaveText('Administrateur');

  await page.getByTestId('nav-faults').click();
  await expect(page.getByTestId('faults-readonly')).toBeVisible();
  await expect(page.getByTestId('fault-form')).toHaveCount(0);

  // Production manuelle de la journée en cours
  await page.getByTestId('nav-clearing').click();
  const produced = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/switch/clearing/files'));
  await page.getByTestId('clearing-run').click();
  const response = await produced;
  expect(response.status()).toBe(201);
  const files = (await response.json()) as { fileId: string; issuerId: string; sequence: number }[];
  const file = files.find((f) => f.issuerId === 'BANK_C');
  expect(file, 'fichier BANK_C produit').toBeDefined();
  await expect(page.getByTestId('clearing-notice')).toContainText(`BANK_C n° ${file!.sequence}`);
  const row = page.getByTestId(`file-row-${file!.fileId}`);
  await expect(row).toBeVisible();

  // CSV : en-tête H, lignes D, totaux T ; aucun PAN complet
  const download = page.waitForEvent('download');
  await row.getByTestId('file-download').click();
  const csvFile = await download;
  expect(csvFile.suggestedFilename()).toMatch(/^compensation-BANK_C-\d{4}-\d{2}-\d{2}-\d+\.csv$/);
  const csv = readFileSync(await csvFile.path(), 'utf8');
  expect(csv.replace(/^﻿/, '')).toMatch(new RegExp(`^H;${file!.fileId};BANK_C;`));
  expect(csv).toMatch(/\nT;/);
  expect(csv).not.toContain(world.cards['main'].pan);

  // Réconciliation chez l'émetteur : déjà lancée par l'annonce Kafka (rejouée), ou en cours (409 → réessayer)
  for (let attempt = 0; attempt < 10 && !/\/reconciliations\/[0-9a-f-]{36}$/.test(page.url()); attempt++) {
    await row.getByTestId('file-reconcile').click();
    await page.waitForURL(/\/reconciliations\/[0-9a-f-]{36}$/, { timeout: 3000 }).catch(() => undefined);
  }
  await expect(page).toHaveURL(/\/reconciliations\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('reconciliation-status')).toContainText('Terminée');
  await expect(page.getByTestId('reconciliation-totals')).toBeVisible();

  // Liste des réconciliations : le fichier y figure
  await page.getByTestId('nav-reconciliations').click();
  await expect(page.getByTestId(`reconciliation-row-${file!.fileId}`)).toBeVisible();
});
