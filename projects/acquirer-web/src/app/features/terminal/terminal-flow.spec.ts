import { HttpContext } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ApiError, IDEMPOTENCY_KEY, UUID_PATTERN } from '@cartati/shared';
import { CardData, Channel, Merchant, Payment, PaymentsService } from '@cartati/shared/api/acquirer';
import { Subject, of, throwError } from 'rxjs';
import { MerchantContext } from '../../core/merchant-context';
import { EMPTY_POLLS_BEFORE_RETRY } from '../checkout/checkout-flow';
import { TerminalFlow, TerminalTender } from './terminal-flow';

const MERCHANT = { merchantId: 'M-ABCDEFGHIJ', userId: 'u-1', name: 'Épicerie', country: 'MA', createdAt: '' } as Merchant;
const CARD: CardData = { pan: '4532015112830366', expiryMonth: 12, expiryYear: 2030, cvv: '123' };
const POS: TerminalTender = { channel: Channel.POS, card: CARD };
const WALLET: TerminalTender = { channel: Channel.WALLET, wallet: { token: '9900001234567890', cryptogram: 'c'.repeat(32), atc: 2 } };

function payment(status: Payment['status'], extra: Partial<Payment> = {}): Payment {
  return { transactionId: 'tx', merchantId: MERCHANT.merchantId, amount: 1250, currency: 'MAD', channel: 'POS', status, createdAt: '', updatedAt: '', ...extra } as Payment;
}

describe('TerminalFlow', () => {
  let api: { createPayment: jest.Mock; getPayment: jest.Mock };
  let merchants: { merchant: ReturnType<typeof signal<Merchant | null>>; load: jest.Mock };
  let flow: TerminalFlow;

  beforeEach(() => {
    TestBed.resetTestingModule();
    api = { createPayment: jest.fn(), getPayment: jest.fn() };
    const merchant = signal<Merchant | null>(null);
    merchants = {
      merchant,
      load: jest.fn(() => {
        merchant.set(MERCHANT);
        return of(MERCHANT);
      }),
    };
    TestBed.configureTestingModule({
      providers: [TerminalFlow, { provide: PaymentsService, useValue: api }, { provide: MerchantContext, useValue: merchants }],
    });
    flow = TestBed.inject(TerminalFlow);
    flow.start();
  });

  const sentRequest = (call = 0) => api.createPayment.mock.calls[call][0];

  it('generates_the_transaction_id_when_the_sale_opens', () => {
    expect(flow.view().kind).toBe('entry');
    expect(flow.transactionId()).toMatch(UUID_PATTERN);
  });

  it('shows_a_clear_message_when_no_merchant_is_linked_to_the_account', () => {
    merchants.load.mockReturnValue(throwError(() => new ApiError(404, 'COMMERCANT_INCONNU')));
    flow.start();
    expect(flow.view()).toMatchObject({ kind: 'blocked', message: expect.stringMatching(/Aucun commerçant/) });
  });

  it('sends_a_pos_payment_for_the_merchant_with_the_transaction_id_as_idempotency_key', () => {
    api.createPayment.mockReturnValue(of(payment('AUTORISEE', { authorizationCode: 'A1B2C3' })));
    const transactionId = flow.transactionId();
    flow.submit(1250, POS);
    const [params, , , options] = api.createPayment.mock.calls[0];
    expect(params.idempotencyKey).toBe(transactionId);
    expect(params.paymentRequest).toEqual({ transactionId, merchantId: MERCHANT.merchantId, amount: 1250, currency: 'MAD', channel: 'POS', card: CARD });
    expect((options.context as HttpContext).get(IDEMPOTENCY_KEY)).toBe(transactionId);
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { status: 'AUTORISEE' } });
  });

  it('sends_only_the_wallet_data_for_a_qr_payment', () => {
    api.createPayment.mockReturnValue(of(payment('AUTORISEE', { channel: 'WALLET' })));
    flow.submit(2500, WALLET);
    const request = sentRequest().paymentRequest;
    expect(request.channel).toBe('WALLET');
    expect(request.wallet).toEqual(WALLET.channel === Channel.WALLET ? WALLET.wallet : null);
    expect(request.card).toBeUndefined();
  });

  it('double_press_sends_a_single_payment', () => {
    const response = new Subject<Payment>();
    api.createPayment.mockReturnValue(response);
    flow.submit(1250, POS);
    flow.submit(1250, POS);
    expect(api.createPayment).toHaveBeenCalledTimes(1);
    expect(flow.view().kind).toBe('submitting');
  });

  it('refuses_to_send_a_zero_amount', () => {
    flow.submit(0, POS);
    expect(api.createPayment).not.toHaveBeenCalled();
    expect(flow.error()).toMatch(/montant/);
  });

  it('timeout_never_shows_accepted_and_reads_the_status_until_final', fakeAsync(() => {
    api.createPayment.mockReturnValue(throwError(() => new ApiError(0, 'DELAI_DEPASSE')));
    api.getPayment
      .mockReturnValueOnce(of(payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' })))
      .mockReturnValueOnce(of(payment('AUTORISEE')));
    const transactionId = flow.transactionId();
    flow.submit(1250, POS);
    expect(flow.view()).toMatchObject({ kind: 'pending', payment: null });
    tick(2000);
    expect(flow.view()).toMatchObject({ kind: 'pending', payment: { status: 'EN_ATTENTE' } });
    tick(2000);
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { status: 'AUTORISEE' } });
    expect(api.getPayment.mock.calls[0][0]).toEqual({ transactionId });
  }));

  it('a_202_issuer_timeout_goes_to_pending', fakeAsync(() => {
    api.createPayment.mockReturnValue(of(payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' })));
    api.getPayment.mockReturnValue(of(payment('ANNULEE')));
    flow.submit(1250, POS);
    expect(flow.view().kind).toBe('pending');
    tick(2000);
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { status: 'ANNULEE' } });
  }));

  it('lost_request_returns_to_entry_with_the_same_transaction_id', fakeAsync(() => {
    api.createPayment.mockReturnValue(throwError(() => new ApiError(0, 'RESEAU_INDISPONIBLE')));
    api.getPayment.mockReturnValue(throwError(() => new ApiError(404, 'TRANSACTION_INCONNUE')));
    const transactionId = flow.transactionId();
    flow.submit(1250, POS);
    tick(2000 * EMPTY_POLLS_BEFORE_RETRY);
    expect(flow.view().kind).toBe('entry');
    expect(flow.error()).toMatch(/pas été débité/);
    expect(flow.transactionId()).toBe(transactionId);
  }));

  it('polling_gives_up_after_the_schedule_and_can_check_again', fakeAsync(() => {
    api.createPayment.mockReturnValue(of(payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' })));
    api.getPayment.mockReturnValue(of(payment('EN_ATTENTE', { pendingReason: 'ISSUER_TIMEOUT' })));
    flow.submit(1250, POS);
    tick(10 * 60_000);
    expect(flow.view()).toMatchObject({ kind: 'pending', exhausted: true });
    api.getPayment.mockReturnValue(of(payment('REFUSEE', { refusalCode: 'BANQUE_INDISPONIBLE' })));
    flow.checkAgain();
    tick(2000);
    expect(flow.view()).toMatchObject({ kind: 'result', payment: { status: 'REFUSEE' } });
  }));

  it('invalid_card_keeps_the_same_transaction_id_and_explains_in_french', () => {
    api.createPayment.mockReturnValue(throwError(() => new ApiError(422, 'BIN_INCONNU')));
    const transactionId = flow.transactionId();
    flow.submit(1250, POS);
    expect(flow.view().kind).toBe('entry');
    expect(flow.error()).toBe('Carte non reconnue par le réseau.');
    expect(flow.transactionId()).toBe(transactionId);
  });

  it('idempotency_conflict_starts_a_new_transaction_id', () => {
    api.createPayment.mockReturnValue(throwError(() => new ApiError(409, 'IDEMPOTENCY_CONFLICT')));
    const transactionId = flow.transactionId();
    flow.submit(1250, POS);
    expect(flow.transactionId()).not.toBe(transactionId);
    expect(flow.view().kind).toBe('entry');
  });

  it('new_sale_gets_a_new_transaction_id', () => {
    api.createPayment.mockReturnValue(of(payment('REFUSEE', { refusalCode: 'SOLDE_INSUFFISANT' })));
    const first = flow.transactionId();
    flow.submit(1250, POS);
    flow.newSale();
    expect(flow.transactionId()).not.toBe(first);
    expect(flow.view().kind).toBe('entry');
  });
});
