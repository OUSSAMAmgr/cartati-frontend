import { Payment } from '@cartati/shared/api/acquirer';
import { canCancel, canCapture, canRefund, refundAmountProblem, refundableCents } from './payment-actions';

function payment(status: Payment['status'], extra: Partial<Payment> = {}): Payment {
  return { transactionId: 'tx', merchantId: 'M', amount: 10_000, currency: 'MAD', channel: 'POS', status, createdAt: '', updatedAt: '', ...extra } as Payment;
}

describe('actions sur un paiement', () => {
  it('offers_cancel_and_capture_only_for_an_authorized_payment', () => {
    expect(canCancel(payment('AUTORISEE'))).toBe(true);
    expect(canCapture(payment('AUTORISEE'))).toBe(true);
    for (const status of ['EN_ATTENTE', 'REFUSEE', 'ANNULEE', 'CAPTUREE', 'REMBOURSEE'] as const) {
      expect(canCancel(payment(status))).toBe(false);
      expect(canCapture(payment(status))).toBe(false);
    }
  });

  it('computes_the_refundable_amount_from_captured_minus_refunded', () => {
    expect(refundableCents(payment('CAPTUREE', { capturedAmount: 8000 }))).toBe(8000);
    expect(refundableCents(payment('CAPTUREE', { capturedAmount: 8000, refundedAmount: 3000 }))).toBe(5000);
    expect(refundableCents(payment('REMBOURSEE', { capturedAmount: 8000, refundedAmount: 8000 }))).toBe(0);
    expect(refundableCents(payment('AUTORISEE'))).toBe(0);
    expect(canRefund(payment('CAPTUREE', { capturedAmount: 8000, refundedAmount: 3000 }))).toBe(true);
    expect(canRefund(payment('REMBOURSEE', { capturedAmount: 8000, refundedAmount: 8000 }))).toBe(false);
  });

  it('rejects_a_refund_above_the_remaining_amount_or_not_positive', () => {
    expect(refundAmountProblem(5000, 5000)).toBeNull();
    expect(refundAmountProblem(5001, 5000)).toMatch(/dépasse/);
    expect(refundAmountProblem(0, 5000)).toMatch(/positif/);
    expect(refundAmountProblem(null, 5000)).toMatch(/positif/);
  });
});
