import { HttpContext } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ApiError, IDEMPOTENCY_KEY, UUID_PATTERN } from '@cartati/shared';
import { Payment, PaymentsService, Refund, RefundsService } from '@cartati/shared/api/acquirer';
import { Subject, of, throwError } from 'rxjs';
import { PaymentDetailStore } from './payment-detail.store';

const TX = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f';

function payment(status: Payment['status'], extra: Partial<Payment> = {}): Payment {
  return { transactionId: TX, merchantId: 'M', amount: 10_000, currency: 'MAD', channel: 'POS', status, createdAt: '', updatedAt: '', ...extra } as Payment;
}

describe('PaymentDetailStore', () => {
  let payments: { getPayment: jest.Mock; cancelPayment: jest.Mock; capturePayment: jest.Mock };
  let refunds: { listRefunds: jest.Mock; refundPayment: jest.Mock };
  let store: PaymentDetailStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    payments = {
      getPayment: jest.fn(() => of(payment('CAPTUREE', { capturedAmount: 10_000 }))),
      cancelPayment: jest.fn(),
      capturePayment: jest.fn(),
    };
    refunds = { listRefunds: jest.fn(() => of([] as Refund[])), refundPayment: jest.fn() };
    TestBed.configureTestingModule({
      providers: [PaymentDetailStore, { provide: PaymentsService, useValue: payments }, { provide: RefundsService, useValue: refunds }],
    });
    store = TestBed.inject(PaymentDetailStore);
  });

  it('loads_the_payment_and_its_refunds', () => {
    store.load(TX);
    expect(payments.getPayment).toHaveBeenCalledWith({ transactionId: TX });
    expect(refunds.listRefunds).toHaveBeenCalledWith({ transactionId: TX });
    expect(store.payment()?.status).toBe('CAPTUREE');
    expect(store.refundable()).toBe(10_000);
    expect(store.canCancel()).toBe(false);
  });

  it('cancels_an_authorized_payment_then_reloads_its_history', () => {
    payments.getPayment.mockReturnValueOnce(of(payment('AUTORISEE'))).mockReturnValueOnce(of(payment('ANNULEE')));
    payments.cancelPayment.mockReturnValue(of(payment('ANNULEE')));
    store.load(TX);
    expect(store.canCancel()).toBe(true);
    store.cancel();
    expect(payments.cancelPayment).toHaveBeenCalledWith({ transactionId: TX });
    expect(store.payment()?.status).toBe('ANNULEE');
    expect(store.notice()).toMatch(/annulé/);
  });

  it('ignores_a_second_action_while_one_is_in_flight', () => {
    payments.getPayment.mockReturnValue(of(payment('AUTORISEE')));
    payments.capturePayment.mockReturnValue(new Subject<Payment>());
    store.load(TX);
    store.capture();
    store.capture();
    store.cancel();
    expect(payments.capturePayment).toHaveBeenCalledTimes(1);
    expect(payments.cancelPayment).not.toHaveBeenCalled();
    expect(store.busy()).toBe('capture');
  });

  it('refund_uses_the_refund_id_as_idempotency_key_and_renews_it_after_success', () => {
    refunds.refundPayment.mockReturnValue(of({} as Refund));
    store.load(TX);
    const refundId = store.refundId();
    expect(refundId).toMatch(UUID_PATTERN);
    const done = jest.fn();
    store.refund(2500, '  Retour article ', done);
    const [params, , , options] = refunds.refundPayment.mock.calls[0];
    expect(params).toEqual({ transactionId: TX, idempotencyKey: refundId, refundRequest: { refundId, amount: 2500, reason: 'Retour article' } });
    expect((options.context as HttpContext).get(IDEMPOTENCY_KEY)).toBe(refundId);
    expect(done).toHaveBeenCalled();
    expect(store.refundId()).not.toBe(refundId);
  });

  it('keeps_the_refund_id_after_a_failure_so_a_retry_credits_only_once', () => {
    refunds.refundPayment.mockReturnValue(throwError(() => new ApiError(503, 'BANQUE_INDISPONIBLE')));
    store.load(TX);
    const refundId = store.refundId();
    const done = jest.fn();
    store.refund(2500, '', done);
    expect(store.actionError()).toBe('La banque de la carte ne répond pas. Réessayez plus tard.');
    expect(done).not.toHaveBeenCalled();
    expect(store.refundId()).toBe(refundId);
    store.refund(2500, '', done);
    expect(refunds.refundPayment.mock.calls[1][0].idempotencyKey).toBe(refundId);
  });

  it('unknown_outcome_asks_to_check_the_status_and_reloads', () => {
    refunds.refundPayment.mockReturnValue(throwError(() => new ApiError(0, 'DELAI_DEPASSE')));
    store.load(TX);
    store.refund(2500, '');
    expect(store.actionError()).toMatch(/vérifiez le statut/);
    expect(payments.getPayment).toHaveBeenCalledTimes(2);
  });

  it('idempotency_conflict_renews_the_refund_id', () => {
    refunds.refundPayment.mockReturnValue(throwError(() => new ApiError(409, 'IDEMPOTENCY_CONFLICT')));
    store.load(TX);
    const refundId = store.refundId();
    store.refund(2500, '');
    expect(store.refundId()).not.toBe(refundId);
  });

  it('shows_a_load_error_for_an_unknown_transaction', () => {
    payments.getPayment.mockReturnValue(throwError(() => new ApiError(404, 'TRANSACTION_INCONNUE')));
    store.load(TX);
    expect(store.loadError()).toBe('Transaction introuvable.');
    expect(store.payment()).toBeNull();
  });
});
