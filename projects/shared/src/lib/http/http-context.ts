import { HttpContext, HttpContextToken } from '@angular/common/http';

/** Idempotency-Key à poser sur la requête (transactionId d'un paiement, refundId d'un remboursement). */
export const IDEMPOTENCY_KEY = new HttpContextToken<string | null>(() => null);

/** Délai de réponse propre à une requête, en ms (sinon x-timeout-ms du contrat, sinon 15 s). */
export const TIMEOUT_MS = new HttpContextToken<number | null>(() => null);

/** Ne pas ajouter le JWT (appels publics) ; les en-têtes X-Merchant-Key / X-Checkout-Token suffisent aussi. */
export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);

/** Désactive les nouvelles tentatives (ex. interrogation de statut qui gère son propre rythme). */
export const NO_RETRY = new HttpContextToken<boolean>(() => false);

/** context: withIdempotencyKey(transactionId) dans les options d'un client généré. */
export function withIdempotencyKey(key: string, context: HttpContext = new HttpContext()): HttpContext {
  return context.set(IDEMPOTENCY_KEY, key);
}

export function withTimeout(ms: number, context: HttpContext = new HttpContext()): HttpContext {
  return context.set(TIMEOUT_MS, ms);
}

export function withoutRetry(context: HttpContext = new HttpContext()): HttpContext {
  return context.set(NO_RETRY, true);
}
