import { ClearingLineType, Discrepancy, DiscrepancyType, Reconciliation, ReconciliationStatus } from '@cartati/shared/api/issuer';
import { groupDiscrepancies, reconciliationSummary, totalsDiffer } from './reconciliation-view';

const reconciliation = (overrides: Partial<Reconciliation>): Reconciliation => ({
  reconciliationId: 'r1',
  fileId: 'f1',
  issuerId: 'BANK_C',
  businessDate: '2026-12-14',
  sequence: 1,
  periodStart: '2026-12-13T23:00:00Z',
  periodEnd: '2026-12-14T12:00:00Z',
  status: ReconciliationStatus.COMPLETED,
  fileLineCount: 3,
  fileCaptureTotal: 9000,
  fileRefundTotal: 1000,
  issuerLineCount: 3,
  issuerCaptureTotal: 9000,
  issuerRefundTotal: 1000,
  matchedCount: 3,
  discrepancyCount: 0,
  reconciledAt: '2026-12-14T12:00:05Z',
  ...overrides,
});

const gap = (type: DiscrepancyType, transactionId: string): Discrepancy => ({ type, lineType: ClearingLineType.CAPTURE, transactionId });

describe('réconciliation', () => {
  it('summarizes_matches_and_discrepancies', () => {
    expect(reconciliationSummary(reconciliation({}))).toBe('3 opération(s) rapprochée(s), aucun écart');
    expect(reconciliationSummary(reconciliation({ discrepancyCount: 1 }))).toBe('3 opération(s) rapprochée(s), 1 écart');
    expect(reconciliationSummary(reconciliation({ discrepancyCount: 4 }))).toBe('3 opération(s) rapprochée(s), 4 écarts');
    expect(reconciliationSummary(reconciliation({ status: ReconciliationStatus.INVALID_FILE, invalidReason: 'empreinte' }))).toBe('Fichier rejeté : empreinte');
  });

  it('flags_different_totals', () => {
    expect(totalsDiffer(reconciliation({}))).toBe(false);
    expect(totalsDiffer(reconciliation({ issuerCaptureTotal: 8900 }))).toBe(true);
    expect(totalsDiffer(reconciliation({ issuerLineCount: 2 }))).toBe(true);
  });

  it('groups_discrepancies_by_type_in_a_stable_order', () => {
    const groups = groupDiscrepancies([
      gap(DiscrepancyType.MONTANT_DIFFERENT, 'a'),
      gap(DiscrepancyType.MANQUANT_CHEZ_EMETTEUR, 'b'),
      gap(DiscrepancyType.MONTANT_DIFFERENT, 'c'),
    ]);
    expect(groups.map((g) => [g.type, g.items.map((d) => d.transactionId)])).toEqual([
      ['MANQUANT_CHEZ_EMETTEUR', ['b']],
      ['MONTANT_DIFFERENT', ['a', 'c']],
    ]);
    expect(groupDiscrepancies(undefined)).toEqual([]);
  });
});
