import { Page, expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ADMIN_PASSWORD, ShopWorld, prepareShopWorld } from '../support/stack-api';

/**
 * Front A (L20) : espace commerçant contre la stack Compose réelle. Trois paiements au terminal préparés par
 * l'API (autorisé, autorisé, refusé), puis liste filtrable, annulation, capture, remboursement partiel et relevé.
 */
test.describe.configure({ mode: 'serial' });
test.skip(!ADMIN_PASSWORD, 'E2E_ADMIN_PASSWORD non défini (mot de passe de l’admin de la stack)');

let world: ShopWorld;
const tx: Record<'toCapture' | 'toCancel' | 'refused', string> = { toCapture: '', toCancel: '', refused: '' };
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
  const toCapture = await world.posPayment('main', 1250);
  const toCancel = await world.posPayment('main', 3000);
  // Compte crédité de 1 000 MAD : 2 000 MAD dépassent le solde
  const refused = await world.posPayment('main', 200_000);
  expect([toCapture.status, toCancel.status, refused.status]).toEqual(['AUTORISEE', 'AUTORISEE', 'REFUSEE']);
  tx.toCapture = toCapture.transactionId;
  tx.toCancel = toCancel.transactionId;
  tx.refused = refused.transactionId;
});

test.afterAll(async () => world?.dispose());

async function openMerchantSpace(page: Page) {
  await page.goto('/merchant');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Fmerchant/);
  await page.getByTestId('login-phone').fill(world.merchantPhone);
  await page.getByTestId('login-password').fill(world.merchantPassword);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/merchant$/);
  await expect(page.getByTestId('payments-table')).toBeVisible();
}

const rows = (page: Page) => page.getByTestId('payments-table').getByTestId('payment-row');

test('liste filtrable par statut et montant, filtres dans l’URL', async ({ page }) => {
  await openMerchantSpace(page);
  await expect(rows(page)).toHaveCount(3);

  await page.getByTestId('filter-status').click();
  await page.getByRole('option', { name: 'Refusée' }).click();
  await page.getByTestId('filter-apply').click();
  await expect(page).toHaveURL(/status=REFUSEE/);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId(`payment-link-${tx.refused}`)).toBeVisible();

  await page.getByRole('button', { name: 'Effacer' }).click();
  await page.getByTestId('filter-min').fill('20');
  await page.getByTestId('filter-max').fill('100');
  await page.getByTestId('filter-apply').click();
  await expect(page).toHaveURL(/min=2000&max=10000/);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId(`payment-link-${tx.toCancel}`)).toBeVisible();

  await page.getByTestId('filter-min').fill('12,345');
  await page.getByTestId('filter-apply').click();
  await expect(page.getByTestId('filter-error')).toHaveText('Montant minimal invalide.');
});

test('annulation d’un paiement autorisé : provision libérée', async ({ page }) => {
  await openMerchantSpace(page);
  const before = await world.available();
  await page.getByTestId(`payment-link-${tx.toCancel}`).click();
  await expect(page.getByTestId('detail-status')).toHaveText('Autorisée');
  await page.getByTestId('cancel').click();
  await page.getByTestId('confirm-cancel').click();
  await expect(page.getByTestId('detail-status')).toHaveText('Annulée');
  await expect(page.getByTestId('status-history')).toContainText('Annulée');
  await expect(page.getByTestId('cancel')).toHaveCount(0);
  expect(await world.available()).toBe(before + 3000);
});

test('capture puis remboursement partiel, plafonné au restant', async ({ page }) => {
  await openMerchantSpace(page);
  await page.getByTestId(`payment-link-${tx.toCapture}`).click();
  await page.getByTestId('capture').click();
  await page.getByTestId('confirm-capture').click();
  await expect(page.getByTestId('detail-status')).toHaveText('Capturée');
  await expect(page.getByTestId('detail-refundable')).toHaveText(/12,50\s*MAD/);

  const before = await world.available();
  await page.getByTestId('refund').click();
  await expect(page.getByTestId('refund-amount')).toHaveValue('12,50');
  await page.getByTestId('refund-amount').fill('5');
  await page.getByTestId('refund-reason').fill('Article abîmé');
  const refundRequest = page.waitForRequest((req) => req.method() === 'POST' && /\/refunds$/.test(req.url()));
  await page.getByTestId('refund-submit').click();
  const sent = await refundRequest;
  expect(sent.headers()['idempotency-key']).toBe(sent.postDataJSON().refundId);
  await expect(page.getByTestId('detail-notice')).toHaveText('Remboursement effectué.');
  await expect(page.getByTestId('detail-refunded')).toHaveText(/5,00\s*MAD/);
  await expect(page.getByTestId('detail-refundable')).toHaveText(/7,50\s*MAD/);
  await expect(page.getByTestId('refund-list')).toContainText('Article abîmé');
  expect(await world.available()).toBe(before + 500);

  await page.getByTestId('refund').click();
  await page.getByTestId('refund-amount').fill('10');
  await page.getByTestId('refund-submit').click();
  await expect(page.getByTestId('refund-problem')).toHaveText('Le remboursement dépasse le montant restant remboursable.');
});

test('relevé du jour et export CSV', async ({ page }) => {
  await openMerchantSpace(page);
  await page.getByTestId('nav-statement').click();
  await expect(page.getByTestId('statement-count')).toHaveText('3');
  await expect(page.getByTestId('count-REFUSEE')).toHaveText('1');
  await expect(page.getByTestId('count-ANNULEE')).toHaveText('1');
  await expect(page.getByTestId('count-CAPTUREE')).toHaveText('1');
  await expect(page.getByTestId('statement-refunded')).toHaveText(/5,00\s*MAD/);
  await expect(page.getByTestId('statement-net')).toHaveText(/7,50\s*MAD/);

  const download = page.waitForEvent('download');
  await page.getByTestId('statement-csv').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`releve-${world.merchantId}-${new Date().toISOString().slice(0, 10)}.csv`);
  const csv = (await readFile(await file.path(), 'utf-8')).replace(/^﻿/, '');
  const lines = csv.trim().split(/\r?\n/);
  expect(lines[0]).toBe('transactionId;createdAt;status;amount;refundedAmount;maskedPan');
  expect(lines).toHaveLength(4);
  expect(csv).toContain(`${tx.toCapture};`);
  expect(csv).not.toContain(world.cards['main'].pan);
});
