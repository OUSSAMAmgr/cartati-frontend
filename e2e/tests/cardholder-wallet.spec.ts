import { Browser, Page, devices, expect, test } from '@playwright/test';
import { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } from '@zxing/library';
import { ADMIN_PASSWORD, ShopWorld, prepareShopWorld } from '../support/stack-api';

/**
 * Critère d'acceptation du lot L22 : paiement QR de bout en bout. Le porteur ajoute sa carte au portefeuille de
 * l'app (token, jamais de PAN sur le téléphone), génère un QR pour un montant ; le test décode l'IMAGE du QR
 * affichée (pixels du canvas) et le commerçant la présente à son terminal (front A, L20) : paiement accepté et
 * débité une fois, puis le même QR est refusé. Expiration du QR après 60 s (horloge de la page avancée).
 */
test.describe.configure({ mode: 'serial' });
test.skip(!ADMIN_PASSWORD, 'E2E_ADMIN_PASSWORD non défini (mot de passe de l’admin de la stack)');

const ACQUIRER_URL = process.env['E2E_BASE_URL'] ?? 'http://localhost:4200';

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
  await world.warmUpWallet('warmup');
});

test.afterAll(async () => world?.dispose());

const field = (page: Page, testId: string) => page.getByTestId(testId).locator('input');

async function login(page: Page) {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await field(page, 'login-phone').fill(world.clientPhone);
  await field(page, 'login-password').fill(world.clientPassword);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/tabs\/home$/);
}

/** Lit le QR comme le ferait la caméra du terminal : pixels du canvas → décodage ZXing */
async function decodeQr(page: Page): Promise<string> {
  const image = await page
    .getByTestId('qr-code')
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => {
      const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      return { width: canvas.width, height: canvas.height, rgba: Array.from(data) };
    });
  const luminance = new Uint8ClampedArray(image.width * image.height);
  for (let i = 0; i < luminance.length; i++) {
    const [r, g, b] = image.rgba.slice(i * 4, i * 4 + 3);
    luminance[i] = (r * 299 + g * 587 + b * 114) / 1000;
  }
  const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luminance, image.width, image.height)));
  return new QRCodeReader().decode(bitmap).getText();
}

/** Terminal du commerçant (front A) dans un autre navigateur ; renvoie la page connectée sur /terminal */
async function openTerminal(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ ...devices['Desktop Chrome'], baseURL: ACQUIRER_URL });
  const terminal = await context.newPage();
  await terminal.goto('/terminal');
  await expect(terminal).toHaveURL(/\/login\?returnUrl=/);
  await terminal.getByTestId('login-phone').fill(world.merchantPhone);
  await terminal.getByTestId('login-password').fill(world.merchantPassword);
  await terminal.getByTestId('login-submit').click();
  await expect(terminal).toHaveURL(/\/terminal/);
  return terminal;
}

async function presentQr(terminal: Page, payload: string) {
  await terminal.getByRole('tab', { name: 'Mobile' }).click();
  await terminal.getByTestId('qr-payload').fill(payload);
  await terminal.getByTestId('qr-read').click();
  await expect(terminal.getByTestId('qr-summary')).toContainText('ATC');
  await terminal.getByTestId('terminal-pay-wallet').click();
}

test('paiement QR de bout en bout : app porteur → terminal du commerçant', async ({ page, browser }) => {
  const main = world.cards['main'];
  await login(page);
  await page.getByTestId('tab-wallet').click();
  await expect(page).toHaveURL(/\/tabs\/wallet$/);

  // Ajout de la carte : un token, PAN masqué seulement
  await page.getByTestId(`eligible-${main.id}`).getByTestId('wallet-add').click();
  await expect(page.getByTestId('wallet-notice')).toContainText('ajoutée au portefeuille');
  const item = page.getByTestId(`token-${main.id}`);
  await expect(item).toContainText(main.pan.slice(-4));
  await expect(page.getByTestId(`eligible-${main.id}`)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(main.pan);

  // QR pour 87,50 MAD
  await item.getByTestId('token-pay').click();
  await field(page, 'qr-amount-input').fill('87,50');
  await page.getByTestId('qr-generate').click();
  await expect(page.getByTestId('qr-code').locator('canvas')).toBeVisible();
  await expect(page.getByTestId('qr-amount')).toContainText('87,50');
  await expect(page.getByTestId('qr-countdown')).toHaveText(/00:[0-5]\d|01:00/);

  const scanned = await decodeQr(page);
  const content = JSON.parse(scanned);
  expect(Object.keys(content).sort()).toEqual(['amount', 'atc', 'cryptogram', 'expiresAt', 'issuedAt', 'token']);
  expect(content.amount).toBe(8_750);
  expect(scanned).not.toContain(main.pan);
  expect(scanned).toBe(await page.getByTestId('qr-payload').textContent());

  // Le commerçant présente le QR scanné à son terminal : accepté, débité une fois
  const before = await world.available();
  const terminal = await openTerminal(browser);
  await presentQr(terminal, scanned);
  const receipt = terminal.getByTestId('terminal-receipt');
  await expect(receipt.getByTestId('receipt-outcome')).toHaveText('Paiement accepté');
  await expect(receipt.getByTestId('receipt-channel')).toHaveText('Mobile (QR)');
  await expect(receipt.getByTestId('receipt-amount')).toHaveText(/87,50\s*MAD/);
  await expect(receipt.getByTestId('receipt-pan')).toHaveText(`${main.pan.slice(0, 6)}******${main.pan.slice(-4)}`);
  expect(await world.available()).toBe(before - 8_750);

  // Même QR une seconde fois : cryptogramme à usage unique → refusé, sans débit
  await terminal.getByTestId('new-sale').click();
  await presentQr(terminal, scanned);
  await expect(receipt.getByTestId('receipt-outcome')).toHaveText('Paiement refusé');
  expect(await world.available()).toBe(before - 8_750);
  await terminal.context().close();
});

test('un QR expire après 60 s et la carte se retire du portefeuille', async ({ page }) => {
  const main = world.cards['main'];
  await page.clock.install();
  await login(page);
  await page.getByTestId('tab-wallet').click();
  // Nouveau navigateur = nouvel appareil (deviceId propre) : la carte s'y ajoute à nouveau
  await page.getByTestId(`eligible-${main.id}`).getByTestId('wallet-add').click();
  const item = page.getByTestId(`token-${main.id}`);
  await item.getByTestId('token-pay').click();
  await field(page, 'qr-amount-input').fill('10');
  await page.getByTestId('qr-generate').click();
  await expect(page.getByTestId('qr-code')).toBeVisible();

  await page.clock.fastForward(61_000);
  await expect(page.getByTestId('qr-code')).toHaveCount(0);
  await expect(page.getByTestId('qr-expired')).toBeVisible();

  // Retrait : le token est suspendu, la carte redevient « à ajouter »
  await item.getByTestId('token-remove').click();
  await page.locator('ion-action-sheet').getByRole('button', { name: 'Retirer' }).click();
  await expect(page.getByTestId('wallet-notice')).toContainText('retirée du portefeuille');
  await expect(page.getByTestId(`token-${main.id}`)).toHaveCount(0);
  await expect(page.getByTestId(`eligible-${main.id}`)).toBeVisible();
});
