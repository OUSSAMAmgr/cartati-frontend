import { CLIENT_ERROR_CODES, messageForCode } from './error-messages';

/** Champs d'un ProblemDetail (RFC 7807) des contrats : schéma Problem. */
export interface Problem {
  readonly type?: string;
  readonly title?: string;
  readonly status?: number;
  readonly detail?: string;
  readonly instance?: string;
  readonly code?: string;
  readonly timestamp?: string;
  readonly transactionId?: string;
  readonly field?: string;
  readonly errors?: Readonly<Record<string, string>>;
}

/**
 * Erreur unique que reçoivent les écrans (errorInterceptor) : un code stable, un message en français,
 * et ce qui sert à décider de la suite (statut HTTP, transactionId, erreurs par champ, Retry-After).
 */
export class ApiError extends Error {
  constructor(
    /** 0 si aucune réponse (réseau, délai dépassé) */
    readonly status: number,
    readonly code: string,
    readonly problem: Problem | null = null,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(messageForCode(code));
    this.name = 'ApiError';
  }

  /** Erreurs de validation par champ (ProblemDetail.errors) */
  get fieldErrors(): Readonly<Record<string, string>> {
    return this.problem?.errors ?? {};
  }

  get transactionId(): string | null {
    return this.problem?.transactionId ?? null;
  }

  /**
   * Aucune réponse du serveur : la requête a pu être traitée ou non. Pour un paiement, l'écran passe
   * « en attente » et interroge le statut ; il n'affiche jamais « accepté ».
   */
  get outcomeUnknown(): boolean {
    return this.status === 0 || this.status === 504;
  }

  get isTimeout(): boolean {
    return this.code === CLIENT_ERROR_CODES.timeout;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
