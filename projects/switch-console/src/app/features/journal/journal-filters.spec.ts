import { TransactionStatus, TransactionView } from '@cartati/shared/api/switch';
import { EMPTY_FILTERS, filterErrors, filtersFromQuery, filtersToQuery, latencyLabel, outcomeLabel, reversalLabel, statusLabel, toListParams } from './journal-filters';

const TX = '3f2b8c1e-7a4d-4e2b-9c1a-5d6e7f8a9b0c';

const view = (overrides: Partial<TransactionView>): TransactionView => ({
  transactionId: TX,
  status: TransactionStatus.AUTORISEE,
  channel: 'POS',
  amount: 1250,
  createdAt: '2026-12-14T10:00:00Z',
  updatedAt: '2026-12-14T10:00:01Z',
  ...overrides,
});

describe('filtres du journal du switch', () => {
  it('builds_contract_params_with_an_exclusive_end_day', () => {
    const params = toListParams({ ...EMPTY_FILTERS, status: TransactionStatus.REFUSEE, issuerId: 'BANK_C', from: '2026-12-01', to: '2026-12-14', page: 2, size: 50 });
    expect(params).toEqual({ page: 2, size: 50, status: 'REFUSEE', issuerId: 'BANK_C', from: '2026-12-01T00:00:00Z', to: '2026-12-15T00:00:00Z' });
  });

  it('searches_by_transaction_id_in_lower_case', () => {
    expect(toListParams({ ...EMPTY_FILTERS, transactionId: ` ${TX.toUpperCase()} ` }).transactionId).toBe(TX);
  });

  it('omits_empty_or_invalid_filters', () => {
    expect(toListParams({ ...EMPTY_FILTERS, transactionId: 'abc', issuerId: 'BANK C', merchantId: '<x>', from: '2026-13-45' })).toEqual({ page: 0, size: 20 });
  });

  it('reports_input_errors_in_french', () => {
    expect(filterErrors({ ...EMPTY_FILTERS, transactionId: 'pas-un-uuid' })).toEqual(['Identifiant de transaction invalide (UUID attendu).']);
    expect(filterErrors({ ...EMPTY_FILTERS, from: '2026-12-10', to: '2026-12-01' })).toEqual(['La date de début est après la date de fin.']);
    expect(filterErrors({ ...EMPTY_FILTERS, issuerId: 'BANK C' })).toEqual(['Émetteur invalide.']);
    expect(filterErrors(EMPTY_FILTERS)).toEqual([]);
  });

  it('round_trips_through_the_url_and_ignores_unexpected_values', () => {
    const filters = { ...EMPTY_FILTERS, transactionId: TX, status: TransactionStatus.EN_ATTENTE, issuerId: 'BANK_C', from: '2026-12-14', page: 1, size: 50 };
    const query = filtersToQuery(filters);
    expect(query).toEqual({ tx: TX, status: 'EN_ATTENTE', issuer: 'BANK_C', merchant: null, from: '2026-12-14', to: null, page: 1, size: 50 });
    // Le routeur fournit des chaînes (paramètres null retirés de l'URL)
    const fromUrl = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== null).map(([k, v]) => [k, String(v)]));
    expect(filtersFromQuery(fromUrl)).toEqual(filters);
    expect(filtersFromQuery({ tx: 'x', status: 'PERDU', size: '7', page: '-1', issuer: 'a b' })).toEqual(EMPTY_FILTERS);
  });

  it('labels_the_issuer_decision_reversal_and_latency', () => {
    expect(statusLabel('REFUSEE')).toBe('Refusée');
    expect(outcomeLabel(view({ status: TransactionStatus.REFUSEE, refusalCode: 'BANQUE_INDISPONIBLE' }))).toMatch(/^BANQUE_INDISPONIBLE · /);
    expect(outcomeLabel(view({ status: TransactionStatus.EN_ATTENTE, pendingReason: 'ISSUER_TIMEOUT' }))).toMatch(/^ISSUER_TIMEOUT · /);
    expect(outcomeLabel(view({ authorizationCode: 'A1B2C3' }))).toBe('Code A1B2C3');
    expect(reversalLabel(view({ reversalStatus: 'PENDING' }))).toBe('Reversal en cours');
    expect(reversalLabel(view({ reversalStatus: 'ACKNOWLEDGED' }))).toBe('Reversal acquitté');
    expect(reversalLabel(view({ reversalStatus: 'NONE' }))).toBe('');
    expect(latencyLabel(view({ issuerLatencyMs: 42 }))).toBe('42 ms');
    expect(latencyLabel(view({}))).toBe('—');
  });
});
