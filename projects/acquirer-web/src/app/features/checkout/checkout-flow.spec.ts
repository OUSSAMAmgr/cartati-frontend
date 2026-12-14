import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ApiError, IDEMPOTENCY_KEY } from '@cartati/shared';
import { CardData, CheckoutService, CheckoutSession, Payment } from '@cartati/shared/api/acquirer';
import { HttpContext } from '@angular/common/http';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ShopConfigService } from '../../core/shop-config';
import { CartStore } from '../shop/cart.store';
import { CHECKOUT_STORAGE_KEY, CheckoutSessionStore } from './checkout-session.store';
import { CheckoutFlow, EMPTY_POLLS_BEFORE_RETRY, cartSignature } from './checkout-flow';

const TX = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f';
const SESSION_ID = '11111111-2222-4333-8444-555555555555';
const CARD: CardData = { pan: '4532015112830366', expiryMonth: 12, expiryYear: 2030, cvv: '123' };

function session(overrides: Partial<CheckoutSession> = {}): CheckoutSession {
  return {
    sessionId: SESSION_ID,
    transactionId: TX,
    merchantId: 'm-1',
    merchantName: 'Boutique',
    amount: 9000,
    currency: 'MAD',
    orderReference: 'CMD-1',
    checkoutToken: 'secret-token',
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    createdAt: new Date().toISOString(),
    ...overrides,
  } as CheckoutSession;
}

function payment(status: Payment['status'], extra: Partial<Payment> = {}): Payment {
  return { transactionId: TX, merchantId: 'm-1', amount: 9000, currency: 'MAD', channel: 'ECOMMERCE', status, createdAt: '', updatedAt: '', ...extra } as Payment;
}

describe('CheckoutFlow', () => {
  let api: {
    createCheckoutSession: jest.Mock;
    getCheckoutSession: jest.Mock;
    payCheckoutSession: jest.Mock;
    submitCheckoutOtp: jest.Mock;
  };
  let flow: CheckoutFlow;
  let cart: CartStore;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    api = {
      createCheckoutSession: jest.fn(() => of(session())),
      getCheckoutSession: jest.fn(() => of(session({ checkoutToken: undefined }))),
      payCheckoutSession: jest.fn(),
      submitCheckoutOtp: jest.fn(),
    };
    TestBed.configureTestingModule({ providers: [CheckoutFlow, { provide: CheckoutService, useValue: api }] });
    TestBed.inject(ShopConfigService).set({ merchantKey: 'pk_test_123456' });
    cart = TestBed.inject(CartStore);
    cart.add('the-menthe', 2);
    flow = TestBed.inject(CheckoutFlow);
  });

  it('opens_a_session_for_the_cart_amount_on_page_load', () => {
    flow.start();
    expect(api.createCheckoutSession).toHaveBeenCalledTimes(1);
    const request = api.createCheckoutSession.mock.calls[0][0].checkoutSessionRequest;
    expect(request.amount).toBe(9000);
    expect(request.orderReference).toMatch(/^CMD-[0-9A-F]{8}$/);
    expect(flow.view().kind).toBe('form');
    expect(flow.session()?.transactionId).toBe(TX);
  });

  it('refuses_to_open_without_merchant_key_or_with_an_empty_cart', () => {
    TestBed.inject(ShopConfigService).set({ merchantKey: '' });
    flow.start();
    expect(flow.view()).toMatchObject({ kind: 'blocked', reason: 'no-merchant-key' });
    TestBed.inject(ShopConfigService).set({ merchantKey: 'pk_test_123456' });
    cart.clear();
    flow.start();
    expect(flow.view()).toMatchObject({ kind: 'blocked', reason: 'empty-cart' });
    expect(api.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('resumes_the_same_session_after_a_reload_instead_of_opening_a_second_one', () => {
    flow.start();
    expect(sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).toContain(TX);
    expect(sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).not.toContain(CARD.pan);

    api.getCheckoutSession.mockReturnValue(of(session({ checkoutToken: undefined, payment: payment('AUTORISEE', { authorizationCode: 'A1' }) })));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [CheckoutFlow, { provide: CheckoutService, useValue: api }] });
    TestBed.inject(ShopConfigService).set({ merchantKey: 'pk_test_123456' });
    const reloaded = TestBed.inject(CheckoutFlow);
    reloaded.start();
    expect(api.createCheckoutSession).toHaveBeenCalledTimes(1);
    expect(reloaded.view()).toMatchObject({ kind: 'result', payment: { status: 'AUTORISEE' } });
  });

  it('opens_a_new_session_when_the_cart_changed', () => {
    flow.start();
    cart.add('tajine');
    flow.start();
    expect(api.createCheckoutSession).toHaveBeenCalledTimes(2);
    expect(api.getCheckoutSession).not.toHaveBeenCalled();
  });

  it('double_click_sends_a_single_payment_with_the_transaction_id_as_idempotency_key', () => {
    const response = new Subject<Payment>();
    api.payCheckoutSession.mockReturnValue(response);
    flow.start();
    flow.submit(CARD);
    flow.submit(CARD);
    expect(api.payCheckoutSession).toHaveBeenCalledTimes(1);
    const [params, , , options] = api.payCheckoutSession.mock.calls[0];
    expect(params).toEqual({ sessionId: SESSION_ID, checkoutPayRequest: { card: CARD } });
    expect((options.context as HttpContext).get(IDEMPOTENCY_KEY)).toBe(TX);
    expect(flow.view().kind).toBe('submitting');
    response.next(payment('AUTORISEE'));
    expect(flow.view().kind).toBe('result');
  });

  it('accepted_payment_clears_cart_and_session', () => {
    api.payCheckoutSession.mockReturnValue(of(payment('AUTORISEE')));
    flow.start();
    flow.submit(CARD);
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { status: 'AUTORISEE' } });
    expect(cart.isEmpty()).toBe(true);
    expect(sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();
  });

  it('refused_payment_keeps_the_cart', () => {
    api.payCheckoutSession.mockReturnValue(of(payment('REFUSEE', { refusalCode: 'CARTE_BLOQUEE' })));
    flow.start();
    flow.submit(CARD);
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { refusalCode: 'CARTE_BLOQUEE' } });
    expect(cart.isEmpty()).toBe(false);
    expect(flow.session()).toBeNull();
  });

  it('asks_for_the_otp_then_shows_the_decision', () => {
    api.payCheckoutSession.mockReturnValue(of(payment('EN_ATTENTE', { pendingReason: 'OTP_REQUIRED', otpAttemptsLeft: 3 })));
    api.submitCheckoutOtp.mockReturnValue(of(payment('AUTORISEE')));
    flow.start();
    flow.submit(CARD);
    expect(flow.view()).toMatchObject({ kind: 'otp', dismissed: false });

    let decided: Payment | undefined;
    flow.submitOtp('123456').subscribe((p) => (decided = p));
    expect(api.submitCheckoutOtp.mock.calls[0][0]).toEqual({ sessionId: SESSION_ID, otpSubmission: { otp: '123456' } });
    flow.otpClosed({ kind: 'payment', payment: decided as Payment });
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { status: 'AUTORISEE' } });
  });

  it('dismissed_otp_can_be_reopened', () => {
    api.payCheckoutSession.mockReturnValue(of(payment('EN_ATTENTE', { pendingReason: 'OTP_REQUIRED' })));
    flow.start();
    flow.submit(CARD);
    flow.otpClosed({ kind: 'dismissed' });
    expect(flow.view()).toMatchObject({ kind: 'otp', dismissed: true });
    flow.reopenOtp();
    expect(flow.view()).toMatchObject({ kind: 'otp', dismissed: false });
  });

  it('timeout_never_shows_accepted_and_polls_until_the_final_status', fakeAsync(() => {
    api.payCheckoutSession.mockReturnValue(throwError(() => new ApiError(0, 'DELAI_DEPASSE')));
    const reads: Observable<CheckoutSession>[] = [
      of(session({ payment: payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' }) })),
      of(session({ payment: payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' }) })),
      of(session({ payment: payment('ANNULEE') })),
    ];
    let index = 0;
    api.getCheckoutSession.mockImplementation(() => reads[index++]);
    flow.start();
    flow.submit(CARD);
    expect(flow.view()).toMatchObject({ kind: 'pending', payment: null });
    tick(2000);
    expect(flow.view()).toMatchObject({ kind: 'pending', payment: { pendingReason: 'ISSUER_TIMEOUT' } });
    tick(2000);
    expect(flow.view().kind).toBe('pending');
    tick(2000);
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { status: 'ANNULEE' } });
    expect(cart.isEmpty()).toBe(false);
  }));

  it('accepted_202_with_issuer_timeout_goes_to_pending', fakeAsync(() => {
    api.payCheckoutSession.mockReturnValue(of(payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' })));
    api.getCheckoutSession.mockReturnValue(of(session({ payment: payment('AUTORISEE') })));
    flow.start();
    flow.submit(CARD);
    expect(flow.view().kind).toBe('pending');
    tick(2000);
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { status: 'AUTORISEE' } });
  }));

  it('lost_request_returns_to_the_form_with_the_same_session', fakeAsync(() => {
    api.payCheckoutSession.mockReturnValue(throwError(() => new ApiError(0, 'RESEAU_INDISPONIBLE')));
    api.getCheckoutSession.mockReturnValue(of(session({ checkoutToken: undefined })));
    flow.start();
    flow.submit(CARD);
    tick(2000 * EMPTY_POLLS_BEFORE_RETRY);
    expect(flow.view().kind).toBe('form');
    expect(flow.error()).toContain("pas été débité");
    expect(flow.session()?.transactionId).toBe(TX);
  }));

  it('polling_gives_up_after_the_schedule_and_can_check_again', fakeAsync(() => {
    api.payCheckoutSession.mockReturnValue(of(payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' })));
    api.getCheckoutSession.mockReturnValue(of(session({ payment: payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' }) })));
    flow.start();
    flow.submit(CARD);
    tick(10 * 60_000);
    expect(flow.view()).toMatchObject({ kind: 'pending', exhausted: true });
    flow.checkAgain();
    expect(flow.view()).toMatchObject({ kind: 'pending', exhausted: false });
    api.getCheckoutSession.mockReturnValue(of(session({ payment: payment('AUTORISEE') })));
    tick(2000);
    expect(flow.view().kind).toBe('result');
  }));

  it('business_error_returns_to_the_form_with_a_french_message', () => {
    api.payCheckoutSession.mockReturnValue(throwError(() => new ApiError(409, 'IDEMPOTENCY_CONFLICT')));
    flow.start();
    flow.submit(CARD);
    expect(flow.view().kind).toBe('form');
    expect(flow.error()).toBe('Cette opération a déjà été envoyée avec des données différentes.');
  });

  it('expired_session_offers_a_new_one', () => {
    api.payCheckoutSession.mockReturnValue(throwError(() => new ApiError(410, 'SESSION_EXPIREE')));
    flow.start();
    flow.submit(CARD);
    expect(flow.view()).toMatchObject({ kind: 'expired' });
    expect(flow.session()).toBeNull();
    flow.restart();
    expect(api.createCheckoutSession).toHaveBeenCalledTimes(2);
    expect(flow.view().kind).toBe('form');
  });

  it('cart_signature_depends_on_content_not_order', () => {
    const store = TestBed.inject(CheckoutSessionStore);
    expect(store).toBeTruthy();
    const before = cartSignature(cart);
    cart.add('tajine');
    cart.remove('tajine');
    expect(cartSignature(cart)).toBe(before);
  });
});
