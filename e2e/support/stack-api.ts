import { APIRequestContext, expect, request } from '@playwright/test';
import { randomUUID } from 'node:crypto';

/**
 * Préparation des données par l'API publique de la stack (Nginx du socle → gateway), comme infra/e2e/lib.sh :
 * commerçant (clé publiable), porteur, compte crédité et cartes émises. PAN et CVV restent en mémoire du test.
 *   GATEWAY_URL (défaut http://127.0.0.1:8080), E2E_ADMIN_PHONE (défaut 0600000000), E2E_ADMIN_PASSWORD.
 */
// 127.0.0.1 plutôt que localhost : Node essaie ::1 d'abord et le relais IPv6 de Docker Desktop coupe des connexions
export const GATEWAY_URL = process.env['GATEWAY_URL'] ?? 'http://127.0.0.1:8080';
export const ADMIN_PHONE = process.env['E2E_ADMIN_PHONE'] ?? '0600000000';
export const ADMIN_PASSWORD = process.env['E2E_ADMIN_PASSWORD'] ?? '';

export interface IssuedCard {
  readonly id: string;
  readonly pan: string;
  readonly cvv: string;
  readonly expiryMonth: number;
  readonly expiryYear: number;
  /** « MM/AA » tel que saisi dans le formulaire */
  readonly expiry: string;
}

export interface ShopWorld {
  readonly merchantKey: string;
  readonly merchantId: string;
  /** Connexion du commerçant (terminal et espace commerçant) */
  readonly merchantPhone: string;
  readonly merchantPassword: string;
  /** Connexion du porteur (app porteur) */
  readonly clientPhone: string;
  readonly clientPassword: string;
  readonly accountId: string;
  readonly cards: Readonly<Record<string, IssuedCard>>;
  available(): Promise<number>;
  otpOf(transactionId: string): Promise<string>;
  /** QR du portefeuille (app porteur) : carte ajoutée au portefeuille puis cryptogramme pour ce montant */
  walletQr(cardName: string, amount: number): Promise<string>;
  /** Paiement au terminal (POS) par l'API, avec le jeton du commerçant ; renvoie le paiement */
  posPayment(cardName: string, amount: number): Promise<{ transactionId: string; status: string; refusalCode?: string }>;
  /** Même paiement POS avec une carte quelconque (ex. virtuelle lue à l'écran de l'app) */
  posPaymentWith(card: CardData, amount: number): Promise<{ transactionId: string; status: string; refusalCode?: string }>;
  /**
   * Préchauffage du chemin WALLET (switch → token-service, budget de 1 s) par un paiement jetable : à froid, la
   * première détokenisation peut dépasser ce budget (refus BANQUE_INDISPONIBLE, cryptogramme consommé).
   */
  warmUpWallet(cardName: string): Promise<void>;
  /** Prépayée émise par l'agent (compte PREPAID vide, plafond selon le niveau KYC) */
  issuePrepaid(kycLevel?: 'BASIC' | 'VERIFIED' | 'FULL'): Promise<{ cardId: string; accountId: string; pan: string }>;
  /** Paiement e-commerce par la session de la boutique : l'émetteur envoie un OTP au porteur (EN_ATTENTE) */
  ecommercePayment(cardName: string, amount: number): Promise<{ transactionId: string; status: string; pendingReason?: string }>;
  dispose(): Promise<void>;
}

export interface CardData {
  readonly pan: string;
  readonly expiryMonth: number;
  readonly expiryYear: number;
  readonly cvv: string;
}

const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');

async function call(api: APIRequestContext, method: string, path: string, token: string | null, data?: unknown, headers: Record<string, string> = {}) {
  const response = await api.fetch(path, {
    method,
    data,
    headers: { Accept: 'application/json, application/problem+json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    timeout: 30_000,
  });
  const text = await response.text();
  return { status: response.status(), body: text ? JSON.parse(text) : null };
}

async function expectStatus(promise: ReturnType<typeof call>, status: number, what: string) {
  const response = await promise;
  expect(response.status, `${what} : ${JSON.stringify(response.body)}`).toBe(status);
  return response.body;
}

async function login(api: APIRequestContext, phone: string, password: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const response = await call(api, 'POST', '/api/auth/login', null, { phoneNumber: phone, password });
    if (response.status < 500 || attempt === 3) {
      expect(response.status, `connexion de ${phone}`).toBe(200);
      return response.body.accessToken;
    }
  }
}

export type StackRole = 'MERCHANT' | 'CLIENT' | 'RESILIENCE_TESTER' | 'AGENT';

async function createUser(api: APIRequestContext, adminToken: string, role: StackRole) {
  const phone = `06${digits(8)}`;
  const password = `Pw-${digits(6)}-Mdp`;
  const created = await expectStatus(
    call(api, 'POST', '/api/users', adminToken, { phoneNumber: phone, firstName: 'Playwright', lastName: role, nationalId: `PW${digits(8)}`, role }),
    201,
    `création d'un utilisateur ${role}`,
  );
  const firstToken = await login(api, phone, created.temporaryPassword);
  const change = await call(api, 'POST', '/api/auth/change-password', firstToken, { currentPassword: created.temporaryPassword, newPassword: password });
  expect(change.status, 'changement du mot de passe provisoire').toBeLessThan(300);
  return { id: created.user.id as string, phone, password, token: await login(api, phone, password) };
}

export async function prepareShopWorld(cardNames: readonly string[]): Promise<ShopWorld> {
  const api = await request.newContext({ baseURL: GATEWAY_URL });
  const adminToken = await login(api, ADMIN_PHONE, ADMIN_PASSWORD);

  const merchantUser = await createUser(api, adminToken, 'MERCHANT');
  const merchant = await expectStatus(
    call(api, 'POST', '/api/acquirer/merchants', adminToken, { userId: merchantUser.id, name: 'Boutique Playwright', country: 'MA', categoryCode: '5411' }),
    201,
    'création du commerçant',
  );
  const me = await expectStatus(call(api, 'GET', '/api/acquirer/merchants/me', merchantUser.token), 200, 'clé publiable');

  const client = await createUser(api, adminToken, 'CLIENT');
  const holder = await expectStatus(
    call(api, 'POST', '/api/issuer/cardholders', adminToken, { userId: client.id, firstName: 'Porteur', lastName: 'Playwright', phoneNumber: client.phone }),
    201,
    'création du porteur',
  );
  const accountId: string = holder.accounts[0].id;
  const cardholderId: string = holder.id;
  await expectStatus(call(api, 'POST', `/api/issuer/accounts/${accountId}/deposits`, adminToken, { depositId: randomUUID(), amount: 100_000 }), 201, 'versement');

  const cards: Record<string, IssuedCard> = {};
  for (const name of cardNames) {
    const issued = await expectStatus(call(api, 'POST', '/api/issuer/cards', adminToken, { accountId }), 201, `émission de la carte ${name}`);
    const month: number = issued.card.expiryMonth;
    const year: number = issued.card.expiryYear;
    cards[name] = {
      id: issued.card.id,
      pan: issued.pan,
      cvv: issued.cvv,
      expiryMonth: month,
      expiryYear: year,
      expiry: `${String(month).padStart(2, '0')}/${String(year % 100).padStart(2, '0')}`,
    };
  }

  return {
    merchantKey: me.publishableKey,
    merchantId: merchant.merchantId,
    merchantPhone: merchantUser.phone,
    merchantPassword: merchantUser.password,
    clientPhone: client.phone,
    clientPassword: client.password,
    accountId,
    cards,
    async available() {
      const account = await expectStatus(call(api, 'GET', `/api/issuer/accounts/${accountId}`, adminToken), 200, 'solde');
      return account.available as number;
    },
    async otpOf(transactionId: string) {
      // Boîte SMS simulée du porteur : le SMS peut arriver juste après la réponse
      for (let attempt = 0; attempt < 20; attempt++) {
        const inbox = await expectStatus(call(api, 'GET', '/api/issuer/notifications?size=50', client.token), 200, 'boîte SMS');
        const sms = (inbox.content ?? []).find((n: { transactionId?: string }) => n.transactionId === transactionId);
        const code = sms && /(\d{6})/.exec(sms.message as string)?.[1];
        if (code) {
          return code;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      throw new Error(`aucun SMS d'OTP pour ${transactionId}`);
    },
    async walletQr(cardName: string, amount: number) {
      const card = cards[cardName];
      const added = await call(api, 'POST', `/api/issuer/cards/${card.id}/wallet`, client.token, { deviceId: 'playwright-phone' });
      expect(added.status, `ajout au portefeuille : ${JSON.stringify(added.body)}`).toBeLessThan(300);
      const cryptogram = await expectStatus(
        call(api, 'POST', `/api/token/tokens/${added.body.token}/cryptograms`, client.token, { amount, currency: 'MAD' }),
        201,
        'cryptogramme du QR',
      );
      // Ce que l'app porteur met dans le QR : la réponse du token-service telle quelle
      return JSON.stringify(cryptogram);
    },
    async posPayment(cardName: string, amount: number) {
      return this.posPaymentWith(cards[cardName], amount);
    },
    async posPaymentWith(card: CardData, amount: number) {
      const transactionId = randomUUID();
      const response = await call(
        api,
        'POST',
        '/api/acquirer/payments',
        merchantUser.token,
        {
          transactionId,
          merchantId: merchant.merchantId,
          amount,
          currency: 'MAD',
          channel: 'POS',
          card: { pan: card.pan, expiryMonth: card.expiryMonth, expiryYear: card.expiryYear, cvv: card.cvv },
        },
        { 'Idempotency-Key': transactionId },
      );
      expect([201, 202], `paiement POS de ${amount} centimes : ${JSON.stringify(response.body)}`).toContain(response.status);
      // 202 ISSUER_TIMEOUT (stack lente) : décision attendue comme le ferait le terminal (lecture du statut)
      let payment = response.body;
      for (let attempt = 0; payment.status === 'EN_ATTENTE' && attempt < 30; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        payment = await expectStatus(call(api, 'GET', `/api/acquirer/payments/${transactionId}`, merchantUser.token), 200, 'statut du paiement');
      }
      return payment;
    },
    async ecommercePayment(cardName: string, amount: number) {
      const card = cards[cardName];
      const session = await expectStatus(
        call(api, 'POST', '/api/acquirer/checkout/sessions', null, { amount, currency: 'MAD', orderReference: `PW-${digits(6)}` }, { 'X-Merchant-Key': me.publishableKey }),
        201,
        'session de paiement',
      );
      const paid = await call(
        api,
        'POST',
        `/api/acquirer/checkout/sessions/${session.sessionId}/pay`,
        null,
        { card: { pan: card.pan, expiryMonth: card.expiryMonth, expiryYear: card.expiryYear, cvv: card.cvv } },
        { 'X-Checkout-Token': session.checkoutToken, 'Idempotency-Key': session.transactionId },
      );
      expect([201, 202], `paiement e-commerce : ${JSON.stringify(paid.body)}`).toContain(paid.status);
      return paid.body;
    },
    async warmUpWallet(cardName: string) {
      // Préchauffage : les erreurs (503 du provisioning, refus BANQUE_INDISPONIBLE) sont attendues à froid
      for (let attempt = 0; attempt < 5; attempt++) {
        const qr = await this.walletQr(cardName, 100).then(JSON.parse, () => null);
        if (!qr) {
          continue;
        }
        const transactionId = randomUUID();
        const paid = await call(
          api,
          'POST',
          '/api/acquirer/payments',
          merchantUser.token,
          { transactionId, merchantId: merchant.merchantId, amount: 100, currency: 'MAD', channel: 'WALLET', wallet: { token: qr.token, cryptogram: qr.cryptogram, atc: qr.atc } },
          { 'Idempotency-Key': transactionId },
        );
        if (paid.body?.status === 'AUTORISEE') {
          return;
        }
      }
    },
    async issuePrepaid(kycLevel = 'BASIC' as const) {
      const issued = await expectStatus(
        call(api, 'POST', '/api/issuer/cards/prepaid', adminToken, { cardholderId, kycLevel }),
        201,
        'émission de la prépayée',
      );
      return { cardId: issued.card.id as string, accountId: issued.card.accountId as string, pan: issued.pan as string };
    },
    async dispose() {
      await api.dispose();
    },
  };
}

/** Utilisateur d'un rôle donné, mot de passe provisoire déjà changé (ex. RESILIENCE_TESTER pour la console du switch). */
export async function createStaffUser(role: StackRole): Promise<{ phone: string; password: string }> {
  const api = await request.newContext({ baseURL: GATEWAY_URL });
  try {
    const adminToken = await login(api, ADMIN_PHONE, ADMIN_PASSWORD);
    const user = await createUser(api, adminToken, role);
    return { phone: user.phone, password: user.password };
  } finally {
    await api.dispose();
  }
}

/** Lève toutes les pannes du switch (nettoyage d'un scénario de panne, même en échec). */
export async function clearFaults(tester: { phone: string; password: string }): Promise<void> {
  const api = await request.newContext({ baseURL: GATEWAY_URL });
  try {
    const token = await login(api, tester.phone, tester.password);
    const response = await call(api, 'DELETE', '/api/switch/admin/fault-mode', token);
    expect(response.status, 'levée des pannes').toBe(204);
  } finally {
    await api.dispose();
  }
}

export async function blockCard(cardId: string): Promise<void> {
  const api = await request.newContext({ baseURL: GATEWAY_URL });
  try {
    const adminToken = await login(api, ADMIN_PHONE, ADMIN_PASSWORD);
    const response = await call(api, 'POST', `/api/issuer/cards/${cardId}/block`, adminToken, { reason: 'LOST' });
    expect(response.status, `blocage de la carte : ${JSON.stringify(response.body)}`).toBeLessThan(300);
  } finally {
    await api.dispose();
  }
}
