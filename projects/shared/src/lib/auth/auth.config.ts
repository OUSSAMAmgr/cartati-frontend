import { InjectionToken } from '@angular/core';

export interface AuthConfig {
  /** Écran de connexion (redirection sur 401 ou session absente) */
  readonly loginPath: string;
  /** Écran de changement de mot de passe obligatoire (LoginResponse.passwordChangeRequired) */
  readonly changePasswordPath: string;
  /** Écran « accès refusé » (rôle insuffisant) */
  readonly forbiddenPath: string;
  /** Rafraîchir l'access token s'il expire dans moins de ce délai (ms) */
  readonly refreshMarginMs: number;
}

export const DEFAULT_AUTH_CONFIG: AuthConfig = {
  loginPath: '/login',
  changePasswordPath: '/change-password',
  forbiddenPath: '/forbidden',
  refreshMarginMs: 30_000,
};

export const AUTH_CONFIG = new InjectionToken<AuthConfig>('cartati.auth.config', {
  providedIn: 'root',
  factory: () => DEFAULT_AUTH_CONFIG,
});

/** Horloge (ms) : remplaçable dans les tests. */
export const AUTH_CLOCK = new InjectionToken<() => number>('cartati.auth.clock', {
  providedIn: 'root',
  factory: () => () => Date.now(),
});
