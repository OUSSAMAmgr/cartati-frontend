import { Locator, Page, expect } from '@playwright/test';

/**
 * Gestes de la console du switch partagés par les scénarios. Les budgets des lectures de la console sont courts
 * (2 s dans le contrat) et un délai dépassé n'est jamais rejoué automatiquement par le front : sur une machine
 * chargée, l'opérateur relance son action, comme ces aides.
 */
export const SHORT = { timeout: 4000 };

const RECONCILIATION_DETAIL = /\/reconciliations\/[0-9a-f-]{36}$/;

/** Recherche d'une transaction dans le journal, relancée jusqu'à ce que la ligne passe le contrôle. */
export async function searchJournal(page: Page, transactionId: string, check: (row: Locator) => Promise<void>, timeout = 40_000): Promise<Locator> {
  await page.getByTestId('nav-journal').click();
  await page.getByTestId('filter-tx').fill(transactionId);
  const row = page.getByTestId(`journal-row-${transactionId}`);
  await expect(async () => {
    await page.getByTestId('filter-apply').click();
    await check(row);
  }).toPass({ timeout, intervals: [1000, 2000, 3000] });
  return row;
}

/** Pose d'une panne sur BANK_C (le POST remplace la panne active : le relancer est sans risque). */
export async function applyFault(page: Page, typeLabel: string): Promise<void> {
  await page.getByTestId('nav-faults').click();
  await page.getByTestId('fault-issuer').click();
  await page.getByRole('option', { name: 'BANK_C' }).click();
  await page.getByTestId('fault-type').click();
  await page.getByRole('option', { name: typeLabel }).click();
  await expect(async () => {
    await page.getByTestId('fault-apply').click();
    await expect(page.getByTestId('fault-row-BANK_C')).toContainText(typeLabel, SHORT);
  }).toPass({ timeout: 30_000, intervals: [1000, 2000] });
}

/**
 * « Réconcilier » sur une ligne de fichier, jusqu'à l'écran de détail. Idempotent par fichier côté émetteur :
 * déjà réconcilié par l'annonce Kafka → réponse rejouée ; en cours → 409 RECONCILIATION_EN_COURS, on relance.
 * On attend la fin de chaque demande (budget de 30 s) avant d'en refaire une.
 */
export async function reconcileFile(page: Page, fileRow: Locator): Promise<void> {
  await expect(async () => {
    if (RECONCILIATION_DETAIL.test(page.url())) {
      return;
    }
    await fileRow.getByTestId('file-reconcile').click({ timeout: 5000 });
    await Promise.race([
      page.waitForURL(RECONCILIATION_DETAIL, { timeout: 35_000 }).catch(() => undefined),
      page.getByTestId('clearing-error').waitFor({ timeout: 35_000 }).catch(() => undefined),
    ]);
    expect(page.url()).toMatch(RECONCILIATION_DETAIL);
  }).toPass({ timeout: 120_000, intervals: [1000, 2000] });
}
