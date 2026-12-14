import { Page, Request, expect, test } from '@playwright/test';
import { ADMIN_PASSWORD, ShopWorld, prepareShopWorld } from '../support/stack-api';

/**
 * Front A (L20) : terminal simulé du commerçant, contre la stack Compose réelle.
 * Carte saisie (canal POS) et QR du portefeuille collé (canal WALLET, cryptogramme du token-service).
 */
test.describe.configure({ mode: 'serial' });
test.skip(!ADMIN_PASSWORD, 'E2E_ADMIN_PASSWORD non défini (mot de passe de l’admin de la stack)');

let world: ShopWorld;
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
  world = await prepareShopWorld(['main', 'warmup']);
  // Chemin WALLET switch → token-service préchauffé (budget de 1 s dépassé à froid → BANQUE_INDISPONIBLE)
  await world.warmUpWallet('warmup');
});

test.afterAll(async () => world?.dispose());

/** Connexion par l'écran de login (l'access token reste en mémoire : pas de page.goto ensuite). */
async function loginAsMerchant(page: Page, target = '/terminal') {
  await page.goto(target);
  await expect(page).toHaveURL(/\/login\?returnUrl=/);
  await page.getByTestId('login-phone').fill(world.merchantPhone);
  await page.getByTestId('login-password').fill(world.merchantPassword);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(new RegExp(target.replace('/', '\\/')));
}

async function typeAmount(page: Page, keys: string[]) {
  for (const key of keys) {
    await page.getByTestId(`key-${key}`).click();
  }
}

function paymentRequests(page: Page): Request[] {
  const sent: Request[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/api\/acquirer\/payments$/.test(req.url())) {
      sent.push(req);
    }
  });
  return sent;
}

test('le terminal exige la connexion du commerçant', async ({ page }) => {
  await page.goto('/terminal');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Fterminal/);
  await page.getByTestId('login-phone').fill(world.merchantPhone);
  await page.getByTestId('login-password').fill('Mauvais-Mot-2026');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('login-error')).toHaveText(/incorrect/);
});

test('carte saisie au terminal : ticket accepté, une seule demande malgré le double appui', async ({ page }) => {
  await loginAsMerchant(page);
  const transactionId = (await page.getByTestId('terminal-transaction-id').textContent())?.trim();
  await typeAmount(page, ['1', '2', '5', '0']);
  await expect(page.getByTestId('terminal-amount')).toHaveText(/12,50\s*MAD/);

  const card = world.cards['main'];
  await page.getByTestId('terminal-pan').fill(card.pan);
  await page.getByTestId('terminal-expiry').fill(card.expiry);
  await page.getByTestId('terminal-cvv').fill(card.cvv);
  const before = await world.available();
  const sent = paymentRequests(page);
  await page.getByTestId('terminal-pay-card').dblclick();

  const receipt = page.getByTestId('terminal-receipt');
  await expect(receipt.getByTestId('receipt-outcome')).toHaveText('Paiement accepté');
  await expect(receipt.getByTestId('receipt-amount')).toHaveText(/12,50\s*MAD/);
  await expect(receipt.getByTestId('receipt-pan')).toHaveText(`${card.pan.slice(0, 6)}******${card.pan.slice(-4)}`);
  await expect(receipt.getByTestId('receipt-channel')).toHaveText('Carte');
  await expect(receipt).toContainText(transactionId ?? '—');
  expect(sent).toHaveLength(1);
  expect(sent[0].headers()['idempotency-key']).toBe(transactionId);
  const body = sent[0].postDataJSON();
  expect(body).toMatchObject({ transactionId, merchantId: world.merchantId, amount: 1250, channel: 'POS' });
  expect(await world.available()).toBe(before - 1250);

  // Le PAN ne reste nulle part dans le navigateur
  const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));
  expect(stored).not.toContain(card.pan);

  await page.getByTestId('new-sale').click();
  await expect(page.getByTestId('terminal-amount')).toHaveText(/0,00\s*MAD/);
  await expect(page.getByTestId('terminal-transaction-id')).not.toHaveText(transactionId ?? '');
});

test('QR du portefeuille collé : accepté, puis refusé s’il est rejoué', async ({ page }) => {
  const qr = await world.walletQr('main', 2500);
  await loginAsMerchant(page);
  await page.getByRole('tab', { name: 'Mobile' }).click();

  // Le lecteur caméra (@zxing/ngx-scanner) se charge à la demande ; sans caméra, le collage reste possible
  await page.getByTestId('camera-on').click();
  await expect(page.locator('ct-qr-scanner zxing-scanner')).toBeAttached();
  await page.getByRole('button', { name: 'Arrêter la caméra' }).click();

  await page.getByTestId('qr-payload').fill('pas un QR');
  await page.getByTestId('qr-read').click();
  await expect(page.getByTestId('qr-error')).toBeVisible();

  await page.getByTestId('qr-payload').fill(qr);
  await page.getByTestId('qr-read').click();
  await expect(page.getByTestId('qr-summary')).toContainText('ATC');
  // Montant repris du QR (pavé vide)
  await expect(page.getByTestId('terminal-amount')).toHaveText(/25,00\s*MAD/);
  const sent = paymentRequests(page);
  await page.getByTestId('terminal-pay-wallet').click();

  const receipt = page.getByTestId('terminal-receipt');
  await expect(receipt.getByTestId('receipt-outcome')).toHaveText('Paiement accepté');
  await expect(receipt.getByTestId('receipt-channel')).toHaveText('Mobile (QR)');
  const card = world.cards['main'];
  await expect(receipt.getByTestId('receipt-pan')).toHaveText(`${card.pan.slice(0, 6)}******${card.pan.slice(-4)}`);
  const body = sent[0].postDataJSON();
  expect(body.channel).toBe('WALLET');
  expect(body.card).toBeUndefined();
  expect(Object.keys(body.wallet).sort()).toEqual(['atc', 'cryptogram', 'token']);

  // Même QR pour une nouvelle vente : cryptogramme à usage unique → refus, sans débit
  const before = await world.available();
  await page.getByTestId('new-sale').click();
  await page.getByRole('tab', { name: 'Mobile' }).click();
  await page.getByTestId('qr-payload').fill(qr);
  await page.getByTestId('qr-read').click();
  await page.getByTestId('terminal-pay-wallet').click();
  await expect(receipt.getByTestId('receipt-outcome')).toHaveText('Paiement refusé');
  await expect(receipt.getByTestId('receipt-refusal')).toHaveText('Paiement refusé par mesure de sécurité.');
  expect(await world.available()).toBe(before);
});
