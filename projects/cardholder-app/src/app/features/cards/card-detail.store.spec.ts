import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiError, AuthSession } from '@cartati/shared';
import { BlockCardRequestReasonEnum, CardResponse, CardsService } from '@cartati/shared/api/issuer';
import { of, throwError } from 'rxjs';
import { CardholderContext } from '../../core/cardholder-context';
import { LoginIdentity } from '../../core/login-identity';
import { CardDetailStore, REVEAL_DISPLAY_MS } from './card-detail.store';

const ACTIVE: CardResponse = { id: 'card-1', status: 'ACTIVE', maskedPan: '453210******7890', dailyLimit: 500_000, monthlyLimit: 2_000_000 };

function setup() {
  const api = {
    findById: jest.fn(() => of(ACTIVE)),
    block: jest.fn(),
    unblock: jest.fn(),
    changeLimits: jest.fn(),
    revealPan: jest.fn(),
  };
  const session = { login: jest.fn() };
  TestBed.configureTestingModule({
    providers: [
      CardDetailStore,
      { provide: CardsService, useValue: api },
      { provide: AuthSession, useValue: session },
      { provide: CardholderContext, useValue: { cardholder: signal({ phoneNumber: '0611111111' }) } },
    ],
  });
  const store = TestBed.inject(CardDetailStore);
  store.load('card-1');
  return { store, api, session, identity: TestBed.inject(LoginIdentity) };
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
});
