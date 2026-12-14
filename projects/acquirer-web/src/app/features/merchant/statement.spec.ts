import { DailyStatement } from '@cartati/shared/api/acquirer';
import { downloadText, orderedTotals, paymentCount, statementFileName, todayUtc } from './statement';

const STATEMENT = {
  merchantId: 'M-ABCDEFGHIJ',
  date: '2026-12-14',
  currency: 'MAD',
  totals: [
    { status: 'REMBOURSEE', count: 1, amount: 500 },
    { status: 'EN_ATTENTE', count: 0, amount: 0 },
    { status: 'AUTORISEE', count: 2, amount: 3000 },
  ],
  refundedAmount: 500,
  netAmount: 0,
  generatedAt: '2026-12-14T12:00:00Z',
} as DailyStatement;

describe('relevé journalier', () => {
  it('uses_the_utc_day', () => {
    // 23 h 30 au Maroc (UTC+1) le 14 = 22 h 30 UTC le 14 ; 0 h 30 le 15 au Maroc = 23 h 30 UTC le 14
    expect(todayUtc(new Date('2026-12-14T23:30:00Z'))).toBe('2026-12-14');
    expect(todayUtc(new Date('2026-12-15T00:00:00Z'))).toBe('2026-12-15');
  });

  it('orders_totals_by_lifecycle_and_counts_payments', () => {
    expect(orderedTotals(STATEMENT).map((t) => t.status)).toEqual(['EN_ATTENTE', 'AUTORISEE', 'REMBOURSEE']);
    expect(paymentCount(STATEMENT)).toBe(3);
  });

  it('names_the_csv_after_the_merchant_and_day', () => {
    expect(statementFileName('M-ABCDEFGHIJ', '2026-12-14')).toBe('releve-M-ABCDEFGHIJ-2026-12-14.csv');
  });

  it('downloads_the_csv_through_a_temporary_blob_link', () => {
    const createObjectURL = jest.fn(() => 'blob:releve');
    const revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const clicked: HTMLAnchorElement[] = [];
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    jest.useFakeTimers();
    downloadText('transactionId;amount\nabc;1250\n', 'releve.csv');
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toBe('releve.csv');
    expect(clicked[0].href).toBe('blob:releve');
    expect(document.body.contains(clicked[0])).toBe(false);
    jest.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:releve');
    jest.useRealTimers();
  });
});
