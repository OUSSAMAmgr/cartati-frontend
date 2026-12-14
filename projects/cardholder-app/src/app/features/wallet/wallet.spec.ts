import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '@cartati/shared';
import { CardResponse, CardsService } from '@cartati/shared/api/issuer';
import { Cryptogram, CryptogramsService, TokenView, TokensService } from '@cartati/shared/api/token';
import { Subject, of, throwError } from 'rxjs';
import { CardholderContext } from '../../core/cardholder-context';
import { DEVICE_ID_KEY, deviceId } from '../../core/device-id';
import { QrPaymentStore } from './qr-payment.store';
import { WalletStore } from './wallet.store';
import { cryptogramLifetimeMs, deviceTokens, walletEligibleCards, walletQrPayload } from './wallet-rules';

const CRYPTOGRAM: Cryptogram = {
  token: '9876543210123456',
  cryptogram: 'q7Lr3m0x9VbH2kTzXo1Y4w',
  atc: 7,
  amount: 12_550,
  issuedAt: '2026-12-14T10:00:00Z',
  expiresAt: '2026-12-14T10:01:00Z',
};

const token = (overrides: Partial<TokenView> = {}): TokenView => ({
  token: '9876543210123456',
  cardId: 'card-1',
  deviceId: 'phone-1',
  maskedPan: '453210******7890',
  status: 'ACTIVE',
  createdAt: '2026-12-14T09:00:00Z',
  ...overrides,
});

describe('règles du portefeuille', () => {
  it('puts_only_the_cryptogram_fields_in_the_qr_and_never_a_pan', () => {
    const payload = JSON.parse(walletQrPayload({ ...CRYPTOGRAM, pan: '4532101234567890' } as Cryptogram));
    expect(payload).toEqual(CRYPTOGRAM);
    expect(JSON.stringify(payload)).not.toContain('4532101234567890');
  });

  it('counts_the_qr_lifetime_from_the_server_duration_not_its_clock', () => {
    expect(cryptogramLifetimeMs(CRYPTOGRAM)).toBe(60_000);
    expect(cryptogramLifetimeMs({ ...CRYPTOGRAM, expiresAt: '2026-12-14T10:00:30Z' })).toBe(30_000);
    expect(cryptogramLifetimeMs({ ...CRYPTOGRAM, expiresAt: 'n/a' })).toBe(60_000);
    expect(cryptogramLifetimeMs({ ...CRYPTOGRAM, expiresAt: '2026-12-14T11:00:00Z' })).toBe(60_000);
  });

  it('keeps_the_active_tokens_of_this_device_only', () => {
    const tokens = [token(), token({ token: '1', deviceId: 'other' }), token({ token: '2', status: 'SUSPENDED' })];
    expect(deviceTokens(tokens, 'phone-1').map((t) => t.token)).toEqual(['9876543210123456']);
  });

  it('offers_active_cards_not_yet_in_the_wallet', () => {
    const now = Date.parse('2026-12-14T10:00:00Z');
    const cards: CardResponse[] = [
      { id: 'card-1', status: 'ACTIVE' },
      { id: 'card-2', status: 'ACTIVE' },
      { id: 'card-3', status: 'BLOCKED' },
      { id: 'card-4', status: 'ACTIVE', type: 'VIRTUAL', validUntil: '2026-12-14T09:00:00Z' },
    ];
    expect(walletEligibleCards(cards, [token()], now).map((c) => c.id)).toEqual(['card-2']);
  });

  it('keeps_the_same_device_id_across_launches', () => {
    localStorage.removeItem(DEVICE_ID_KEY);
    const first = deviceId();
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(deviceId()).toBe(first);
    expect(deviceId(null)).not.toBe(first);
  });
});

describe('portefeuille (app porteur)', () => {
  function setup() {
    localStorage.setItem(DEVICE_ID_KEY, 'phone-1');
    const tokensApi = { listTokens: jest.fn(() => of([token(), token({ token: '5', deviceId: 'other' })])), suspendToken: jest.fn() };
    const cardsApi = {
      findByAccount: jest.fn(() => of([{ id: 'card-1', status: 'ACTIVE' }, { id: 'card-2', status: 'ACTIVE', maskedPan: '453210******1111' }])),
      addToWallet: jest.fn(),
    };
    const context = { load: jest.fn(() => of({})), accounts: signal([{ id: 'cur-1', type: 'CURRENT' }]) };
    TestBed.configureTestingModule({
      providers: [
        WalletStore,
        { provide: TokensService, useValue: tokensApi },
        { provide: CardsService, useValue: cardsApi },
        { provide: CardholderContext, useValue: context },
      ],
    });
    const store = TestBed.inject(WalletStore);
    store.load();
    return { store, tokensApi, cardsApi };
  }

  it('lists_this_device_tokens_and_the_cards_that_can_be_added', () => {
    const { store } = setup();
    expect(store.tokens().map((t) => t.cardId)).toEqual(['card-1']);
    expect(store.eligible().map((c) => c.id)).toEqual(['card-2']);
  });

  it('adds_a_card_for_this_device_then_reloads', () => {
    const { store, cardsApi, tokensApi } = setup();
    cardsApi.addToWallet.mockReturnValue(of(token({ token: '7', cardId: 'card-2' })));

    store.add({ id: 'card-2', maskedPan: '453210******1111' });

    expect(cardsApi.addToWallet).toHaveBeenCalledWith({ id: 'card-2', walletProvisioningRequest: { deviceId: 'phone-1' } });
    expect(store.notice()).toBe('Carte 453210******1111 ajoutée au portefeuille.');
    expect(tokensApi.listTokens).toHaveBeenCalledTimes(2);
  });

  it('removes_a_token_and_reports_an_unavailable_token_service', () => {
    const { store, tokensApi } = setup();
    tokensApi.suspendToken.mockReturnValueOnce(throwError(() => new ApiError(503, 'TOKEN_SERVICE_INDISPONIBLE')));

    store.remove(token());
    expect(store.error()).toBe('Le portefeuille est momentanément indisponible.');

    tokensApi.suspendToken.mockReturnValueOnce(of(undefined));
    store.remove(token());
    expect(tokensApi.suspendToken).toHaveBeenLastCalledWith({ token: '9876543210123456' });
    expect(store.notice()).toContain('retirée du portefeuille');
  });
});

describe('paiement par QR (app porteur)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-14T12:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  function setup() {
    const api = { generateCryptogram: jest.fn() };
    TestBed.configureTestingModule({ providers: [QrPaymentStore, { provide: CryptogramsService, useValue: api }] });
    return { store: TestBed.inject(QrPaymentStore), api };
  }

  it('asks_a_cryptogram_for_the_amount_in_cents_and_shows_the_qr_for_its_lifetime', () => {
    const { store, api } = setup();
    // Horloge du serveur décalée de 2 h : le compte à rebours part quand même de 60 s
    api.generateCryptogram.mockReturnValue(of(CRYPTOGRAM));

    expect(store.generate('9876543210123456', '125,50')).toBe(true);

    expect(api.generateCryptogram).toHaveBeenCalledWith({ token: '9876543210123456', cryptogramRequest: { amount: 12_550, currency: 'MAD' } });
    expect(JSON.parse(store.qr()?.payload ?? '{}')).toMatchObject({ token: '9876543210123456', atc: 7, amount: 12_550 });
    expect(store.countdown()).toBe('01:00');

    jest.advanceTimersByTime(45_000);
    expect(store.countdown()).toBe('00:15');
    expect(store.expired()).toBe(false);

    jest.advanceTimersByTime(15_000);
    expect(store.qr()).toBeNull();
    expect(store.expired()).toBe(true);
  });

  it('refuses_an_invalid_amount_and_ignores_a_double_tap', () => {
    const { store, api } = setup();
    expect(store.generate('t', '12,345')).toBe(false);
    expect(store.error()).toContain('montant');

    api.generateCryptogram.mockReturnValue(new Subject());
    store.generate('t', '10');
    expect(store.generate('t', '10')).toBe(false);
    expect(api.generateCryptogram).toHaveBeenCalledTimes(1);
  });

  it('shows_the_french_message_of_a_suspended_token', () => {
    const { store, api } = setup();
    api.generateCryptogram.mockReturnValue(throwError(() => new ApiError(409, 'TOKEN_INACTIF')));

    store.generate('t', '10');

    expect(store.error()).toBe("Cette carte n'est plus active dans le portefeuille.");
    expect(store.qr()).toBeNull();
    expect(store.busy()).toBe(false);
  });
});
