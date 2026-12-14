import { Observable, catchError, concat, of, switchMap, throwError, timer } from 'rxjs';
import { Payment, TransactionStatus } from '@cartati/shared/api/acquirer';
import { isApiError, toApiError } from '@cartati/shared';

/**
 * Rythme de l'écran « paiement en attente » : une interrogation toutes les 2 s, puis de plus en plus espacées
 * (backoff), environ 2 min en tout. Au-delà, l'écran propose de vérifier plus tard ; il n'affiche jamais
 * « accepté » sans que le serveur l'ait dit.
 */
export const POLL_DELAYS_MS: readonly number[] = [2000, 2000, 2000, 2000, 3000, 3000, 5000, 5000, 8000, 10_000, 10_000, 10_000, 10_000, 10_000, 10_000, 10_000, 10_000];

/** Un paiement est réglé quand il n'est plus EN_ATTENTE, ou qu'il attend une action du client (OTP). */
export function isSettled(payment: Payment): boolean {
  return payment.status !== TransactionStatus.EN_ATTENTE || payment.pendingReason === 'OTP_REQUIRED';
}

export function isApproved(payment: Payment): boolean {
  return payment.status === TransactionStatus.AUTORISEE || payment.status === TransactionStatus.CAPTUREE;
}

/**
 * Interroge `fetch` selon `delays` et émet chaque réponse, jusqu'à ce que `done(valeur, n° d'essai)` soit vrai
 * (dernière valeur émise, puis fin) ou que les délais soient épuisés (fin sans valeur réglée).
 * Les erreurs passagères (réseau, délai dépassé, 5xx) sont ignorées : on réessaie au tour suivant. Les autres
 * (401, 404, 410...) arrêtent l'interrogation.
 */
export function pollUntil<T>(
  fetch: () => Observable<T>,
  done: (value: T, attempt: number) => boolean,
  delays: readonly number[] = POLL_DELAYS_MS,
): Observable<T> {
  const attempt = (index: number): Observable<T> => {
    if (index >= delays.length) {
      return of();
    }
    return timer(delays[index]).pipe(
      switchMap(() =>
        fetch().pipe(
          switchMap((value) => (done(value, index) ? of(value) : concat(of(value), attempt(index + 1)))),
          catchError((error: unknown) => (isTransient(error) ? attempt(index + 1) : throwError(() => error))),
        ),
      ),
    );
  };
  return attempt(0);
}

function isTransient(error: unknown): boolean {
  const apiError = isApiError(error) ? error : toApiError(error);
  return apiError.outcomeUnknown || apiError.status >= 500 || apiError.status === 429;
}
