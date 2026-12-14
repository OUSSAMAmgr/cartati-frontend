import { CardResponse, CardsService } from '@cartati/shared/api/issuer';
import { firstValueFrom, of } from 'rxjs';
import { loadOverview, sortCards } from './overview';

describe('accueil du porteur', () => {
  it('lists_active_cards_first_and_closed_ones_last', () => {
    const cards: CardResponse[] = [
      { id: 'closed', status: 'CLOSED', createdAt: '2026-12-03T00:00:00Z' },
      { id: 'blocked', status: 'BLOCKED', createdAt: '2026-12-02T00:00:00Z' },
      { id: 'old', status: 'ACTIVE', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'new', status: 'ACTIVE', createdAt: '2026-12-04T00:00:00Z' },
    ];
    expect(sortCards(cards).map((c) => c.id)).toEqual(['new', 'old', 'blocked', 'closed']);
  });

  it('reads_the_cards_of_each_account', async () => {
    const api = { findByAccount: jest.fn(({ accountId }: { accountId: string }) => of([{ id: `card-of-${accountId}`, status: 'ACTIVE' }])) };

    const overview = await firstValueFrom(loadOverview(api as unknown as CardsService, [{ id: 'acc-1' }, { id: 'acc-2' }, {}]));

    expect(overview.map((entry) => [entry.account.id, entry.cards.map((c) => c.id)])).toEqual([
      ['acc-1', ['card-of-acc-1']],
      ['acc-2', ['card-of-acc-2']],
    ]);
    expect(await firstValueFrom(loadOverview(api as unknown as CardsService, []))).toEqual([]);
  });
});
