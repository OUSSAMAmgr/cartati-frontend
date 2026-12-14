import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiError, AuthSession, toApiError } from '@cartati/shared';
import { AccountResponse, AccountResponseStatusEnum, CardholderResponse, CardholdersService } from '@cartati/shared/api/issuer';
import { Observable, catchError, finalize, of, shareReplay, tap, throwError } from 'rxjs';

/**
 * Porteur de l'utilisateur CLIENT connecté et ses comptes (GET /api/issuer/cardholders/me).
 * Lu une fois par utilisateur, relu sur demande (tirer pour rafraîchir : soldes et provisions changent).
 * L'émetteur ne renvoie que les comptes du porteur du JWT : le front ne peut pas en demander d'autres.
 */
@Injectable({ providedIn: 'root' })
export class CardholderContext {
  private readonly api = inject(CardholdersService);
  private readonly session = inject(AuthSession);

  private readonly current = signal<{ readonly userId: string; readonly cardholder: CardholderResponse } | null>(null);
  private loading: Observable<CardholderResponse> | null = null;

  /** Porteur chargé pour l'utilisateur courant (null avant lecture, ou après changement d'utilisateur) */
  readonly cardholder = computed(() => {
    const current = this.current();
    return current && current.userId === this.session.user()?.userId ? current.cardholder : null;
  });

  /** Comptes ouverts, compte courant d'abord */
  readonly accounts = computed<readonly AccountResponse[]>(() =>
    [...(this.cardholder()?.accounts ?? [])]
      .filter((account) => account.status !== AccountResponseStatusEnum.CLOSED)
      .sort((a, b) => (a.type === b.type ? (a.createdAt ?? '').localeCompare(b.createdAt ?? '') : a.type === 'CURRENT' ? -1 : 1)),
  );

  /** 404 PORTEUR_INCONNU si la banque n'a pas encore ouvert la relation (enrôlement par un agent). */
  load(force = false): Observable<CardholderResponse> {
    const known = this.cardholder();
    if (known && !force) {
      return of(known);
    }
    const userId = this.session.user()?.userId;
    if (!userId) {
      return throwError(() => new ApiError(401, 'UNAUTHENTICATED'));
    }
    if (!this.loading) {
      this.loading = this.api.me().pipe(
        tap((cardholder) => this.current.set({ userId, cardholder })),
        catchError((error: unknown) => throwError(() => toApiError(error))),
        finalize(() => (this.loading = null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.loading;
  }
}
