import { signal } from '@angular/core';
import { toApiError } from '@cartati/shared';
import { Operation, OperationPage } from '@cartati/shared/api/issuer';
import { Observable, Subscription } from 'rxjs';

export const OPERATIONS_PAGE_SIZE = 20;

export type OperationsLoader = (page: number, size: number) => Observable<OperationPage>;

/**
 * Liste des opérations d'un compte, page par page (défilement infini), de la plus récente à la plus
 * ancienne. Une opération arrivée entre deux pages décale la suite : les doublons (même transactionId)
 * sont ignorés. refresh() repart de la première page (tirer pour rafraîchir).
 */
export class OperationsFeed {
  private readonly state = signal<readonly Operation[]>([]);
  private nextPage = 0;
  private subscription: Subscription | null = null;

  readonly items = this.state.asReadonly();
  readonly loading = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  readonly total = signal<number | null>(null);

  constructor(
    private readonly loader: OperationsLoader,
    private readonly size = OPERATIONS_PAGE_SIZE,
  ) {}

  /** Première page (remplace la liste). La promesse se résout à la fin du chargement (ion-refresher). */
  refresh(): Promise<void> {
    this.subscription?.unsubscribe();
    this.subscription = null;
    this.nextPage = 0;
    this.done.set(false);
    return this.load(true);
  }

  /** Page suivante (ion-infinite-scroll) ; sans effet pendant un chargement ou à la fin de la liste. */
  loadMore(): Promise<void> {
    if (this.loading() || this.done()) {
      return Promise.resolve();
    }
    return this.load(false);
  }

  dispose(): void {
    this.subscription?.unsubscribe();
  }

  private load(replace: boolean): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const page = this.nextPage;
    return new Promise((resolve) => {
      this.subscription = this.loader(page, this.size).subscribe({
        next: (result) => {
          const known = replace ? [] : this.state();
          const seen = new Set(known.map((operation) => operation.transactionId));
          this.state.set([...known, ...result.content.filter((operation) => !seen.has(operation.transactionId))]);
          this.total.set(result.totalElements);
          this.nextPage = page + 1;
          this.done.set(result.content.length === 0 || this.nextPage >= result.totalPages);
          this.loading.set(false);
          resolve();
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(toApiError(error).message);
          resolve();
        },
      });
    });
  }
}
