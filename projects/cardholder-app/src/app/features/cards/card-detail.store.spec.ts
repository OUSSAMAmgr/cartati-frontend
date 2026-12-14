import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiError, AuthSession } from '@cartati/shared';
import { AccountResponse, BlockCardRequestReasonEnum, CardResponse, CardsService } from '@cartati/shared/api/issuer';
import { of, throwError } from 'rxjs';
import { CardholderContext } from '../../core/cardholder-context';
import { LoginIdentity } from '../../core/login-identity';
import { CardDetailStore, REVEAL_DISPLAY_MS } from './card-detail.store';

const ACTIVE: CardResponse = { id: 'card-1', status: 'ACTIVE', maskedPan: '453210******7890', dailyLimit: 500_000, monthlyLimit: 2_000_000 };
const PREPAID: CardResponse = { ...ACTIVE, type: 'PREPAID', accountId: 'pp-1' };
const VIRTUAL: CardResponse = { ...ACTIVE, type: 'VIRTUAL', accountId: 'cur-1', virtualUsage: 'SINGLE_USE', maxAmount: 25_000 };
const ACCOUNTS: AccountResponse[] = [
  { id: 'cur-1', type: 'CURRENT', available: 500_000 },
  { id: 'pp-1', type: 'PREPAID', available: 10_000, held: 0, maxBalance: 200_000, kycLevel: 'BASIC' },
];

function setup(card: CardResponse = ACTIVE) {
  const api = {
    findById: jest.fn(() => of(card)),
    block: jest.fn(),
    unblock: jest.fn(),
    changeLimits: jest.fn(),
    revealPan: jest.fn(),
    topUp: jest.fn(),
    closeCard: jest.fn(),
  };
  const session = { login: jest.fn() };
  const context = { cardholder: signal({ phoneNumber: '0611111111' }), accounts: signal(ACCOUNTS), load: jest.fn(() => of({})) };
  TestBed.configureTestingModule({
    providers: [
      CardDetailStore,
      { provide: CardsService, useValue: api },
      { provide: AuthSession, useValue: session },
      { provide: CardholderContext, useValue: context },
    ],
  });
  const store = TestBed.inject(CardDetailStore);
  store.load('card-1');
  return { store, api, session, context, identity: TestBed.inject(LoginIdentity) };
}

describe('détail de la carte (app porteur)', () => {
  afterEach(() => jest.useRealTimers());

  it('blocks_temporarily_and_shows_the_card_returned_by_the_issuer', () => {
    const { store, api } = setup();
    api.block.mockReturnValue(of({ ...ACTIVE, status: 'BLOCKED', blockReason: 'TEMPORARY' }));

    store.block(BlockCardRequestReasonEnum.TEMPORARY);

    expect(api.block).toHaveBeenCalledWith({ id: 'card-1', blockCardRequest: { reason: 'TEMPORARY' } });
    expect(store.card()?.status).toBe('BLOCKED');
    expect(store.actions().canUnblock).toBe(true);
    expect(store.notice()).toBe('Carte bloquée.');
    expect(store.busy()).toBe(false);
  });

  it('records_an_opposition_for_theft', () => {
    const { store, api } = setup();
    api.block.mockReturnValue(of({ ...ACTIVE, status: 'BLOCKED', blockReason: 'STOLEN' }));

    store.block(BlockCardRequestReasonEnum.STOLEN);

    expect(api.block).toHaveBeenCalledWith({ id: 'card-1', blockCardRequest: { reason: 'STOLEN' } });
    expect(store.actions().canUnblock).toBe(false);
    expect(store.notice()).toContain('Opposition');
  });

  it('shows_the_french_message_when_the_issuer_refuses_to_unblock', () => {
    const { store, api } = setup();
    api.unblock.mockReturnValue(throwError(() => new ApiError(409, 'OPPOSITION_DEFINITIVE')));

    store.unblock();

    expect(store.error()).toContain('opposition définitive');
    expect(store.card()?.status).toBe('ACTIVE');
    expect(store.busy()).toBe(false);
  });

  it('sends_limits_in_cents_and_refuses_an_invalid_input_without_calling_the_issuer', () => {
    const { store, api } = setup();
    api.changeLimits.mockReturnValue(of({ ...ACTIVE, dailyLimit: 300_050, monthlyLimit: 1_000_000 }));

    expect(store.changeLimits('5000', '100')).toBe(false);
    expect(api.changeLimits).not.toHaveBeenCalled();
    expect(store.error()).toContain('journalier');

    expect(store.changeLimits('3000,50', '10 000')).toBe(true);
    expect(api.changeLimits).toHaveBeenCalledWith({ id: 'card-1', cardLimitsRequest: { dailyLimit: 300_050, monthlyLimit: 1_000_000 } });
    expect(store.card()?.dailyLimit).toBe(300_050);
    expect(store.error()).toBeNull();
  });

  it('ignores_a_second_action_while_one_is_in_flight', () => {
    const { store, api } = setup();
    api.block.mockReturnValue(new (jest.requireActual('rxjs').Subject)());

    store.block(BlockCardRequestReasonEnum.TEMPORARY);
    store.block(BlockCardRequestReasonEnum.TEMPORARY);
    store.unblock();

    expect(api.block).toHaveBeenCalledTimes(1);
    expect(api.unblock).not.toHaveBeenCalled();
  });

  it('reauthenticates_then_shows_the_full_pan_for_30_seconds_only', () => {
    jest.useFakeTimers();
    const { store, api, session, identity } = setup();
    identity.remember('0622222222');
    session.login.mockReturnValue(of({ userId: 'u1', roles: ['CLIENT'], passwordChangeRequired: false }));
    api.revealPan.mockReturnValue(of({ cardId: 'card-1', pan: '4532101234567890', expiryMonth: 3, expiryYear: 2029 }));

    store.revealPan('Secret-2026');

    expect(session.login).toHaveBeenCalledWith('0622222222', 'Secret-2026');
    expect(api.revealPan).toHaveBeenCalledWith({ id: 'card-1' });
    expect(store.revealed()?.pan).toBe('4532101234567890');

    jest.advanceTimersByTime(REVEAL_DISPLAY_MS);
    expect(store.revealed()).toBeNull();
  });

  it('falls_back_on_the_cardholder_phone_and_does_not_reveal_after_a_wrong_password', () => {
    const { store, api, session } = setup();
    session.login.mockReturnValue(throwError(() => new ApiError(401, 'INVALID_CREDENTIALS')));

    store.revealPan('mauvais');

    expect(session.login).toHaveBeenCalledWith('0611111111', 'mauvais');
    expect(api.revealPan).not.toHaveBeenCalled();
    expect(store.revealed()).toBeNull();
    expect(store.error()).toBe('Numéro de téléphone ou mot de passe incorrect.');
  });

  it('tops_up_a_prepaid_card_from_a_current_account_with_a_stable_topup_id', () => {
    const { store, api, context } = setup(PREPAID);
    expect(store.account()?.id).toBe('pp-1');
    expect(store.currentAccounts().map((account) => account.id)).toEqual(['cur-1']);
    api.topUp.mockReturnValueOnce(throwError(() => new ApiError(0, 'NETWORK_ERROR')));

    expect(store.topUp('150,50', 'cur-1')).toBe(true);
    const first = api.topUp.mock.calls[0][0];
    expect(first).toEqual({ id: 'card-1', topupRequest: { topupId: expect.any(String), amount: 15_050, sourceAccountId: 'cur-1' } });
    expect(store.error()).toContain('ne sera pas faite deux fois');

    // Nouvel essai après une réponse perdue : même topupId (l'émetteur ne recharge qu'une fois)
    api.topUp.mockReturnValueOnce(of({ topupId: first.topupRequest.topupId, amount: 15_050 }));
    store.topUp('150,50', 'cur-1');
    expect(api.topUp.mock.calls[1][0].topupRequest.topupId).toBe(first.topupRequest.topupId);
    expect(store.notice()).toMatch(/^Recharge de 150,50.MAD effectuée\.$/);
    expect(context.load).toHaveBeenCalledWith(true);

    // Recharge suivante : nouvelle clé
    api.topUp.mockReturnValueOnce(of({}));
    store.topUp('10', 'cur-1');
    expect(api.topUp.mock.calls[2][0].topupRequest.topupId).not.toBe(first.topupRequest.topupId);
  });

  it('refuses_a_top_up_above_the_kyc_ceiling_without_calling_the_issuer', () => {
    const { store, api } = setup(PREPAID);

    expect(store.topUp('1900,01', 'cur-1')).toBe(false);

    expect(api.topUp).not.toHaveBeenCalled();
    expect(store.error()).toContain('KYC');
  });

  it('closes_a_prepaid_card_and_reports_the_refunded_balance', () => {
    const { store, api } = setup(PREPAID);
    api.closeCard.mockReturnValue(of({ card: { ...PREPAID, status: 'CLOSED' }, refundedAmount: 10_000, refundAccountId: 'cur-1' }));

    store.close('cur-1');

    expect(api.closeCard).toHaveBeenCalledWith({ id: 'card-1', closeCardRequest: { refundAccountId: 'cur-1' } });
    expect(store.card()?.status).toBe('CLOSED');
    expect(store.actions().canClose).toBe(false);
    expect(store.notice()).toMatch(/^Carte clôturée : 100,00.MAD remboursés sur votre compte courant\.$/);
  });

  it('revokes_a_virtual_card_and_explains_a_refusal', () => {
    const { store, api } = setup(VIRTUAL);
    api.closeCard.mockReturnValueOnce(throwError(() => new ApiError(409, 'PROVISIONS_EN_COURS')));

    store.close();
    expect(api.closeCard).toHaveBeenCalledWith({ id: 'card-1', closeCardRequest: undefined });
    expect(store.error()).toBeTruthy();
    expect(store.card()?.status).toBe('ACTIVE');

    api.closeCard.mockReturnValueOnce(of({ card: { ...VIRTUAL, status: 'CLOSED' }, refundedAmount: 0 }));
    store.close();
    expect(store.notice()).toBe('Carte virtuelle révoquée : elle ne peut plus payer.');
  });
});
