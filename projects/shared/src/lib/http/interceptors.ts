import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { TimeoutError, catchError, retry, switchMap, throwError, timeout, timer } from 'rxjs';
import { AuthSession } from '../auth/auth-session';
import { ApiError, Problem } from '../errors/api-error';
import { CLIENT_ERROR_CODES } from '../errors/error-messages';
import { newUuid } from '../ids';
import { DEFAULT_TIMEOUT_MS, findOperation, pathOf } from './contract-operations';
import { IDEMPOTENCY_KEY, NO_RETRY, SKIP_AUTH, TIMEOUT_MS } from './http-context';

export const CORRELATION_HEADER = 'X-Correlation-Id';
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

/** X-Correlation-Id : un id par requête logique (le même pour ses nouvelles tentatives), relayé par la gateway. */
export const correlationInterceptor: HttpInterceptorFn = (req, next) =>
  next(req.headers.has(CORRELATION_HEADER) ? req : req.clone({ setHeaders: { [CORRELATION_HEADER]: newUuid() } }));

/**
 * Idempotency-Key : celle du contexte (withIdempotencyKey), sinon, pour une opération dont le contrat déclare
 * l'en-tête, le refundId ou le transactionId du corps. Le serveur rejoue alors la même réponse sans second débit.
 */
export const idempotencyInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.headers.has(IDEMPOTENCY_HEADER)) {
    return next(req);
  }
  const key = req.context.get(IDEMPOTENCY_KEY) ?? keyFromBody(req);
  return next(key ? req.clone({ setHeaders: { [IDEMPOTENCY_HEADER]: key } }) : req);
};

function keyFromBody(req: HttpRequest<unknown>): string | null {
  if (!findOperation(req.method, req.url)?.idempotencyKey || !req.body || typeof req.body !== 'object') {
    return null;
  }
  const body = req.body as { refundId?: unknown; transactionId?: unknown };
  const key = body.refundId ?? body.transactionId;
  return typeof key === 'string' ? key : null;
}

/** Délai par tentative : contexte (withTimeout), sinon x-timeout-ms du contrat, sinon 15 s (budget Front→A). */
export const timeoutInterceptor: HttpInterceptorFn = (req, next) => {
  const ms = req.context.get(TIMEOUT_MS) ?? findOperation(req.method, req.url)?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return next(req).pipe(timeout({ each: ms }));
};

export const RETRY_MAX_ATTEMPTS = 2;
export const RETRY_BASE_DELAY_MS = 300;
const RETRY_AFTER_MAX_MS = 5_000;

/**
 * Nouvelles tentatives avec backoff exponentiel, seulement si :
 *   - la requête est rejouable sans effet de bord : GET/HEAD, ou porteuse d'une Idempotency-Key ;
 *   - et l'échec est une erreur réseau (status 0) ou un 503 (Retry-After respecté, borné à 5 s).
 * Jamais sur un délai dépassé : le serveur a pu traiter la requête, l'écran interroge le statut.
 */
export const retryInterceptor: HttpInterceptorFn = (req, next) => {
  const replayable = ['GET', 'HEAD'].includes(req.method) || req.headers.has(IDEMPOTENCY_HEADER);
  if (!replayable || req.context.get(NO_RETRY)) {
    return next(req);
  }
  return next(req).pipe(
    retry({
      count: RETRY_MAX_ATTEMPTS,
      delay: (error: unknown, attempt: number) => {
        if (!(error instanceof HttpErrorResponse) || (error.status !== 0 && error.status !== 503)) {
          return throwError(() => error);
        }
        const backoff = RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);
        const retryAfter = retryAfterSeconds(error);
        return timer(retryAfter === null ? backoff : Math.min(retryAfter * 1000, RETRY_AFTER_MAX_MS));
      },
    }),
  );
};

function retryAfterSeconds(error: HttpErrorResponse): number | null {
  const value = Number.parseInt(error.headers?.get('Retry-After') ?? '', 10);
  return Number.isInteger(value) && value >= 0 ? value : null;
}

const PUBLIC_PATHS = [/^\/api\/auth\/(login|refresh|logout|token)$/, /^\/\.well-known\//];

function needsAuth(req: HttpRequest<unknown>): boolean {
  const path = pathOf(req.url);
  return (
    path.startsWith('/api/') &&
    !req.context.get(SKIP_AUTH) &&
    !req.headers.has('Authorization') &&
    // Boutique : la clé publiable ou le jeton de session authentifient seuls la requête
    !req.headers.has('X-Merchant-Key') &&
    !req.headers.has('X-Checkout-Token') &&
    !PUBLIC_PATHS.some((pattern) => pattern.test(path))
  );
}

/**
 * Authorization: Bearer <access token en mémoire>. Jeton proche de l'expiration : refresh avant l'envoi.
 * 401 alors qu'un jeton était envoyé : un refresh (partagé) puis une seule nouvelle tentative ; si le refresh
 * échoue, la session est fermée et l'utilisateur renvoyé vers la connexion.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!needsAuth(req)) {
    return next(req);
  }
  const session = inject(AuthSession);
  const withToken = (token: string | null) =>
    token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return session.validAccessToken().pipe(
    catchError(() => {
      session.expire();
      return [null];
    }),
    switchMap((token) =>
      next(withToken(token)).pipe(
        catchError((error: unknown) => {
          if (!(error instanceof HttpErrorResponse) || error.status !== 401 || !token) {
            return throwError(() => error);
          }
          return session.refresh().pipe(
            catchError(() => {
              session.expire();
              return throwError(() => error);
            }),
            switchMap((fresh) => next(withToken(fresh))),
          );
        }),
      ),
    ),
  );
};

/**
 * Toute erreur devient une ApiError : code stable du ProblemDetail (ou DELAI_DEPASSE / RESEAU_INDISPONIBLE),
 * message en français. Le corps d'erreur (detail technique) n'est jamais affiché tel quel.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(catchError((error: unknown) => throwError(() => toApiError(error))));

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  if (error instanceof TimeoutError) {
    return new ApiError(0, CLIENT_ERROR_CODES.timeout);
  }
  if (!(error instanceof HttpErrorResponse)) {
    return new ApiError(0, CLIENT_ERROR_CODES.unknown);
  }
  if (error.status === 0) {
    return new ApiError(0, CLIENT_ERROR_CODES.network);
  }
  const problem = asProblem(error.error);
  const code = problem?.code ?? fallbackCode(error.status);
  return new ApiError(error.status, code, problem, retryAfterSeconds(error));
}

function asProblem(body: unknown): Problem | null {
  if (typeof body === 'string') {
    try {
      return asProblem(JSON.parse(body));
    } catch {
      return null;
    }
  }
  return body && typeof body === 'object' && typeof (body as Problem).code === 'string' ? (body as Problem) : null;
}

function fallbackCode(status: number): string {
  switch (status) {
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN_OPERATION';
    case 429:
      return 'RATE_LIMITED';
    case 502:
    case 503:
      return 'SERVICE_INDISPONIBLE';
    case 504:
      return CLIENT_ERROR_CODES.timeout;
    default:
      return CLIENT_ERROR_CODES.unknown;
  }
}

/**
 * Ordre de la chaîne (le premier enveloppe les suivants) : l'erreur est convertie en dernier, la corrélation
 * est commune aux tentatives, chaque tentative a son propre délai, et le JWT est posé (ou rafraîchi) à chaque envoi.
 */
export const CARTATI_INTERCEPTORS: readonly HttpInterceptorFn[] = [
  errorInterceptor,
  correlationInterceptor,
  idempotencyInterceptor,
  retryInterceptor,
  timeoutInterceptor,
  authInterceptor,
];
