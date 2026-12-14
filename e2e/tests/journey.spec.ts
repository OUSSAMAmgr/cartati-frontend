import { Browser, BrowserContext, Page, devices, expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SHORT, applyFault, reconcileFile, searchJournal } from '../support/console-ui';
import { ADMIN_PASSWORD, ADMIN_PHONE, ShopWorld, clearFaults, createStaffUser, prepareShopWorld } from '../support/stack-api';

/**
 * Parcours complet du lot L23, contre la stack Compose réelle et les trois fronts (A, B, C) :
 *   boutique (front A) → OTP lu dans la boîte SMS de l'app porteur (front C) → paiement accepté → opération dans
 *   l'app → capture et remboursement partiel (espace commerçant, front A) → journal, compensation et réconciliation
 *   sans écart pour la transaction (console du switch, front B) ;
 * puis le même parcours avec une panne injectée par le testeur de résilience depuis la console (réponse perdue) : la boutique
 * reste « en attente » (jamais « accepté »), puis le reversal annule le paiement sans débit.
 * Prérequis : stack commune ; fronts servis sur E2E_BASE_URL, E2E_CARDHOLDER_URL, E2E_CONSOLE_URL (images Nginx
 * conseillées) ; E2E_ADMIN_PASSWORD.
 */
test.describe.configure({ mode: 'serial' });
test.skip(!ADMIN_PASSWORD, 'E2E_ADMIN_PASSWORD non défini (mot de passe de l’admin de la stack)');

const CARDHOLDER_URL = process.env['E2E_CARDHOLDER_URL'] ?? 'http://localhost:8100';
const CONSOLE_URL = process.env['E2E_CONSOLE_URL'] ?? 'http://localhost:4300';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let world: ShopWorld;
let tester: { phone: string; password: string };
const contexts: BrowserContext[] = [];
let cspErrors: string[] = [];

/** Toute page ouverte (les trois fronts) : aucune violation de CSP tolérée */
function watchCsp(page: Page): Page {
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content.Security.Policy|Refused to/i.test(message.text())) {
      cspErrors.push(`${page.url()} : ${message.text()}`);
    }
  });
  return page;
}

async function openFront(browser: Browser, baseURL: string, device: keyof typeof devices): Promise<Page> {
  const context = await browser.newContext({ ...devices[device], baseURL });
  contexts.push(context);
  return watchCsp(await context.newPage());
}

/** Ferme un front dès qu'il ne sert plus (machine de dev : chaque contexte Chromium coûte de la mémoire). */
async function closeFront(page: Page): Promise<void> {
  const context = page.context();
  contexts.splice(contexts.indexOf(context), 1);
  await context.close();
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  world = await prepareShopWorld(['main']);
  tester = await createStaffUser('RESILIENCE_TESTER');
});

test.beforeEach(({ page }) => {
  cspErrors = [];
  watchCsp(page);
});

test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((context) => context.close()));
  expect(cspErrors).toEqual([]);
});

test.afterAll(async () => {
  // Jamais de panne laissée active, même si le scénario a échoué
  if (tester) {
    await clearFaults(tester);
  }
  await world?.dispose();
});

// ---- Front A : boutique et espace commerçant ------------------------------------------------------------

async function shopCheckout(page: Page): Promise<string> {
  await page.route('**/shop-config.json', (route) => route.fulfill({ json: { shopName: 'Boutique du parcours', merchantKey: world.merchantKey } }));
  await page.goto('/shop');
  const tea = page.getByTestId('product-the-menthe');
  await tea.getByRole('button', { name: 'Ajouter au panier' }).click();
  await tea.getByRole('button', { name: 'Ajouter au panier' }).click();
  await page.getByTestId('cart-link').click();
  await page.getByTestId('checkout-button').click();
  await expect(page.getByTestId('checkout-amount')).toHaveText(/90,00\s*MAD/);
  const transactionId = (await page.getByTestId('transaction-id').textContent())?.trim() ?? '';
  expect(transactionId).toMatch(UUID);
  const card = world.cards['main'];
  await page.getByTestId('pan').fill(card.pan.replace(/(\d{4})(?=\d)/g, '$1 '));
  await page.getByTestId('expiry').fill(card.expiry);
  await page.getByTestId('cvv').fill(card.cvv);
  await page.getByTestId('pay-button').click();
  return transactionId;
}

async function merchantLogin(page: Page) {
  await page.goto('/merchant');
  await page.getByTestId('login-phone').fill(world.merchantPhone);
  await page.getByTestId('login-password').fill(world.merchantPassword);
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('payments-table')).toBeVisible();
}

// ---- Front C : app porteur (Ionic, navigateur mobile) ---------------------------------------------------

const ionField = (page: Page, testId: string) => page.getByTestId(testId).locator('input');
const visibleScreen = (page: Page) => page.locator('ion-router-outlet .ion-page:not(.ion-page-hidden)');

async function cardholderLogin(phone: Page) {
  await phone.goto('/');
  await ionField(phone, 'login-phone').fill(world.clientPhone);
  await ionField(phone, 'login-password').fill(world.clientPassword);
  await phone.getByTestId('login-submit').click();
  await expect(phone).toHaveURL(/\/tabs\/home$/);
}

// ---- Front B : console du switch -------------------------------------------------------------------------

async function consoleLogin(page: Page, phone: string, password: string) {
  await page.goto('/');
  await page.getByTestId('login-phone').fill(phone);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/journal$/);
}

test('parcours complet : boutique, OTP dans l’app porteur, remboursement, compensation et réconciliation', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const card = world.cards['main'];
  const before = await world.available();

  // 1. Achat à la boutique : la banque demande un code de confirmation
  const transactionId = await shopCheckout(page);
  await expect(page.getByTestId('otp-input')).toBeVisible();

  // 2. Le porteur ouvre son app (téléphone) : le code est dans sa boîte SMS
  const phone = await openFront(browser, CARDHOLDER_URL, 'Pixel 7');
  await cardholderLogin(phone);
  await phone.getByTestId('tab-inbox').click();
  const code = visibleScreen(phone).getByTestId('otp-code').first();
  await expect(code).toHaveText(/^\d{6}$/);
  // 3. Le client recopie le code dans la boutique
  await page.getByTestId('otp-input').fill((await code.textContent())?.trim() ?? '');
  await page.getByTestId('otp-submit').click();
  const result = page.getByTestId('checkout-result');
  await expect(result).toHaveAttribute('data-outcome', 'accepted');
  await expect(result).toContainText(transactionId);
  expect(await world.available()).toBe(before - 9000);

  // 4. L'opération apparaît dans l'app porteur (PAN masqué)
  await phone.getByTestId('tab-operations').click();
  const operation = visibleScreen(phone).getByTestId(`operation-${transactionId}`);
  await expect(operation).toContainText('90,00');
  await expect(operation).toContainText('Autorisée');
  await expect(operation).toContainText(card.pan.slice(-4));
  await expect(operation).not.toContainText(card.pan);
  await closeFront(phone);

  // 5. Le commerçant capture puis rembourse 30,00 MAD (même front A, espace commerçant)
  const merchant = page;
  await merchantLogin(merchant);
  await merchant.getByTestId(`payment-link-${transactionId}`).click();
  await merchant.getByTestId('capture').click();
  await merchant.getByTestId('confirm-capture').click();
  await expect(merchant.getByTestId('detail-status')).toHaveText('Capturée');
  await merchant.getByTestId('refund').click();
  await merchant.getByTestId('refund-amount').fill('30');
  await merchant.getByTestId('refund-reason').fill('Un thé en trop');
  await merchant.getByTestId('refund-submit').click();
  await expect(merchant.getByTestId('detail-notice')).toHaveText('Remboursement effectué.');
  await expect(merchant.getByTestId('detail-refunded')).toHaveText(/30,00\s*MAD/);
  expect(await world.available()).toBe(before - 9000 + 3000);

  // 6. Console du switch (administrateur) : la transaction dans le journal
  const admin = await openFront(browser, CONSOLE_URL, 'Desktop Chrome');
  await consoleLogin(admin, ADMIN_PHONE, ADMIN_PASSWORD);
  const row = await searchJournal(admin, transactionId, async (r) => {
    await expect(r.getByTestId('row-amount')).toHaveText(/90,00\s*MAD/, SHORT);
  });
  await expect(row.getByTestId('row-pan')).toContainText(card.pan.slice(-4));
  await expect(row).not.toContainText(card.pan);

  // 7. Compensation de la journée : la capture et le remboursement sont dans le fichier
  await admin.getByTestId('nav-clearing').click();
  const produced = admin.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/switch/clearing/files'));
  await admin.getByTestId('clearing-run').click();
  const files = (await (await produced).json()) as { fileId: string; issuerId: string }[];
  const file = files.find((f) => f.issuerId === 'BANK_C');
  expect(file, 'fichier BANK_C produit').toBeDefined();
  const fileRow = admin.getByTestId(`file-row-${file!.fileId}`);
  const download = admin.waitForEvent('download');
  await fileRow.getByTestId('file-download').click();
  const csv = readFileSync(await (await download).path(), 'utf8');
  expect(csv).toMatch(new RegExp(`\\nD;CAPTURE;${transactionId};;[^\\n]*;9000;MAD;`));
  expect(csv).toMatch(new RegExp(`\\nD;REFUND;${transactionId};[0-9a-f-]{36};[^\\n]*;3000;MAD;`));
  expect(csv).not.toContain(card.pan);

  // 8. Réconciliation chez l'émetteur (annonce Kafka) : terminée, aucun écart sur cette transaction
  await reconcileFile(admin, fileRow);
  await expect(admin.getByTestId('reconciliation-status')).toContainText('Terminée');
  await expect(admin.getByTestId('reconciliation-totals')).toBeVisible();
  await expect(admin.getByTestId('discrepancy-tx').filter({ hasText: transactionId })).toHaveCount(0);
});

test('avec panne : réponse perdue, la boutique reste en attente puis le reversal annule sans débit', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const before = await world.available();

  // 1. Le testeur de résilience injecte « réponse perdue » vers l'émetteur depuis la console
  const testerConsole = await openFront(browser, CONSOLE_URL, 'Desktop Chrome');
  await consoleLogin(testerConsole, tester.phone, tester.password);
  await applyFault(testerConsole, 'Réponse perdue');

  // 2. Achat à la boutique : la réponse de la banque se perd, la page attend (jamais « accepté »)
  const transactionId = await shopCheckout(page);
  await expect(page.getByTestId('checkout-pending')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('checkout-result')).toHaveCount(0);

  // 3. Le journal du switch montre la transaction en attente (timeout de l'émetteur)
  await searchJournal(testerConsole, transactionId, async (row) => {
    await expect(row.getByTestId('row-status')).toHaveText('En attente', SHORT);
    await expect(row.getByTestId('row-outcome')).toContainText('ISSUER_TIMEOUT', SHORT);
  });

  // 4. Fin de la panne : le reversal libère la provision, la boutique affiche l'annulation
  await testerConsole.getByTestId('nav-faults').click();
  await testerConsole.getByTestId('faults-clear').click();
  await testerConsole.getByTestId('faults-clear-confirm').click();
  await expect(testerConsole.getByTestId('faults-none')).toBeVisible();

  const result = page.getByTestId('checkout-result');
  await expect(result).toHaveAttribute('data-outcome', 'refused', { timeout: 150_000 });
  await expect(result).toContainText('Paiement annulé');
  expect(await world.available()).toBe(before);

  // 5. Journal : annulée, reversal acquitté
  await searchJournal(
    testerConsole,
    transactionId,
    async (row) => {
      await expect(row.getByTestId('row-status')).toHaveText('Annulée', SHORT);
      await expect(row.getByTestId('row-reversal')).toHaveText('Reversal acquitté', SHORT);
    },
    60_000,
  );
});
