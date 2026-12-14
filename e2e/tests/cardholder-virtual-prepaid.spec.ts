import { Page, expect, test } from '@playwright/test';
import { ADMIN_PASSWORD, ShopWorld, prepareShopWorld } from '../support/stack-api';

/**
 * App porteur (L22) : carte virtuelle créée par le porteur (PAN et CVV affichés une fois, compte à rebours,
 * usage unique consommé par un vrai paiement, révocation) et carte prépayée (plafond KYC, recharge depuis le
 * compte courant, clôture avec remboursement du solde), contre la stack Compose réelle.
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
  world = await prepareShopWorld([]);
});

test.afterAll(async () => world?.dispose());

const field = (page: Page, testId: string) => page.getByTestId(testId).locator('input');
const visible = (page: Page) => page.locator('ion-router-outlet .ion-page:not(.ion-page-hidden)');
const detailStatus = (page: Page) => page.getByTestId('card-visual').getByTestId('card-status');

async function login(page: Page) {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await field(page, 'login-phone').fill(world.clientPhone);
  await field(page, 'login-password').fill(world.clientPassword);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/tabs\/home$/);
}

async function backHome(page: Page) {
  await visible(page).locator('ion-back-button').click();
  await expect(page).toHaveURL(/\/tabs\/home$/);
}

test('carte virtuelle à usage unique : création, paiement unique, révocation', async ({ page }) => {
  await login(page);
  await page.getByTestId('new-virtual-card').click();
  await expect(page).toHaveURL(/\/tabs\/home\/virtual-cards\/new$/);

  // Saisie refusée avant l'envoi
  await field(page, 'virtual-max-amount').fill('0');
  await page.getByTestId('virtual-submit').click();
  await expect(page.getByTestId('virtual-error')).toContainText('montant maximum');

  await field(page, 'virtual-max-amount').fill('300');
  await page.getByTestId('usage-single').click();
  await page.getByTestId('virtual-submit').click();

  // PAN et CVV affichés une seule fois : le test les lit comme le porteur les noterait
  const shown = page.getByTestId('issued-virtual');
  await expect(shown).toBeVisible();
  const pan = (await page.getByTestId('issued-pan').innerText()).replace(/\s/g, '');
  const cvv = (await page.getByTestId('issued-cvv').innerText()).trim();
  const [, mm, yy] = /Exp\. (\d{2})\/(\d{2})/.exec(await shown.innerText()) ?? [];
  expect(pan).toMatch(/^\d{16}$/);
  expect(cvv).toMatch(/^\d{3}$/);

  await page.getByTestId('issued-done').click();
  await expect(page).toHaveURL(/\/tabs\/home\/cards\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('masked-pan')).toContainText(pan.slice(-4));
  await expect(page.getByTestId('masked-pan')).not.toContainText(pan);
  await expect(page.getByTestId('virtual-usage')).toHaveText('Usage unique');
  await expect(page.getByTestId('virtual-max')).toContainText('300,00');
  await expect(page.getByTestId('virtual-countdown')).toContainText(/\d h \d{2} min/);
  await expect(page.getByTestId('oppose-card')).toHaveCount(0);
  await expect(page.getByTestId('limits-form')).toHaveCount(0);

  // Vrai paiement au terminal avec la carte virtuelle : accordé, puis la carte est consommée
  const card = { pan, cvv, expiryMonth: Number(mm), expiryYear: 2000 + Number(yy) };
  const paid = await world.posPaymentWith(card, 12_000);
  expect(paid.status).toBe('AUTORISEE');
  const again = await world.posPaymentWith(card, 1_000);
  expect(again.status).toBe('REFUSEE');

  await backHome(page);
  await page.getByText(pan.slice(-4)).first().click();
  await expect(detailStatus(page)).toHaveText('Utilisée');

  // Révocation confirmée
  await page.getByTestId('close-card').click();
  await page.locator('ion-alert').getByRole('button', { name: 'Confirmer' }).click();
  await expect(page.getByTestId('card-notice')).toHaveText('Carte virtuelle révoquée : elle ne peut plus payer.');
  await expect(detailStatus(page)).toHaveText('Clôturée');
  await expect(page.getByTestId('close-card')).toHaveCount(0);
});

test('carte prépayée : plafond KYC, recharge depuis le compte courant, clôture avec remboursement', async ({ page }) => {
  const prepaid = await world.issuePrepaid('BASIC');
  const before = await world.available();
  await login(page);

  await page.getByTestId(`card-${prepaid.cardId}`).click();
  await expect(page.getByTestId('masked-pan')).toContainText(prepaid.pan.slice(-4));
  await expect(page.getByTestId('prepaid-available')).toContainText('0,00');
  await expect(page.getByTestId('prepaid-ceiling')).toContainText('2.000,00');

  // Au-delà du plafond KYC (2 000 MAD au niveau basique) : refusé par l'app, rien n'est envoyé
  await field(page, 'topup-amount').fill('2500');
  await page.getByTestId('topup-submit').click();
  await expect(page.getByTestId('card-error')).toContainText('plafond de votre niveau KYC');

  await field(page, 'topup-amount').fill('450,50');
  await page.getByTestId('topup-submit').click();
  await expect(page.getByTestId('card-notice')).toContainText('Recharge de 450,50');
  await expect(page.getByTestId('prepaid-available')).toContainText('450,50');
  await expect(page.getByTestId('topup-room')).toContainText('1.549,50');
  expect(await world.available()).toBe(before - 45_050);

  // Clôture : le solde revient sur le compte courant
  await page.getByTestId('close-card').click();
  await page.locator('ion-alert').getByRole('button', { name: 'Confirmer' }).click();
  await expect(page.getByTestId('card-notice')).toContainText('450,50');
  await expect(page.getByTestId('card-notice')).toContainText('remboursés sur votre compte courant');
  await expect(detailStatus(page)).toHaveText('Clôturée');
  expect(await world.available()).toBe(before);
});
