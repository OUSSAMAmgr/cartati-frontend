import { TransactionStatus } from '@cartati/shared/api/acquirer';
import { DEFAULT_PAGE_SIZE, EMPTY_FILTERS, PaymentFilters, filterErrors, filtersFromQuery, filtersToQuery, nextDay, toListParams } from './payment-filters';

const filters = (overrides: Partial<PaymentFilters>): PaymentFilters => ({ ...EMPTY_FILTERS, ...overrides });

describe('filtres de la liste des transactions', () => {
  it('sends_only_page_and_size_without_filters', () => {
    expect(toListParams(EMPTY_FILTERS)).toEqual({ page: 0, size: DEFAULT_PAGE_SIZE });
  });

  it('converts_days_to_an_inclusive_utc_range_and_amounts_to_cents', () => {
    const params = toListParams(
      filters({ status: TransactionStatus.CAPTUREE, from: '2026-12-01', to: '2026-12-31', minAmount: '12,50', maxAmount: '1 000', page: 2, size: 50 }),
    );
    expect(params).toEqual({
      status: 'CAPTUREE',
      from: '2026-12-01T00:00:00Z',
      // Fin exclue du contrat : le lendemain du dernier jour, toute la journée du 31 est incluse
      to: '2027-01-01T00:00:00Z',
      minAmount: 1250,
      maxAmount: 100_000,
      page: 2,
      size: 50,
    });
  });

  it('computes_the_next_utc_day_across_months_and_leap_years', () => {
    expect(nextDay('2028-02-28')).toBe('2028-02-29');
    expect(nextDay('2026-02-28')).toBe('2026-03-01');
  });

  it('reports_invalid_or_inconsistent_filters_in_french', () => {
    expect(filterErrors(EMPTY_FILTERS)).toEqual([]);
    expect(filterErrors(filters({ minAmount: '12,345' }))).toEqual(['Montant minimal invalide.']);
    expect(filterErrors(filters({ minAmount: '50', maxAmount: '10' }))).toEqual(['Le montant minimal dépasse le montant maximal.']);
    expect(filterErrors(filters({ from: '2026-12-10', to: '2026-12-01' }))).toEqual(['La date de début est après la date de fin.']);
    expect(filterErrors(filters({ from: '10/12/2026' }))).toEqual(['Date de début invalide.']);
  });

  it('round_trips_through_the_url_with_amounts_in_cents', () => {
    const original = filters({ status: TransactionStatus.REFUSEE, from: '2026-12-01', to: '2026-12-02', minAmount: '12,50', maxAmount: '', page: 1, size: 10 });
    const query = filtersToQuery(original);
    expect(query).toEqual({ status: 'REFUSEE', from: '2026-12-01', to: '2026-12-02', min: 1250, max: null, page: 1, size: 10 });
    const stringQuery = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== null).map(([k, v]) => [k, String(v)]));
    expect(filtersFromQuery(stringQuery)).toEqual(original);
  });

  it('ignores_unexpected_url_values', () => {
    expect(filtersFromQuery({ status: 'PAYEE', from: 'hier', min: '-5', max: '1.5', page: 'x', size: '1000' })).toEqual(EMPTY_FILTERS);
  });
});
