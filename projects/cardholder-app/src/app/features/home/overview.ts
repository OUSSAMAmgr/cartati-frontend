import { AccountResponse, CardResponse, CardResponseStatusEnum, CardsService } from '@cartati/shared/api/issuer';
import { Observable, forkJoin, map, of } from 'rxjs';

export interface AccountOverview {
  readonly account: AccountResponse;
  /** Cartes du compte : actives d'abord, clôturées à la fin */
  readonly cards: readonly CardResponse[];
}

const STATUS_ORDER: Readonly<Record<string, number>> = {
  [CardResponseStatusEnum.ACTIVE]: 0,
  [CardResponseStatusEnum.BLOCKED]: 1,
  [CardResponseStatusEnum.USED]: 2,
  [CardResponseStatusEnum.CLOSED]: 3,
};

export function sortCards(cards: readonly CardResponse[]): CardResponse[] {
  return [...cards].sort(
    (a, b) =>
      (STATUS_ORDER[a.status ?? ''] ?? 9) - (STATUS_ORDER[b.status ?? ''] ?? 9) ||
      (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
  );
}

/** Comptes et leurs cartes (PAN masqués) : une lecture des cartes par compte, en parallèle. */
export function loadOverview(cardsApi: CardsService, accounts: readonly AccountResponse[]): Observable<AccountOverview[]> {
  const withId = accounts.filter((account): account is AccountResponse & { id: string } => !!account.id);
  if (withId.length === 0) {
    return of([]);
  }
  return forkJoin(withId.map((account) => cardsApi.findByAccount({ accountId: account.id }))).pipe(
    map((cardsPerAccount) => withId.map((account, index) => ({ account, cards: sortCards(cardsPerAccount[index]) }))),
  );
}
