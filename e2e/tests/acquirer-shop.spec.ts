import { Page, Request, expect, test } from '@playwright/test';
import { ADMIN_PASSWORD, IssuedCard, ShopWorld, blockCard, prepareShopWorld } from '../support/stack-api';

/**
 * Front A (L19) : boutique → panier → page de paiement → OTP → résultat, contre la stack Compose réelle.
 * Prérequis : stack commune avec les services A, B, C ; front servi sur E2E_BASE_URL (ng serve acquirer-web).
 */
test.describe.configure({ mode: 'serial' });
test.skip(!ADMIN_PASSWORD, 'E2E_ADMIN_PASSWORD non défini (mot de passe de l’admin de la stack)');

let world: ShopWorld;
/** Erreurs de la console du navigateur (violations de CSP comprises) : aucune n'est tolérée */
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
  world = await prepareShopWorld(['main', 'blocked']);
  await blockCard(world.cards['blocked'].id);
});

test.afterAll(async () => world?.dispose());

async function openShop(page: Page) {
  // La même application sert n'importe quel commerçant : sa clé publiable vient de /shop-config.json
  await page.route('**/shop-config.json', (route) =>
    route.fulfill({ json: { shopName: 'Boutique Playwright', merchantKey: world.merchantKey } }),
  );
  await page.goto('/shop');
  await expect(page.getByRole('link', { name: 'Boutique Playwright' })).toBeVisible();
}

/** Ajoute 2 thés (2 × 45,00) et ouvre la page de paiement ; renvoie le transactionId affiché. */
async function checkoutTwoTeas(page: Page): Promise<string> {
  const tea = page.getByTestId('product-the-menthe');
  await tea.getByRole('button', { name: 'Ajouter au panier' }).click();
  await tea.getByRole('button', { name: 'Ajouter au panier' }).click();
  await page.getByTestId('cart-link').click();
  await expect(page.getByTestId('cart-total')).toHaveText(/90,00\s*MAD/);
  await page.getByTestId('checkout-button').click();
  await expect(page.getByTestId('card-form')).toBeVisible();
  await expect(page.getByTestId('checkout-amount')).toHaveText(/90,00\s*MAD/);
  const transactionId = (await page.getByTestId('transaction-id').textContent())?.trim() ?? '';
  expect(transactionId).toMatch(/^[0-9a-f-]{36}$/);
  return transactionId;
}

async function fillCard(page: Page, card: IssuedCard) {
  await page.getByTestId('pan').fill(card.pan.replace(/(\d{4})(?=\d)/g, '$1 '));
  await page.getByTestId('expiry').fill(card.expiry);
  await page.getByTestId('cvv').fill(card.cvv);
}

function payRequests(page: Page): Request[] {
  const sent: Request[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/api\/acquirer\/checkout\/sessions\/[^/]+\/pay$/.test(req.url())) {
      sent.push(req);
    }
  });
  return sent;
}

test('paiement accepté après OTP, un seul débit malgré le double clic', async ({ page }) => {
  await openShop(page);
  const transactionId = await checkoutTwoTeas(page);
  const before = await world.available();
  const sent = payRequests(page);

  await fillCard(page, world.cards['main']);
  await page.getByTestId('pay-button').dblclick();

  const otpInput = page.getByTestId('otp-input');
  await expect(otpInput).toBeVisible();
  await expect(page.getByTestId('otp-attempts')).toContainText('Essais restants');
  expect(sent).toHaveLength(1);
  expect(sent[0].postDataJSON()).toEqual({
    card: { pan: world.cards['main'].pan, expiryMonth: world.cards['main'].expiryMonth, expiryYear: world.cards['main'].expiryYear, cvv: world.cards['main'].cvv },
  });
  expect(sent[0].headers()['idempotency-key']).toBe(transactionId);

  await otpInput.fill(await world.otpOf(transactionId));
  await page.getByTestId('otp-submit').click();

  const result = page.getByTestId('checkout-result');
  await expect(result).toHaveAttribute('data-outcome', 'accepted');
  await expect(result).toContainText('Paiement accepté');
  await expect(result).toContainText(transactionId);
  await expect(result).toContainText(`•••• •••• •••• ${world.cards['main'].pan.slice(-4)}`);
  await expect(result).not.toContainText(world.cards['main'].pan);
  await expect(page.getByTestId('authorization-code')).not.toBeEmpty();
  expect(await world.available()).toBe(before - 9000);
  expect(sent).toHaveLength(1);

  // Commande payée : panier vidé, aucune donnée de carte dans le stockage du navigateur
  await expect(page.getByTestId('cart-link')).not.toContainText('2');
  const storage = await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));
  expect(storage).not.toContain(world.cards['main'].pan);
  expect(storage).not.toContain(transactionId);
});

test('paiement refusé : carte bloquée, libellé en français, aucun débit', async ({ page }) => {
  await openShop(page);
  await checkoutTwoTeas(page);
  const before = await world.available();

  await fillCard(page, world.cards['blocked']);
  await page.getByTestId('pay-button').click();

  const result = page.getByTestId('checkout-result');
  await expect(result).toHaveAttribute('data-outcome', 'refused');
  await expect(page.getByTestId('refusal-message')).toHaveText('Carte bloquée. Contactez votre banque.');
  expect(await world.available()).toBe(before);

  // Une autre carte = une nouvelle session, donc un nouveau transactionId
  await page.getByTestId('retry-payment').click();
  await expect(page.getByTestId('card-form')).toBeVisible();
});

test('saisie invalide bloquée avant tout envoi (Luhn, expiration, CVV)', async ({ page }) => {
  await openShop(page);
  await checkoutTwoTeas(page);
  const sent = payRequests(page);

  await page.getByTestId('pan').fill('4111 1111 1111 1112');
  await page.getByTestId('expiry').fill('01/20');
  await page.getByTestId('cvv').fill('12');
  await page.getByTestId('pay-button').click();

  await expect(page.getByText('Numéro de carte invalide')).toBeVisible();
  await expect(page.getByText('Carte expirée')).toBeVisible();
  await expect(page.getByText('3 ou 4 chiffres')).toBeVisible();
  expect(sent).toHaveLength(0);
});

test('rechargement de la page : même session, même transactionId', async ({ page }) => {
  await openShop(page);
  const transactionId = await checkoutTwoTeas(page);
  await page.reload();
  await expect(page.getByTestId('card-form')).toBeVisible();
  await expect(page.getByTestId('transaction-id')).toHaveText(transactionId);
});
