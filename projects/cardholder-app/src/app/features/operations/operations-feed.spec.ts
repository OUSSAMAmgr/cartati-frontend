import { ApiError } from '@cartati/shared';
import { Operation, OperationPage } from '@cartati/shared/api/issuer';
import { Observable, of, throwError } from 'rxjs';
import { OperationsFeed } from './operations-feed';

const op = (id: string): Operation =>
  ({ transactionId: id, type: 'PAYMENT', status: 'CAPTUREE', amount: 1000, currency: 'MAD', merchantId: 'm', maskedPan: '4532******0001', channel: 'POS', createdAt: '2026-12-14T10:00:00Z' }) as Operation;

const page = (ids: string[], number: number, totalPages: number, totalElements = 99): OperationPage => ({
  content: ids.map(op),
  page: number,
  size: 2,
  totalElements,
  totalPages,
});

describe('opérations du compte (défilement infini)', () => {
  it('appends_pages_until_the_last_one', async () => {
    const pages = [page(['a', 'b'], 0, 2), page(['c'], 1, 2)];
    const loader = jest.fn((n: number) => of(pages[n]));
    const feed = new OperationsFeed(loader, 2);

    await feed.refresh();
    expect(feed.items().map((o) => o.transactionId)).toEqual(['a', 'b']);
    expect(feed.done()).toBe(false);

    await feed.loadMore();
    expect(feed.items().map((o) => o.transactionId)).toEqual(['a', 'b', 'c']);
    expect(feed.done()).toBe(true);

    await feed.loadMore();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(loader).toHaveBeenLastCalledWith(1, 2);
  });

  it('skips_an_operation_shifted_to_the_next_page_by_a_new_payment', async () => {
    const pages = [page(['b', 'c'], 0, 3), page(['c', 'd'], 1, 3)];
    const feed = new OperationsFeed((n) => of(pages[n]), 2);

    await feed.refresh();
    await feed.loadMore();

    expect(feed.items().map((o) => o.transactionId)).toEqual(['b', 'c', 'd']);
  });

  it('restarts_from_the_first_page_on_refresh', async () => {
    let calls = 0;
    const feed = new OperationsFeed((n) => of(n === 0 && calls++ > 0 ? page(['new', 'a'], 0, 2) : page(n === 0 ? ['a', 'b'] : ['c'], n, 2)), 2);

    await feed.refresh();
    await feed.loadMore();
    await feed.refresh();

    expect(feed.items().map((o) => o.transactionId)).toEqual(['new', 'a']);
    expect(feed.done()).toBe(false);
  });

  it('ends_on_an_empty_account_and_keeps_the_list_on_error', async () => {
    const empty = new OperationsFeed(() => of(page([], 0, 0, 0)));
    await empty.refresh();
    expect(empty.done()).toBe(true);
    expect(empty.total()).toBe(0);

    let fail = false;
    const feed = new OperationsFeed((n): Observable<OperationPage> => (fail ? throwError(() => new ApiError(503, 'SERVICE_INDISPONIBLE')) : of(page(['a'], n, 3))), 1);
    await feed.refresh();
    fail = true;
    await feed.loadMore();
    expect(feed.items().map((o) => o.transactionId)).toEqual(['a']);
    expect(feed.error()).toBe('Service momentanément indisponible.');
    expect(feed.loading()).toBe(false);
  });
});
