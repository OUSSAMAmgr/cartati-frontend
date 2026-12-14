import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiError, AuthSession, toApiError } from '@cartati/shared';
import { Merchant, MerchantsService } from '@cartati/shared/api/acquirer';
import { Observable, catchError, finalize, of, shareReplay, tap, throwError } from 'rxjs';

/**
 * Commerçant de l'utilisateur MERCHANT connecté (GET /merchants/me), lu une fois par session.
 * Le terminal en a besoin pour le merchantId de la demande de paiement : l'acquéreur vérifie de toute façon
 * qu'il correspond au JWT (sinon 403), le front ne peut donc pas payer pour un autre commerçant.
 */
@Injectable({ providedIn: 'root' })
export class MerchantContext {
  private readonly api = inject(MerchantsService);
  private readonly session = inject(AuthSession);

  private readonly current = signal<{ readonly userId: string; readonly merchant: Merchant } | null>(null);
  private loading: Observable<Merchant> | null = null;

  /** Commerçant chargé pour l'utilisateur courant (null tant qu'il n'est pas lu, ou après déconnexion) */
  readonly merchant = computed(() => {
    const current = this.current();
    return current && current.userId === this.session.user()?.userId ? current.merchant : null;
  });

  /** Commerçant de l'utilisateur connecté ; 404 COMMERCANT_INCONNU si l'admin ne l'a pas encore créé. */
  load(): Observable<Merchant> {
    const known = this.merchant();
    if (known) {
      return of(known);
    }
    const userId = this.session.user()?.userId;
    if (!userId) {
      return throwError(() => new ApiError(401, 'UNAUTHENTICATED'));
    }
    if (!this.loading) {
      this.loading = this.api.getMyMerchant().pipe(
        tap((merchant) => this.current.set({ userId, merchant })),
        catchError((error: unknown) => throwError(() => toApiError(error))),
        finalize(() => (this.loading = null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.loading;
  }
}
