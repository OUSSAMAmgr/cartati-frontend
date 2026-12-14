import { Page, expect, test } from '@playwright/test';
import { ADMIN_PASSWORD, ShopWorld, prepareShopWorld } from '../support/stack-api';

/**
 * App porteur (L21), version web dans un navigateur mobile (Pixel 7), contre la stack Compose réelle :
 * consulter ses comptes et cartes, bloquer / débloquer / faire opposition, plafonds, PAN complet après
 * ré-authentification, opérations et boîte SMS (OTP d'un paiement e-commerce).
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
  world = await prepareShopWorld(['main', 'spare']);
});

test.afterAll(async () => world?.dispose());

const last4 = (pan: string) => pan.slice(-4);

/** Champ natif d'un ion-input (Ionic 8 : input dans le DOM léger du composant) */
const field = (page: Page, testId: string) => page.getByTestId(testId).locator('input');

/** Connexion par l'écran de login ; l'access token reste en mémoire (pas de page.goto ensuite). */
async function login(page: Page) {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await field(page, 'login-phone').fill(world.clientPhone);
  await field(page, 'login-password').fill(world.clientPassword);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/tabs\/home$/);
}

async function openCard(page: Page, cardName: string) {
  const card = world.cards[cardName];
  await page.getByTestId(`card-${card.id}`).click();
  await expect(page).toHaveURL(new RegExp(`/tabs/home/cards/${card.id}$`));
  await expect(page.getByTestId('masked-pan')).toContainText(last4(card.pan));
}

/** Ionic garde les écrans précédents dans le DOM (masqués) : viser l'écran affiché */
const visible = (page: Page) => page.locator('ion-router-outlet .ion-page:not(.ion-page-hidden)');
const detailStatus = (page: Page) => page.getByTestId('card-visual').getByTestId('card-status');

test('connexion refusée avec un mauvais mot de passe', async ({ page }) => {
  await page.goto('/login');
  await field(page, 'login-phone').fill(world.clientPhone);
  await field(page, 'login-password').fill('Mauvais-2026');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('login-error')).toHaveText('Numéro de téléphone ou mot de passe incorrect.');
});

test('consulter ses cartes puis bloquer, débloquer et faire opposition', async ({ page }) => {
  await login(page);
  const main = world.cards['main'];
  const item = page.getByTestId(`card-${main.id}`);
  await expect(item).toContainText(last4(main.pan));
  await expect(item).not.toContainText(main.pan);
  await expect(item.getByTestId('card-status')).toHaveText('Active');
  await expect(page.getByTestId('available').first()).toContainText('1');

  await openCard(page, 'main');
  await expect(detailStatus(page)).toHaveText('Active');

  // Blocage temporaire : confirmé dans la feuille d'actions
  await page.getByTestId('block-card').click();
  await page.locator('ion-action-sheet').getByRole('button', { name: 'Bloquer', exact: true }).click();
  await expect(detailStatus(page)).toHaveText('Bloquée');
  await expect(page.getByTestId('card-notice')).toHaveText('Carte bloquée.');

  // L'émetteur refuse vraiment la carte : paiement au terminal refusé CARTE_BLOQUEE
  const refused = await world.posPayment('main', 1_500);
  expect([refused.status, refused.refusalCode]).toEqual(['REFUSEE', 'CARTE_BLOQUEE']);

  await page.getByTestId('unblock-card').click();
  await expect(detailStatus(page)).toHaveText('Active');
  await expect(page.getByTestId('card-notice')).toHaveText('Carte débloquée.');

  // Opposition pour perte : définitive, plus de bouton « Débloquer »
  await page.getByTestId('oppose-card').click();
  await page.locator('ion-action-sheet').getByRole('button', { name: 'Carte perdue' }).click();
  await expect(detailStatus(page)).toHaveText('Bloquée');
  await expect(page.getByTestId('block-reason')).toHaveText('Opposition : carte perdue');
  await expect(page.getByTestId('unblock-card')).toHaveCount(0);
  await expect(page.getByTestId('block-card')).toHaveCount(0);

  // Retour à l'accueil : la liste est relue
  await visible(page).locator('ion-back-button').click();
  await expect(page).toHaveURL(/\/tabs\/home$/);
  await expect(page.getByTestId(`card-${main.id}`).getByTestId('card-status')).toHaveText('Bloquée');
});

test('plafonds en dirhams et numéro complet après ré-authentification', async ({ page }) => {
  await login(page);
  await openCard(page, 'spare');

  await field(page, 'daily-limit').fill('6000');
  await field(page, 'monthly-limit').fill('5000');
  await page.getByTestId('save-limits').click();
  await expect(page.getByTestId('card-error')).toHaveText('Le plafond journalier ne peut pas dépasser le plafond mensuel.');

  await field(page, 'daily-limit').fill('3000,50');
  await field(page, 'monthly-limit').fill('10 000');
  await page.getByTestId('save-limits').click();
  await expect(page.getByTestId('card-notice')).toHaveText('Plafonds mis à jour.');
  await expect(page.locator('form[data-testid=limits-form]')).toContainText('3.000,50');

  // Au-delà du maximum de la banque : refusé par l'émetteur (422 PLAFONDS_INVALIDES)
  await field(page, 'daily-limit').fill('999999');
  await field(page, 'monthly-limit').fill('999999');
  await page.getByTestId('save-limits').click();
  await expect(page.getByTestId('card-error')).toHaveText('Plafonds hors des bornes autorisées pour cette carte.');

  // PAN complet : mot de passe redemandé, affiché puis masqué à la demande
  const spare = world.cards['spare'];
  await page.getByTestId('reveal-pan').click();
  await page.locator('ion-alert input').fill(world.clientPassword);
  await page.locator('ion-alert').getByRole('button', { name: 'Afficher' }).click();
  await expect(page.getByTestId('full-pan')).toHaveText(spare.pan.replace(/(\d{4})(?=\d)/g, '$1 '));
  await page.getByTestId('hide-pan').click();
  await expect(page.getByTestId('full-pan')).toHaveCount(0);
  await expect(page.getByTestId('masked-pan')).toContainText(last4(spare.pan));
});

test('le SMS d’OTP d’un paiement en ligne arrive dans la boîte, le paiement dans les opérations', async ({ page }) => {
  await login(page);
  const payment = await world.ecommercePayment('spare', 4_200);
  expect([payment.status, payment.pendingReason]).toEqual(['EN_ATTENTE', 'OTP_REQUIRED']);
  const otp = await world.otpOf(payment.transactionId);

  await page.getByTestId('tab-inbox').click();
  await expect(page).toHaveURL(/\/tabs\/inbox$/);
  await expect(visible(page).getByTestId('otp-code').first()).toHaveText(otp);

  await page.getByTestId('tab-operations').click();
  const row = visible(page).getByTestId(`operation-${payment.transactionId}`);
  await expect(row).toContainText('42,00');
  await expect(row).toContainText('En attente');
  await expect(row).toContainText(last4(world.cards['spare'].pan));
});
